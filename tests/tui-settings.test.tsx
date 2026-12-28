import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { render } from 'ink-testing-library';
import { TuiApp } from '../src/tui.js';
import type { TargetStatus } from '../src/detect.js';
import { defaultForm, fieldsFor, formFromConfiguredModel } from '../src/tui-form.js';
import type { ConfiguredModel, TargetId } from '../src/types.js';
import { targetMetadata } from '../src/targets.js';
import { tick, waitForFrame } from './tui-test-utils.js';
const detector = async (): Promise<TargetStatus[]> => [
  {
    target: 'copilot',
    command: 'copilot',
    installed: true,
    configPath: 'providers.json',
    settingsPath: 'settings.json',
    configExists: true,
    configValid: true,
    modelCount: 0,
  },
];

test('TUI supports Chinese through OH_MY_CLI_LANG', async () => {
  process.env.OH_MY_CLI_LANG = 'zh';
  const { lastFrame, unmount } = render(<TuiApp options={{}} detector={detector} />);
  try {
    await waitForFrame(lastFrame, /配置来源/);
    await waitForFrame(lastFrame, /手动配置/);
  } finally {
    process.env.OH_MY_CLI_LANG = 'en';
    unmount();
  }
});

test('TUI exposes reasoning effort for every supported target and source', () => {
  const targets: TargetId[] = ['copilot', 'qwen', 'codex', 'kimi', 'pi', 'step', 'claude'];
  for (const target of targets) {
    assert.equal(defaultForm(target).reasoningEffort, 'low');
    assert.equal(defaultForm(target).reasoning, target === 'copilot' ? 'true' : 'false');
    for (const source of ['manual', 'models.dev'] as const) {
      assert.equal(
        fieldsFor(target, source, ['low', 'high']).some((field) => field.key === 'reasoningEffort'),
        true,
        `${target}/${source}`,
      );
    }
  }
  assert.equal(defaultForm('claude').protocol, 'anthropic');
  assert.equal(targetMetadata('codex').multiModel, false);
  assert.equal(targetMetadata('claude').multiModel, false);
});

test('registered models can be loaded into the edit form without losing capabilities', () => {
  const model: ConfiguredModel = {
    target: 'pi',
    provider: 'local',
    model: 'custom',
    selector: 'local/custom',
    baseUrl: 'https://example.com/v1',
    protocol: 'openai',
    credential: 'env',
    credentialEnv: 'LOCAL_API_KEY',
    contextWindow: 262144,
    outputLimit: 32768,
    vision: true,
    tools: true,
    reasoning: true,
    reasoningEfforts: ['medium', 'high'],
  };
  const form = formFromConfiguredModel(model);
  assert.equal(form.baseUrl, model.baseUrl);
  assert.equal(form.contextWindow, '262144');
  assert.equal(form.outputLimit, '32768');
  assert.equal(form.vision, 'true');
  assert.equal(form.reasoning, 'true');
  assert.equal(form.reasoningEffort, 'medium');
  assert.equal(form.credentialValue, 'LOCAL_API_KEY');
  assert.equal(formFromConfiguredModel({ ...model, target: 'codex', protocol: 'openai-responses' }).setDefault, 'true');
});

test('TUI confirms before leaving a dirty configuration form', async () => {
  const { lastFrame, stdin, unmount } = render(<TuiApp options={{}} detector={detector} />);
  try {
    await tick();
    stdin.write('1');
    await tick();
    stdin.write('\r');
    await tick();
    stdin.write('\u001B[B');
    await tick();
    stdin.write('changed-model');
    await tick();
    stdin.write('\u001B');
    await waitForFrame(lastFrame, /Discard unsaved changes/);
    stdin.write('n');
    await waitForFrame(lastFrame, /changed-model/);
    stdin.write('\u001B');
    await waitForFrame(lastFrame, /Discard unsaved changes/);
    stdin.write('y');
    await waitForFrame(lastFrame, /Configuration\s+source/);
  } finally {
    unmount();
  }
});

test('TUI manage can set a model as the default', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oh-my-cli-tui-default-'));
  const config = path.join(directory, 'providers.json');
  const settings = path.join(directory, 'settings.json');
  const previousSettings = process.env.OH_MY_CLI_COPILOT_SETTINGS;
  process.env.OH_MY_CLI_COPILOT_SETTINGS = settings;
  fs.writeFileSync(
    config,
    JSON.stringify({
      providers: [{ name: 'alpha', type: 'openai', baseUrl: 'https://alpha.test/v1' }],
      models: [{ id: 'old-model', provider: 'alpha' }],
    }),
    'utf8',
  );
  const { lastFrame, stdin, unmount } = render(<TuiApp options={{ copilotConfig: config }} detector={detector} />);
  try {
    await waitForFrame(lastFrame, /Alpha|alpha/);
    stdin.write('m');
    await waitForFrame(lastFrame, /Registered models/);
    stdin.write('\u001B[B');
    await tick();
    stdin.write('d');
    await waitForFrame(lastFrame, /Default model set to alpha\/old-model/);
    await waitForFrame(lastFrame, /\[Default\]/);
    assert.equal(JSON.parse(fs.readFileSync(settings, 'utf8')).model, 'alpha/old-model');
  } finally {
    unmount();
    if (previousSettings === undefined) delete process.env.OH_MY_CLI_COPILOT_SETTINGS;
    else process.env.OH_MY_CLI_COPILOT_SETTINGS = previousSettings;
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('TUI shows a resize prompt instead of clipping a tiny terminal', async () => {
  const { lastFrame, stdout, unmount } = render(<TuiApp options={{}} detector={detector} />);
  try {
    Object.defineProperty(stdout, 'columns', { value: 40, configurable: true });
    Object.defineProperty(stdout, 'rows', { value: 10, configurable: true });
    stdout.emit('resize');
    await waitForFrame(lastFrame, /Terminal too small/);
    await waitForFrame(lastFrame, /80 × 18/);
  } finally {
    unmount();
  }
});

test('TUI avoids full-screen frames and keeps navigation visible', async () => {
  const { lastFrame, stdin, stdout, unmount } = render(<TuiApp options={{}} detector={detector} />);
  try {
    Object.defineProperty(stdout, 'rows', { value: 20, configurable: true });
    stdout.emit('resize');
    await tick();
    assert.ok((lastFrame() ?? '').split('\n').length < 20);
    stdin.write('1');
    await tick();
    stdin.write('\r');
    await tick();
    stdin.write('\u001B[B');
    await tick();
    stdin.write('model');
    await tick();
    stdin.write('\u001B[B');
    await tick();
    stdin.write('https://example.com/v1');
    await tick();
    stdin.write('\u001B[B');
    await tick();
    stdin.write('\u001B[B');
    await tick();
    stdin.write('\u001B[6~');
    await tick();
    stdin.write('\u001B[6~');
    await tick();
    stdin.write('\u0013');
    await tick();
    await waitForFrame(lastFrame, /Review changes/);
    await waitForFrame(lastFrame, /https:\/\/example\.com\/v1/);
  } finally {
    unmount();
  }
});

test('TUI saves the selected reasoning effort for a manual model', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oh-my-cli-tui-effort-'));
  const config = path.join(directory, 'providers.json');
  const settings = path.join(directory, 'settings.json');
  const previousSettings = process.env.OH_MY_CLI_COPILOT_SETTINGS;
  const previousBackup = process.env.OH_MY_CLI_BACKUP;
  const previousBackupDir = process.env.OH_MY_CLI_BACKUP_DIR;
  process.env.OH_MY_CLI_COPILOT_SETTINGS = settings;
  process.env.OH_MY_CLI_BACKUP = '1';
  process.env.OH_MY_CLI_BACKUP_DIR = path.join(directory, 'backups');
  const { lastFrame, stdin, unmount } = render(<TuiApp options={{ copilotConfig: config }} detector={detector} />);
  try {
    await tick();
    stdin.write('1');
    await tick();
    stdin.write('\r');
    await tick();
    stdin.write('\u001B[B');
    await tick();
    stdin.write('custom-model');
    await waitForFrame(lastFrame, /Model ID \*/);
    stdin.write('\u0012');
    await tick();
    assert.doesNotMatch(lastFrame() ?? '', /Model ID \*/);
    stdin.write('custom-model');
    await waitForFrame(lastFrame, /Model ID \*/);
    stdin.write('\u001B[B');
    await tick();
    stdin.write('https://example.com/v1');
    await tick();
    stdin.write('\u001B[B');
    await tick();
    stdin.write('\u001B[B');
    await tick();
    for (let index = 0; index < 7; index += 1) {
      stdin.write('\u001B[B');
      await tick();
    }
    await waitForFrame(lastFrame, /Reasoning support/);
    stdin.write('\u001B[B');
    await tick();
    await waitForFrame(lastFrame, /Reasoning effort/);
    stdin.write('\u001B[C');
    await tick();
    stdin.write('\u001B[C');
    await tick();
    stdin.write('\u0013');
    await tick();
    await waitForFrame(lastFrame, /Effort\s+high/);
    stdin.write('c');
    await waitForFrame(lastFrame, /All settings/);
    assert.doesNotMatch(lastFrame() ?? '', /Provider/);
    stdin.write('\r');
    await tick();
    await tick();
    await waitForFrame(lastFrame, /Models written/);
    const providers = JSON.parse(fs.readFileSync(config, 'utf8')) as {
      models: Array<{ capabilities: { supports: { reasoning_effort: string[] } } }>;
    };
    assert.deepEqual(providers.models[0]?.capabilities.supports.reasoning_effort, ['low', 'medium', 'high', 'xhigh', 'max']);
    assert.equal(JSON.parse(fs.readFileSync(settings, 'utf8')).effortLevel, 'high');
    stdin.write('u');
    await waitForFrame(lastFrame, /Undo this change/);
    stdin.write('y');
    await waitForFrame(lastFrame, /Restored backup/);
    assert.equal(fs.existsSync(config), false);
    assert.equal(fs.existsSync(settings), false);
  } finally {
    unmount();
    if (previousSettings === undefined) delete process.env.OH_MY_CLI_COPILOT_SETTINGS;
    else process.env.OH_MY_CLI_COPILOT_SETTINGS = previousSettings;
    if (previousBackup === undefined) delete process.env.OH_MY_CLI_BACKUP;
    else process.env.OH_MY_CLI_BACKUP = previousBackup;
    if (previousBackupDir === undefined) delete process.env.OH_MY_CLI_BACKUP_DIR;
    else process.env.OH_MY_CLI_BACKUP_DIR = previousBackupDir;
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
