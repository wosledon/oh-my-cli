import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { test, type TestContext } from 'node:test';
import packageJson from '../package.json' with { type: 'json' };
import {
  compareVersions,
  detectInstallMethod,
  fetchLatestRelease,
  normalizeVersion,
  replaceExecutable,
  updateBinary,
  verifyExecutableVersion,
  type Release,
} from '../src/update.js';

const execFileAsync = promisify(execFile);
const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url));

async function withRelease(tag: string, callback: (apiUrl: string) => Promise<void>): Promise<void> {
  const server = http.createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(
      JSON.stringify({
        tag_name: tag,
        html_url: `https://github.com/wosledon/oh-my-cli/releases/tag/v${packageJson.version}`,
        assets: [],
      }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  try {
    await callback(`http://127.0.0.1:${address.port}/releases/latest`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
}

async function runUpdateCheck(apiUrl: string): Promise<Record<string, unknown>> {
  const { stdout } = await execFileAsync(process.execPath, ['--import', 'tsx', cli, 'update', '--check', '--json'], {
    env: { ...process.env, OH_MY_CLI_RELEASE_API_URL: apiUrl },
  });
  return JSON.parse(stdout) as Record<string, unknown>;
}

test('update detection distinguishes SEA, global npm, local and unknown installs', () => {
  const npmRoot = path.join(os.tmpdir(), 'npm-global');
  const scriptPath = path.join(npmRoot, '@wosledon', 'oh-my-cli', 'dist', 'cli.js');
  assert.equal(detectInstallMethod({ execPath: '/custom/omc', sea: true }), 'binary');
  assert.equal(detectInstallMethod({ execPath: process.execPath, scriptPath, sea: false, npmRoot }), 'npm');
  assert.equal(
    detectInstallMethod({
      execPath: process.execPath,
      scriptPath: path.join(os.tmpdir(), 'project', 'node_modules', 'other', 'cli.js'),
      sea: false,
      npmRoot,
    }),
    'local',
  );
  assert.equal(detectInstallMethod({ execPath: process.execPath, scriptPath: '/tmp/cli.js', sea: false, npmRoot: null }), 'unknown');
});

test('downloaded executables must report the expected version', () => {
  assert.doesNotThrow(() => verifyExecutableVersion(process.execPath, process.version.slice(1)));
  assert.throws(() => verifyExecutableVersion(process.execPath, '0.0.0'), /does not match/);
});

test('version comparison handles stable and prerelease versions', () => {
  assert.equal(normalizeVersion('v1.2.3'), '1.2.3');
  assert.ok(compareVersions('1.10.0', '1.9.9') > 0);
  assert.ok(compareVersions('2.0.0', '1.99.99') > 0);
  assert.ok(compareVersions('1.0.0', '1.0.0-rc.1') > 0);
  assert.ok(compareVersions('1.0.0-rc.2', '1.0.0-rc.1') > 0);
  assert.equal(compareVersions('1.0.0+build.1', '1.0.0+build.2'), 0);
  assert.throws(() => normalizeVersion('latest'), /Invalid release version/);
});

test('CLI update --check reports an available release', async () => {
  await withRelease('v999.0.0', async (apiUrl) => {
    const result = await runUpdateCheck(apiUrl);
    assert.equal(result.ok, true);
    const data = result.data as Record<string, unknown>;
    assert.equal(data.currentVersion, packageJson.version);
    assert.equal(data.targetVersion, '999.0.0');
    assert.equal(data.updateAvailable, true);
    assert.equal(data.updated, false);
  });
});

test('CLI update --check reports when already current', async () => {
  await withRelease(`v${packageJson.version}`, async (apiUrl) => {
    const result = await runUpdateCheck(apiUrl);
    assert.equal(result.ok, true);
    const data = result.data as Record<string, unknown>;
    assert.equal(data.updateAvailable, false);
    assert.equal(data.updated, false);
  });
});

test('replacing an executable preserves the new contents', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oh-my-cli-replace-'));
  try {
    const source = path.join(directory, 'download');
    const target = path.join(directory, 'omc-test');
    fs.writeFileSync(source, 'new executable');
    fs.writeFileSync(target, 'old executable');
    replaceExecutable(source, target);
    assert.equal(fs.readFileSync(target, 'utf8'), 'new executable');
    assert.equal(
      fs.readdirSync(directory).some((name) => name.startsWith('.omc-update-')),
      false,
    );
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

function binaryUpdateFixture(t: TestContext): { release: Release; assetName: string; target: string } {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oh-my-cli-update-test-'));
  const target = path.join(directory, 'omc-test');
  fs.writeFileSync(target, 'old executable', 'utf8');
  const platform = process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'macos' : 'linux';
  const assetName = `omc-${platform}-${process.arch}.${process.platform === 'win32' ? 'zip' : 'tar.gz'}`;
  const previous = process.env.OH_MY_CLI_VERIFY_ATTESTATION;
  delete process.env.OH_MY_CLI_VERIFY_ATTESTATION;
  t.after(() => {
    if (previous === undefined) delete process.env.OH_MY_CLI_VERIFY_ATTESTATION;
    else process.env.OH_MY_CLI_VERIFY_ATTESTATION = previous;
    fs.rmSync(directory, { recursive: true, force: true });
  });
  return {
    target,
    assetName,
    release: {
      version: '999.0.0',
      url: 'https://github.com/wosledon/oh-my-cli/releases/tag/v999.0.0',
      assets: new Map([
        [assetName, `https://example.test/${assetName}`],
        ['SHA256SUMS', 'https://example.test/SHA256SUMS'],
      ]),
    },
  };
}

test('binary update reports download failures without replacing the executable', async (t) => {
  const { release, target } = binaryUpdateFixture(t);
  await assert.rejects(
    updateBinary(release, async () => new Response('unavailable', { status: 503 }), target),
    /Download failed: HTTP 503/,
  );
  assert.equal(fs.readFileSync(target, 'utf8'), 'old executable');
});

test('binary update rejects checksum mismatches before extraction', async (t) => {
  const { release, assetName, target } = binaryUpdateFixture(t);
  await assert.rejects(
    updateBinary(
      release,
      async (input) =>
        String(input).endsWith('SHA256SUMS')
          ? new Response(`${'0'.repeat(64)}  ${assetName}\n`, { status: 200 })
          : new Response('not an archive', { status: 200 }),
      target,
    ),
    /Checksum verification failed/,
  );
  assert.equal(fs.readFileSync(target, 'utf8'), 'old executable');
});

test('binary update reports extraction failures without replacing the executable', async (t) => {
  const { release, assetName, target } = binaryUpdateFixture(t);
  const archive = Buffer.from('not an archive');
  const checksum = createHash('sha256').update(archive).digest('hex');
  await assert.rejects(
    updateBinary(
      release,
      async (input) =>
        String(input).endsWith('SHA256SUMS')
          ? new Response(`${checksum}  ./${assetName}\n`, { status: 200 })
          : new Response(archive, { status: 200 }),
      target,
    ),
    /Could not extract the release archive/,
  );
  assert.equal(fs.readFileSync(target, 'utf8'), 'old executable');
});

test('fetchLatestRelease falls back to release redirects when the API is rate-limited', async (t) => {
  const previousApi = process.env.OH_MY_CLI_RELEASE_API_URL;
  const previousGh = process.env.GH_TOKEN;
  const previousGitHub = process.env.GITHUB_TOKEN;
  delete process.env.OH_MY_CLI_RELEASE_API_URL;
  delete process.env.GH_TOKEN;
  delete process.env.GITHUB_TOKEN;
  t.after(() => {
    if (previousApi === undefined) delete process.env.OH_MY_CLI_RELEASE_API_URL;
    else process.env.OH_MY_CLI_RELEASE_API_URL = previousApi;
    if (previousGh === undefined) delete process.env.GH_TOKEN;
    else process.env.GH_TOKEN = previousGh;
    if (previousGitHub === undefined) delete process.env.GITHUB_TOKEN;
    else process.env.GITHUB_TOKEN = previousGitHub;
  });
  let calls = 0;
  const release = await fetchLatestRelease(async (input, init) => {
    calls += 1;
    if (calls === 1) return new Response('rate limited', { status: 403 });
    assert.equal(String(input), 'https://github.com/wosledon/oh-my-cli/releases/latest');
    assert.equal(init?.method, 'HEAD');
    assert.equal(init?.redirect, 'manual');
    return new Response(null, { status: 302, headers: { location: '/wosledon/oh-my-cli/releases/tag/v0.4.5' } });
  });
  assert.equal(release.version, '0.4.5');
  assert.equal(
    release.assets.get('omc-linux-x64.tar.gz'),
    'https://github.com/wosledon/oh-my-cli/releases/download/v0.4.5/omc-linux-x64.tar.gz',
  );
  assert.equal(calls, 2);
});

test('fetchLatestRelease does not send a GitHub token to a custom endpoint', async (t) => {
  let authorization: string | undefined;
  const server = http.createServer((request, response) => {
    authorization = request.headers.authorization;
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(
      JSON.stringify({
        tag_name: 'v1.0.0',
        html_url: 'https://github.com/wosledon/oh-my-cli/releases/tag/v1.0.0',
        assets: [],
      }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const previousApi = process.env.OH_MY_CLI_RELEASE_API_URL;
  const previousToken = process.env.GH_TOKEN;
  process.env.GH_TOKEN = 'test-token';
  t.after(async () => {
    if (previousApi === undefined) delete process.env.OH_MY_CLI_RELEASE_API_URL;
    else process.env.OH_MY_CLI_RELEASE_API_URL = previousApi;
    if (previousToken === undefined) delete process.env.GH_TOKEN;
    else process.env.GH_TOKEN = previousToken;
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  process.env.OH_MY_CLI_RELEASE_API_URL = `http://127.0.0.1:${address.port}/releases/latest`;
  const release = await fetchLatestRelease();
  assert.equal(release.version, '1.0.0');
  assert.equal(authorization, undefined);
});

test('fetchLatestRelease sends a GitHub token only to the GitHub API', async (t) => {
  const previousApi = process.env.OH_MY_CLI_RELEASE_API_URL;
  const previousToken = process.env.GH_TOKEN;
  process.env.OH_MY_CLI_RELEASE_API_URL = 'https://api.github.com/repos/wosledon/oh-my-cli/releases/latest';
  process.env.GH_TOKEN = 'test-token';
  t.after(() => {
    if (previousApi === undefined) delete process.env.OH_MY_CLI_RELEASE_API_URL;
    else process.env.OH_MY_CLI_RELEASE_API_URL = previousApi;
    if (previousToken === undefined) delete process.env.GH_TOKEN;
    else process.env.GH_TOKEN = previousToken;
  });
  let authorization: string | undefined;
  const release = await fetchLatestRelease(async (_input, init) => {
    authorization = new Headers(init?.headers).get('authorization') ?? undefined;
    return new Response(
      JSON.stringify({
        tag_name: 'v1.0.0',
        html_url: 'https://github.com/wosledon/oh-my-cli/releases/tag/v1.0.0',
        assets: [],
      }),
      { status: 200 },
    );
  });
  assert.equal(release.version, '1.0.0');
  assert.equal(authorization, 'Bearer test-token');
});
