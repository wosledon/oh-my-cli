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
      '--target',
      'copilot',
      '--source',
      'manual',
      '--provider',
      'local',
      '--model',
      'qwen3-coder',
      '--base-url',
      'http://127.0.0.1:8000/v1',
      '--protocol',
      'openai',
      '--no-auth',
      '--copilot-config',
      config,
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
    const settings = path.join(directory, 'settings.json');
    const added = run(
      [
        'add',
        '--target',
        'copilot',
        '--source',
        'manual',
        '--provider',
        'local',
        '--model',
        'qwen3-coder',
        '--base-url',
        'http://127.0.0.1:8000/v1',
        '--protocol',
        'openai',
        '--no-auth',
        '--context-window',
        '262144',
        '--output-limit',
        '65536',
        '--tools',
        'true',
        '--copilot-config',
        config,
        '--json',
      ],
      { OH_MY_CLI_COPILOT_SETTINGS: settings },
    );
    assert.equal(added.ok, true);
    const listed = run(['list', '--target', 'copilot', '--copilot-config', config, '--json']);
    assert.equal(listed.ok, true);
    const models = listed.data as Array<Record<string, unknown>>;
    assert.equal(models[0]?.selector, 'local/qwen3-coder');
    assert.equal(models[0]?.contextWindow, 262144);
    const saved = JSON.parse(fs.readFileSync(config, 'utf8')) as {
      models: Array<{ capabilities: { supports: { reasoning_effort: string[] } } }>;
    };
    assert.deepEqual(saved.models[0]?.capabilities.supports.reasoning_effort, ['low', 'medium', 'high', 'xhigh', 'max']);
    assert.equal(JSON.parse(fs.readFileSync(settings, 'utf8')).effortLevel, 'low');
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('CLI manual reasoning effort enables model reasoning metadata', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oh-my-cli-cli-reasoning-'));
  try {
    const models = path.join(directory, 'models.json');
    run([
      'add',
      '--target',
      'pi',
      '--source',
      'manual',
      '--provider',
      'local',
      '--model',
      'reasoning-model',
      '--base-url',
      'https://example.com/v1',
      '--protocol',
      'openai',
      '--no-auth',
      '--reasoning-effort',
      'high',
      '--pi-models',
      models,
      '--pi-settings',
      path.join(directory, 'settings.json'),
      '--json',
    ]);
    const saved = JSON.parse(fs.readFileSync(models, 'utf8')) as {
      providers: { local: { models: Array<{ reasoning: boolean; thinkingLevelMap: Record<string, string> }> } };
    };
    assert.equal(saved.providers.local.models[0]?.reasoning, true);
    assert.deepEqual(saved.providers.local.models[0]?.thinkingLevelMap, { high: 'high' });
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
          '--import',
          'tsx',
          cli,
          'add',
          '--target',
          'qwen',
          '--source',
          'manual',
          '--provider',
          'local',
          '--model',
          'qwen3-coder',
          '--base-url',
          'http://127.0.0.1:8000/v1',
          '--protocol',
          'openai',
          '--api-key-env',
          'OH_MY_CLI_DEFINITELY_MISSING_KEY',
          '--qwen-settings',
          settings,
          '--json',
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

test('CLI dry-run JSON redacts token-like env values and TOML secrets', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oh-my-cli-cli-'));
  try {
    const claudeSettings = path.join(directory, 'claude-settings.json');
    fs.writeFileSync(
      claudeSettings,
      JSON.stringify({
        env: {
          ANTHROPIC_AUTH_TOKEN: 'super-secret-token',
          ANTHROPIC_BASE_URL: 'https://old.example.com',
        },
      }),
      'utf8',
    );
    const claude = run([
      'add',
      '--target',
      'claude',
      '--source',
      'manual',
      '--provider',
      'anthropic',
      '--model',
      'claude-x',
      '--base-url',
      'https://example.com',
      '--protocol',
      'anthropic',
      '--no-auth',
      '--claude-settings',
      claudeSettings,
      '--dry-run',
      '--json',
    ]);
    assert.equal(JSON.stringify(claude).includes('super-secret-token'), false);

    const kimiConfig = path.join(directory, 'kimi.toml');
    const kimi = run([
      'add',
      '--target',
      'kimi',
      '--source',
      'manual',
      '--provider',
      'local',
      '--model',
      'kimi-model',
      '--base-url',
      'http://127.0.0.1:8000/v1',
      '--protocol',
      'openai',
      '--api-key',
      'super-secret-inline',
      '--kimi-config',
      kimiConfig,
      '--dry-run',
      '--json',
    ]);
    assert.equal(JSON.stringify(kimi).includes('super-secret-inline'), false);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('CLI backup, list and restore round-trip configuration files', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oh-my-cli-cli-backup-'));
  try {
    const config = path.join(directory, 'providers.json');
    const settings = path.join(directory, 'settings.json');
    const backups = path.join(directory, 'backups');
    const env = { OH_MY_CLI_BACKUP_DIR: backups, OH_MY_CLI_COPILOT_SETTINGS: settings };
    fs.writeFileSync(config, 'original\n', 'utf8');
    const created = run(['backup', '--target', 'copilot', '--copilot-config', config, '--json'], env);
    const manifest = created.data as { id: string };
    fs.writeFileSync(config, 'changed\n', 'utf8');
    const listed = run(['backups', '--json'], env);
    assert.equal((listed.data as unknown[]).length, 1);
    run(['restore', manifest.id, '--dry-run', '--json'], env);
    assert.equal(fs.readFileSync(config, 'utf8'), 'changed\n');
    run(['restore', manifest.id, '--json'], env);
    assert.equal(fs.readFileSync(config, 'utf8'), 'original\n');
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('CLI list accepts Pi settings overrides and non-JSON errors are readable', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oh-my-cli-cli-'));
  try {
    const listed = run([
      'list',
      '--target',
      'pi',
      '--pi-models',
      path.join(directory, 'models.json'),
      '--pi-settings',
      path.join(directory, 'settings.json'),
      '--json',
    ]);
    assert.equal(listed.ok, true);
    let stderr = '';
    try {
      execFileSync(process.execPath, ['--import', 'tsx', cli, 'list', '--target', 'nope'], {
        encoding: 'utf8',
        env: { ...process.env },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (caught) {
      stderr = String((caught as { stderr?: string }).stderr ?? '');
    }
    assert.match(stderr, /Error \[invalid_target\]/);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
