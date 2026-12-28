import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import packageJson from '../package.json' with { type: 'json' };

const root = fileURLToPath(new URL('..', import.meta.url));

async function run(command: string, args: string[], env: NodeJS.ProcessEnv = process.env): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => child.kill(), 60_000);
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on('error', reject);
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(' ')} exited ${code}\n${stdout}\n${stderr}`));
    });
  });
}

async function withServer(assets: Record<string, Buffer>, callback: (base: string) => Promise<void>): Promise<void> {
  const server = http.createServer((request, response) => {
    const name = new URL(request.url ?? '/', 'http://localhost').pathname.slice(1);
    const asset = assets[name];
    if (!asset) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { 'content-type': 'application/octet-stream' });
    response.end(asset);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  try {
    await callback(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
}

test('Unix installer passes shell syntax validation', async (t) => {
  if (process.platform === 'win32') {
    t.skip('Validated on Unix CI.');
    return;
  }
  await run('sh', ['-n', path.join(root, 'install.sh')]);
  await run('sh', ['-n', path.join(root, 'uninstall.sh')]);
});

test('PowerShell installers pass parser validation', (t) => {
  const command = process.platform === 'win32' ? 'powershell.exe' : 'pwsh';
  for (const name of ['install.ps1', 'uninstall.ps1']) {
    const script = path.join(root, name);
    const result = spawnSync(
      command,
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `$tokens = $null; $errors = $null; [System.Management.Automation.Language.Parser]::ParseFile('${script.replaceAll("'", "''")}', [ref]$tokens, [ref]$errors) > $null; if ($errors.Count -gt 0) { $errors | ForEach-Object { Write-Error $_ }; exit 1 }`,
      ],
      { encoding: 'utf8' },
    );
    if ((result.error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT') {
      t.skip(`${command} is not installed.`);
      return;
    }
    assert.equal(result.status, 0, result.stderr);
  }
});

test('Unix sandbox supports install, upgrade and uninstall', { skip: process.platform === 'win32' }, async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oh-my-cli-install-unix-'));
  const platform = process.platform === 'darwin' ? 'macos' : 'linux';
  const executableName = `omc-${platform}-${process.arch}`;
  const archiveName = `${executableName}.tar.gz`;
  try {
    const source = path.join(directory, 'source');
    const home = path.join(directory, 'home');
    const destination = path.join(directory, 'bin');
    fs.mkdirSync(source, { recursive: true });
    fs.mkdirSync(home, { recursive: true });
    fs.writeFileSync(path.join(source, executableName), `#!/bin/sh\necho ${packageJson.version}\n`, { mode: 0o755 });
    const archive = path.join(directory, archiveName);
    await run('tar', ['-czf', archive, '-C', source, executableName]);
    const bytes = fs.readFileSync(archive);
    const assets = {
      [archiveName]: bytes,
      SHA256SUMS: Buffer.from(`${createHash('sha256').update(bytes).digest('hex')}  ./${archiveName}\n`),
    };
    await withServer(assets, async (base) => {
      const env = {
        ...process.env,
        HOME: home,
        OMC_INSTALL_DIR: destination,
        OMC_NO_MODIFY_PATH: '1',
        OMC_RELEASE_BASE_URL: base,
        OH_MY_CLI_VERIFY_ATTESTATION: '0',
      };
      await run('sh', [path.join(root, 'install.sh'), `v${packageJson.version}`], env);
      assert.equal(fs.existsSync(path.join(destination, 'omc')), true);
      await run('sh', [path.join(root, 'install.sh'), `v${packageJson.version}`], env);
      await run('sh', [path.join(root, 'uninstall.sh')], env);
      assert.equal(fs.existsSync(path.join(destination, 'omc')), false);
    });
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('Windows sandbox supports install, upgrade and uninstall', { skip: process.platform !== 'win32' }, async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oh-my-cli-install-win-'));
  const archiveName = `omc-windows-${process.arch}.zip`;
  try {
    const source = path.join(directory, 'source');
    const destination = path.join(directory, 'bin');
    fs.mkdirSync(source, { recursive: true });
    fs.writeFileSync(path.join(source, `omc-windows-${process.arch}.exe`), 'test executable', 'utf8');
    const archive = path.join(directory, archiveName);
    await run('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `Compress-Archive -Path '${source}\\*' -DestinationPath '${archive}' -Force`,
    ]);
    const bytes = fs.readFileSync(archive);
    const assets = {
      [archiveName]: bytes,
      SHA256SUMS: Buffer.from(`${createHash('sha256').update(bytes).digest('hex')}  ./${archiveName}\n`),
    };
    await withServer(assets, async (base) => {
      const env = { ...process.env, OMC_RELEASE_BASE_URL: base, OH_MY_CLI_VERIFY_ATTESTATION: '0' };
      for (let index = 0; index < 2; index += 1) {
        await run(
          'powershell.exe',
          [
            '-NoProfile',
            '-NonInteractive',
            '-File',
            path.join(root, 'install.ps1'),
            '-Version',
            `v${packageJson.version}`,
            '-Destination',
            destination,
            '-NoUpdatePath',
          ],
          env,
        );
      }
      assert.equal(fs.existsSync(path.join(destination, 'omc.exe')), true);
      await run(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-File', path.join(root, 'uninstall.ps1'), '-Destination', destination],
        env,
      );
      assert.equal(fs.existsSync(path.join(destination, 'omc.exe')), false);
    });
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
