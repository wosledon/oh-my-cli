import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import packageJson from '../package.json' with { type: 'json' };
import { compareVersions, fetchLatestRelease, normalizeVersion, replaceExecutable } from '../src/update.js';

const execFileAsync = promisify(execFile);
const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url));

async function withRelease(tag: string, callback: (apiUrl: string) => Promise<void>): Promise<void> {
  const server = http.createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({
      tag_name: tag,
      html_url: `https://github.com/wosledon/oh-my-cli/releases/tag/v${packageJson.version}`,
      assets: [],
    }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  try {
    await callback(`http://127.0.0.1:${address.port}/releases/latest`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

async function runUpdateCheck(apiUrl: string): Promise<Record<string, unknown>> {
  const { stdout } = await execFileAsync(process.execPath, ['--import', 'tsx', cli, 'update', '--check', '--json'], {
    env: { ...process.env, OH_MY_CLI_RELEASE_API_URL: apiUrl },
  });
  return JSON.parse(stdout) as Record<string, unknown>;
}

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
    assert.equal(fs.readdirSync(directory).some((name) => name.startsWith('.omc-update-')), false);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('fetchLatestRelease sends a GitHub token when configured', async (t) => {
  let authorization: string | undefined;
  const server = http.createServer((request, response) => {
    authorization = request.headers.authorization;
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({
      tag_name: 'v1.0.0',
      html_url: 'https://github.com/wosledon/oh-my-cli/releases/tag/v1.0.0',
      assets: [],
    }));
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
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  process.env.OH_MY_CLI_RELEASE_API_URL = `http://127.0.0.1:${address.port}/releases/latest`;
  const release = await fetchLatestRelease();
  assert.equal(release.version, '1.0.0');
  assert.equal(authorization, 'Bearer test-token');
});
