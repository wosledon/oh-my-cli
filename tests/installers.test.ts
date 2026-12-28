import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

test('Unix installer passes shell syntax validation', (t) => {
  if (process.platform === 'win32') {
    t.skip('Validated on Unix CI.');
    return;
  }
  const result = spawnSync('sh', ['-n', path.join(root, 'install.sh')], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
});

test('PowerShell installer passes parser validation', (t) => {
  const command = process.platform === 'win32' ? 'powershell.exe' : 'pwsh';
  const script = path.join(root, 'install.ps1');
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
  const source = fs.readFileSync(script, 'utf8');
  assert.match(source, /OMC_VERIFY_ATTESTATION/);
});
