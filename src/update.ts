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
  installMethod: InstallMethod;
  releaseUrl: string;
}

export type InstallMethod = 'binary' | 'npm' | 'local' | 'unknown';

interface InstallContext {
  execPath?: string;
  scriptPath?: string;
  sea?: boolean;
  npmRoot?: string | null;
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

async function fetchReleaseFromRedirect(fetchImpl: Fetch): Promise<Release> {
  const latestUrl = `https://github.com/${REPOSITORY}/releases/latest`;
  let response: Response;
  try {
    response = await fetchImpl(latestUrl, {
      method: 'HEAD',
      redirect: 'manual',
      headers: { 'User-Agent': 'oh-my-cli-updater' },
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    fail('update_check_failed', `Could not check for updates: ${error instanceof Error ? error.message : String(error)}`);
  }
  const location = response.headers.get('location');
  if (!location) fail('update_check_failed', 'GitHub did not redirect to a release tag.');
  const releaseUrl = new URL(location, latestUrl);
  const match = new RegExp(`^/${REPOSITORY}/releases/tag/([^/]+)$`).exec(releaseUrl.pathname);
  if (!match?.[1]) fail('update_check_failed', 'GitHub returned an invalid release redirect.');
  const tag = match[1];
  const version = normalizeVersion(tag);
  const names = [
    'omc-windows-x64.zip',
    'omc-windows-arm64.zip',
    'omc-linux-x64.tar.gz',
    'omc-linux-arm64.tar.gz',
    'omc-macos-x64.tar.gz',
    'omc-macos-arm64.tar.gz',
    'SHA256SUMS',
  ];
  const assets = new Map(names.map((name) => [name, `https://github.com/${REPOSITORY}/releases/download/${tag}/${name}`]));
  return { version, url: releaseUrl.toString(), assets };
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
  if (!response.ok) {
    if (response.status === 403 && apiUrl === DEFAULT_RELEASE_API_URL) return fetchReleaseFromRedirect(fetchImpl);
    fail('update_check_failed', `Could not check for updates: GitHub returned HTTP ${response.status}.`);
  }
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
    if (match?.[2] === assetName || match?.[2] === `./${assetName}`) return match[1]!.toLowerCase();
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
    verifyExecutableVersion(executable, release.version);
    replaceExecutable(executable, executablePath);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

function updateNpm(version: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const command = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const child = spawn(command, ['install', '--global', `@wosledon/oh-my-cli@${version}`], {
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: process.platform === 'win32',
      timeout: 120_000,
      windowsHide: true,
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

function globalNpmRoot(): string | null {
  const command = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const result = spawnSync(command, ['root', '-g'], { encoding: 'utf8', timeout: 5_000, windowsHide: true });
  return result.status === 0 ? result.stdout.trim() : null;
}

function runningSea(): boolean {
  const sea = process.getBuiltinModule('node:sea') as { isSea?: () => boolean } | undefined;
  return sea?.isSea?.() ?? false;
}

export function detectInstallMethod(context: InstallContext = {}): InstallMethod {
  const execPath = context.execPath ?? process.execPath;
  const scriptPath = context.scriptPath ?? process.argv[1];
  if ((context.sea ?? runningSea()) || /^omc(?:[-.]|$)/.test(path.basename(execPath).toLowerCase())) return 'binary';
  const npmRoot = context.npmRoot === undefined ? globalNpmRoot() : context.npmRoot;
  if (npmRoot && scriptPath) {
    const relative = path.relative(path.join(npmRoot, '@wosledon', 'oh-my-cli'), path.resolve(scriptPath));
    if (relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))) return 'npm';
  }
  if (scriptPath?.includes(`${path.sep}node_modules${path.sep}`)) return 'local';
  return 'unknown';
}

export function verifyExecutableVersion(executable: string, expectedVersion: string): void {
  if (process.platform !== 'win32') fs.chmodSync(executable, 0o755);
  const result = spawnSync(executable, ['--version'], { encoding: 'utf8', timeout: 10_000, windowsHide: true });
  if (result.error || result.status !== 0) {
    const detail = result.error?.message ?? result.stderr?.trim() ?? `exit code ${result.status}`;
    fail('update_failed', `Downloaded executable failed its health check: ${detail}`);
  }
  const actual = result.stdout.trim();
  if (normalizeVersion(actual) !== normalizeVersion(expectedVersion)) {
    fail('update_failed', `Downloaded executable version ${actual || '<empty>'} does not match ${expectedVersion}.`);
  }
}

export async function runUpdate(currentVersion: string, options: { check?: boolean; fetchImpl?: Fetch } = {}): Promise<UpdateResult> {
  const release = await fetchLatestRelease(options.fetchImpl);
  const installMethod = detectInstallMethod();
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
  else if (installMethod === 'npm') await updateNpm(release.version);
  else if (installMethod === 'local') {
    fail('local_install', 'This is a project-local installation. Update it with the package manager used by that project.');
  } else {
    fail('unknown_install', 'Could not determine a safe update method. Reinstall with npm or use a standalone release binary.');
  }
  result.updated = true;
  return result;
}
