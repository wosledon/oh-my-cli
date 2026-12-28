import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable, Transform } from 'node:stream';
import { fail, OhMyCliError } from './errors.js';
import { readResponseText } from './http.js';
import { validateHttpUrl } from './util.js';

const REPOSITORY = 'wosledon/oh-my-cli';
const DEFAULT_RELEASE_API_URL = `https://api.github.com/repos/${REPOSITORY}/releases/latest`;

export interface Release {
  version: string;
  url: string;
  assets: Map<string, string>;
}

export interface UpdateResult {
  currentVersion: string;
  targetVersion: string;
  updateAvailable: boolean;
  updated: boolean;
  installMethod: 'binary' | 'npm';
  releaseUrl: string;
}

type Fetch = typeof fetch;

export function normalizeVersion(value: string): string {
  const match = /^v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)$/.exec(value.trim());
  if (!match?.[1]) fail('invalid_version', `Invalid release version: ${value}`);
  return match[1];
}

export function compareVersions(left: string, right: string): number {
  const a = normalizeVersion(left).split('+')[0]!;
  const b = normalizeVersion(right).split('+')[0]!;
  const [aCore = '', aPre = ''] = a.split('-', 2);
  const [bCore = '', bPre = ''] = b.split('-', 2);
  const aParts = aCore.split('.').map(Number);
  const bParts = bCore.split('.').map(Number);
  for (let index = 0; index < 3; index += 1) {
    const difference = (aParts[index] ?? 0) - (bParts[index] ?? 0);
    if (difference !== 0) return difference;
  }
  if (aPre === bPre) return 0;
  if (!aPre) return 1;
  if (!bPre) return -1;
  const aIds = aPre.split('.');
  const bIds = bPre.split('.');
  for (let index = 0; index < Math.max(aIds.length, bIds.length); index += 1) {
    const aId = aIds[index];
    const bId = bIds[index];
    if (aId === undefined) return -1;
    if (bId === undefined) return 1;
    if (aId === bId) continue;
    const aNumeric = /^\d+$/.test(aId);
    const bNumeric = /^\d+$/.test(bId);
    if (aNumeric && bNumeric) return Number(aId) - Number(bId);
    if (aNumeric !== bNumeric) return aNumeric ? -1 : 1;
    return aId > bId ? 1 : -1;
  }
  return 0;
}

export async function fetchLatestRelease(fetchImpl: Fetch = fetch): Promise<Release> {
  const apiUrl = validateHttpUrl(process.env.OH_MY_CLI_RELEASE_API_URL ?? DEFAULT_RELEASE_API_URL);
  const token = process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN;
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'oh-my-cli-updater',
  };
  const trustedTokenEndpoint = new URL(apiUrl).origin === 'https://api.github.com';
  if (token && trustedTokenEndpoint) headers.Authorization = `Bearer ${token}`;
  let response: Response;
  try {
    response = await fetchImpl(apiUrl, {
      headers,
      signal: AbortSignal.timeout(30_000),
      redirect: token && trustedTokenEndpoint ? 'error' : 'follow',
    });
  } catch (error) {
    fail('update_check_failed', `Could not check for updates: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!response.ok) fail('update_check_failed', `Could not check for updates: GitHub returned HTTP ${response.status}.`);
  let payload: unknown;
  try {
    payload = JSON.parse(await readResponseText(response, 1024 * 1024));
  } catch (error) {
    fail('update_check_failed', `GitHub returned an invalid release response: ${error instanceof Error ? error.message : String(error)}`);
  }
  const value = payload as { tag_name?: unknown; html_url?: unknown; assets?: unknown };
  if (typeof value.tag_name !== 'string' || typeof value.html_url !== 'string' || !Array.isArray(value.assets)) {
    fail('update_check_failed', 'GitHub returned an invalid release response.');
  }
  const assets = new Map<string, string>();
  for (const entry of value.assets) {
    const asset = entry as { name?: unknown; browser_download_url?: unknown };
    if (typeof asset.name === 'string' && typeof asset.browser_download_url === 'string') {
      assets.set(asset.name, validateHttpUrl(asset.browser_download_url));
    }
  }
  return { version: normalizeVersion(value.tag_name), url: value.html_url, assets };
}

function releaseAssetName(): string {
  const platforms: Partial<Record<NodeJS.Platform, string>> = { win32: 'windows', darwin: 'macos', linux: 'linux' };
  const platform = platforms[process.platform];
  if (!platform || (process.arch !== 'x64' && process.arch !== 'arm64')) {
    fail('unsupported_platform', `Self-update is not supported on ${process.platform}/${process.arch}.`);
  }
  const extension = process.platform === 'win32' ? 'zip' : 'tar.gz';
  return `omc-${platform}-${process.arch}.${extension}`;
}

async function download(url: string, destination: string, fetchImpl: Fetch): Promise<void> {
  const maxBytes = Number(process.env.OH_MY_CLI_UPDATE_MAX_BYTES ?? 200 * 1024 * 1024);
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) fail('update_failed', 'OH_MY_CLI_UPDATE_MAX_BYTES must be a positive integer.');
  let response: Response;
  try {
    response = await fetchImpl(url, {
      headers: { 'User-Agent': 'oh-my-cli-updater' },
      signal: AbortSignal.timeout(120_000),
    });
  } catch (error) {
    fail('update_failed', `Download failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!response.ok || !response.body) fail('update_failed', `Download failed: HTTP ${response.status}.`);
  const contentLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > maxBytes) fail('update_failed', `Download exceeds the ${maxBytes}-byte limit.`);
  try {
    let downloaded = 0;
    const limiter = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        downloaded += chunk.length;
        if (downloaded > maxBytes) callback(new Error(`Download exceeds the ${maxBytes}-byte limit.`));
        else callback(null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]), limiter, fs.createWriteStream(destination));
  } catch (error) {
    fs.rmSync(destination, { force: true });
    fail('update_failed', `Download failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function sha256(filePath: string): Promise<string> {
  const hash = createHash('sha256');
  await pipeline(fs.createReadStream(filePath), hash);
  return hash.digest('hex');
}

function expectedChecksum(contents: string, assetName: string): string {
  for (const line of contents.split(/\r?\n/)) {
    const match = /^([0-9a-fA-F]{64})\s+\*?(.+)$/.exec(line.trim());
    if (match?.[2] === assetName) return match[1]!.toLowerCase();
  }
  fail('update_failed', `Checksum for ${assetName} was not found.`);
}

function extractArchive(archive: string, destination: string): void {
  let result: ReturnType<typeof spawnSync>;
  if (process.platform === 'win32') {
    result = spawnSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        "$ErrorActionPreference = 'Stop'; Expand-Archive -LiteralPath $env:OMC_UPDATE_ARCHIVE -DestinationPath $env:OMC_UPDATE_EXTRACT",
      ],
      { stdio: 'pipe', env: { ...process.env, OMC_UPDATE_ARCHIVE: archive, OMC_UPDATE_EXTRACT: destination } },
    );
  } else {
    result = spawnSync('tar', ['-xzf', archive, '-C', destination], { stdio: 'pipe' });
  }
  if (result.error || result.status !== 0) {
    const detail = result.error?.message ?? result.stderr?.toString().trim() ?? `exit code ${result.status}`;
    fail('update_failed', `Could not extract the release archive: ${detail}`);
  }
}

function findExecutable(directory: string, name: string): string | undefined {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      const nested = findExecutable(entryPath, name);
      if (nested) return nested;
    } else if (entry.isFile() && entry.name === name) {
      return entryPath;
    }
  }
  return undefined;
}

export function replaceExecutable(source: string, executablePath: string): void {
  const target = fs.realpathSync(executablePath);
  const staged = path.join(path.dirname(target), `.omc-update-${process.pid}-${Date.now()}`);
  const backup = `${staged}.old`;
  let movedOriginal = false;
  try {
    fs.copyFileSync(source, staged);
    fs.chmodSync(staged, 0o755);
    if (process.platform === 'win32') fs.renameSync(target, backup);
    movedOriginal = process.platform === 'win32';
    fs.renameSync(staged, target);
    if (movedOriginal) {
      try {
        fs.rmSync(backup, { force: true });
      } catch {
        // A leftover backup does not mean the update failed.
      }
    }
  } catch (error) {
    try {
      fs.rmSync(staged, { force: true });
      if (movedOriginal && !fs.existsSync(target)) fs.renameSync(backup, target);
    } catch {
      // Preserve the original update error.
    }
    fail('update_failed', `Could not replace ${target}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function verifyAttestation(archive: string): void {
  if (process.env.OH_MY_CLI_VERIFY_ATTESTATION !== '1') return;
  const result = spawnSync(process.platform === 'win32' ? 'gh.exe' : 'gh', ['attestation', 'verify', archive, '--repo', REPOSITORY], {
    stdio: 'pipe',
  });
  if (result.error || result.status !== 0) {
    const detail = result.error?.message ?? result.stderr?.toString().trim() ?? `exit code ${result.status}`;
    fail('update_failed', `GitHub attestation verification failed: ${detail}`);
  }
}

export async function updateBinary(release: Release, fetchImpl: Fetch, executablePath = process.execPath): Promise<void> {
  const assetName = releaseAssetName();
  const checksumName = 'SHA256SUMS';
  const archiveUrl = release.assets.get(assetName);
  const checksumUrl = release.assets.get(checksumName);
  if (!archiveUrl || !checksumUrl) fail('update_failed', `Release ${release.version} is missing ${assetName} or ${checksumName}.`);
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oh-my-cli-update-'));
  try {
    const archive = path.join(directory, assetName);
    const checksums = path.join(directory, checksumName);
    await download(archiveUrl, archive, fetchImpl);
    await download(checksumUrl, checksums, fetchImpl);
    const expected = expectedChecksum(fs.readFileSync(checksums, 'utf8'), assetName);
    if ((await sha256(archive)) !== expected) fail('update_failed', `Checksum verification failed for ${assetName}.`);
    verifyAttestation(archive);
    const extracted = path.join(directory, 'extracted');
    fs.mkdirSync(extracted);
    extractArchive(archive, extracted);
    const executableName = assetName.replace(/\.(tar\.gz|zip)$/, process.platform === 'win32' ? '.exe' : '');
    const executable = findExecutable(extracted, executableName);
    if (!executable) fail('update_failed', `An executable was not found in ${assetName}.`);
    replaceExecutable(executable, executablePath);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

function updateNpm(version: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const command = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const child = spawn(command, ['install', '--global', `oh-my-cli@${version}`], {
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: process.platform === 'win32',
    });
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => {
      output = `${output}${chunk.toString()}`.slice(-4000);
    });
    child.stderr.on('data', (chunk: Buffer) => {
      output = `${output}${chunk.toString()}`.slice(-4000);
    });
    child.on('error', (error) => reject(new OhMyCliError('update_failed', `Could not run npm: ${error.message}`)));
    child.on('close', (code) => {
      if (code === 0) resolve();
      else
        reject(new OhMyCliError('update_failed', `npm update failed${output.trim() ? `: ${output.trim()}` : ` with exit code ${code}.`}`));
    });
  });
}

export async function runUpdate(currentVersion: string, options: { check?: boolean; fetchImpl?: Fetch } = {}): Promise<UpdateResult> {
  const release = await fetchLatestRelease(options.fetchImpl);
  const executableName = path.basename(process.execPath).toLowerCase();
  const installMethod = /^omc(?:[-.]|$)/.test(executableName) ? 'binary' : 'npm';
  const result: UpdateResult = {
    currentVersion: normalizeVersion(currentVersion),
    targetVersion: release.version,
    updateAvailable: compareVersions(release.version, currentVersion) > 0,
    updated: false,
    installMethod,
    releaseUrl: release.url,
  };
  if (options.check || !result.updateAvailable) return result;
  if (installMethod === 'binary') await updateBinary(release, options.fetchImpl ?? fetch);
  else await updateNpm(release.version);
  result.updated = true;
  return result;
}
