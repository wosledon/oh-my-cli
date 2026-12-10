import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url));

function run(args: string[], env: Record<string, string | undefined> = {}): Record<string, unknown> {
  const output = execFileSync(process.execPath, ['--import', 'tsx', cli, ...args], {
    encoding: 'utf8',
    env: { ...process.env, ...env },
    cwd: path.dirname(path.dirname(cli)),
  });
  return JSON.parse(output) as Record<string, unknown>;
}

test('CLI add --dry-run --json emits a stable envelope without writing', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oh-my-cli-cli-'));
  try {
    const config = path.join(directory, 'providers.json');
    const result = run([
      'add',
      '--target', 'copilot',
      '--source', 'manual',
      '--provider', 'local',
      '--model', 'qwen3-coder',
      '--base-url', 'http://127.0.0.1:8000/v1',
      '--protocol', 'openai',
      '--no-auth',
      '--copilot-config', config,
      '--dry-run',
      '--json',
    ]);
    assert.equal(result.ok, true);
    assert.equal(fs.existsSync(config), false);
    const data = result.data as Record<string, unknown>;
    assert.equal(data.selector, 'local/qwen3-coder');
    assert.equal(data.dryRun, true);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('CLI add and list round-trip a manual Copilot model', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oh-my-cli-cli-'));
  try {
    const config = path.join(directory, 'providers.json');
    const added = run([
      'add',
      '--target', 'copilot',
      '--source', 'manual',
      '--provider', 'local',
      '--model', 'qwen3-coder',
      '--base-url', 'http://127.0.0.1:8000/v1',
      '--protocol', 'openai',
      '--no-auth',
      '--context-window', '262144',
      '--output-limit', '65536',
      '--tools', 'true',
      '--copilot-config', config,
      '--json',
    ]);
    assert.equal(added.ok, true);
    const listed = run(['list', '--target', 'copilot', '--copilot-config', config, '--json']);
    assert.equal(listed.ok, true);
    const models = listed.data as Array<Record<string, unknown>>;
    assert.equal(models[0]?.selector, 'local/qwen3-coder');
    assert.equal(models[0]?.contextWindow, 262144);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('CLI returns a machine-readable error for a missing Qwen env key', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oh-my-cli-cli-'));
  try {
    const settings = path.join(directory, 'settings.json');
    let error: unknown;
    try {
      execFileSync(
        process.execPath,
        [
          '--import', 'tsx', cli,
          'add', '--target', 'qwen', '--source', 'manual',
          '--provider', 'local', '--model', 'qwen3-coder',
          '--base-url', 'http://127.0.0.1:8000/v1', '--protocol', 'openai',
          '--api-key-env', 'OH_MY_CLI_DEFINITELY_MISSING_KEY',
          '--qwen-settings', settings, '--json',
        ],
        { encoding: 'utf8', env: { ...process.env, OH_MY_CLI_DEFINITELY_MISSING_KEY: '' } },
      );
    } catch (caught) {
      const typed = caught as { stdout?: string };
      error = JSON.parse(typed.stdout ?? '{}');
    }
    assert.deepEqual(error, {
      ok: false,
      error: {
        code: 'missing_env',
        message: 'Environment variable OH_MY_CLI_DEFINITELY_MISSING_KEY is not set. Set it before adding this model to Qwen Code.',
      },
    });
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
