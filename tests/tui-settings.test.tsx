import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import React from 'react';
import { test } from 'node:test';
import { render } from 'ink-testing-library';
import { TuiApp } from '../src/tui.js';
import type { TargetStatus } from '../src/detect.js';

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 40));
const detector = async (): Promise<TargetStatus[]> => [{
  target: 'copilot',
  command: 'copilot',
  installed: true,
  configPath: 'providers.json',
  settingsPath: 'settings.json',
  configExists: true,
  configValid: true,
  modelCount: 0,
}];

test('TUI avoids full-screen frames and keeps navigation visible', async () => {
  const { lastFrame, stdin, stdout, unmount } = render(<TuiApp options={{}} detector={detector} />);
  try {
    Object.defineProperty(stdout, 'rows', { value: 12, configurable: true });
    stdout.emit('resize');
    await tick();
    assert.ok((lastFrame() ?? '').split('\n').length < 12);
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
    assert.match(lastFrame() ?? '', /Review changes/);
    assert.match(lastFrame() ?? '', /https:\/\/example\.com\/v1/);
  } finally {
    unmount();
  }
});

test('TUI saves the selected reasoning effort for a manual model', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oh-my-cli-tui-effort-'));
  const config = path.join(directory, 'providers.json');
  const settings = path.join(directory, 'settings.json');
  const previousSettings = process.env.OH_MY_CLI_COPILOT_SETTINGS;
  process.env.OH_MY_CLI_COPILOT_SETTINGS = settings;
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
    await tick();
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
    stdin.write('\u001B[6~');
    await tick();
    stdin.write('\u001B[6~');
    await tick();
    assert.match(lastFrame() ?? '', /Reasoning effort/);
    stdin.write('\u001B[C');
    await tick();
    stdin.write('\u001B[C');
    await tick();
    stdin.write('\u0013');
    await tick();
    assert.match(lastFrame() ?? '', /Effort\s+high/);
    stdin.write('\r');
    await tick();
    await tick();
    assert.match(lastFrame() ?? '', /Models written/);
    const providers = JSON.parse(fs.readFileSync(config, 'utf8')) as {
      models: Array<{ capabilities: { supports: { reasoning_effort: string[] } } }>;
    };
    assert.deepEqual(providers.models[0]?.capabilities.supports.reasoning_effort, ['high']);
    assert.equal(JSON.parse(fs.readFileSync(settings, 'utf8')).effortLevel, 'high');
  } finally {
    unmount();
    if (previousSettings === undefined) delete process.env.OH_MY_CLI_COPILOT_SETTINGS;
    else process.env.OH_MY_CLI_COPILOT_SETTINGS = previousSettings;
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
