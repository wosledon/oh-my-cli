import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import React from 'react';
import { test } from 'node:test';
import { render } from 'ink-testing-library';
import { TuiApp } from '../src/tui.js';
import type { TargetStatus } from '../src/detect.js';

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 25));

const detector = async (): Promise<TargetStatus[]> => [
  {
    target: 'copilot',
    command: 'copilot',
    installed: true,
    version: 'test',
    configPath: 'providers.json',
    settingsPath: 'settings.json',
    configExists: true,
    configValid: true,
    modelCount: 0,
  },
  {
    target: 'qwen',
    command: 'qwen',
    installed: true,
    version: 'test',
    configPath: 'settings.json',
    settingsPath: 'settings.json',
    configExists: true,
    configValid: true,
    modelCount: 2,
  },
];

test('TUI detects local CLIs and navigates to manual configuration', async () => {
  const { lastFrame, stdin, unmount } = render(<TuiApp options={{}} detector={detector} />);
  try {
    await tick();
    assert.match(lastFrame() ?? '', /LOCAL CLIS/);
    assert.match(lastFrame() ?? '', /GitHub Copilot/);
    assert.match(lastFrame() ?? '', /Qwen Code/);
    assert.match(lastFrame() ?? '', /Configuration source/);
    stdin.write('\u001B[D');
    await tick();
    stdin.write('\r');
    await tick();
    assert.match(lastFrame() ?? '', /Configure GitHub Copilot CLI model/);
    assert.match(lastFrame() ?? '', /Provider ID/);
  } finally {
    unmount();
  }
});

test('TUI supports selecting and applying multiple models', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oh-my-cli-tui-'));
  const config = path.join(directory, 'providers.json');
  const catalog = {
    url: 'test',
    providers: [{
      id: 'test',
      name: 'Test Provider',
      api: 'https://api.test/v1',
      models: {
        alpha: { id: 'alpha', name: 'Alpha Model', tool_call: true, limit: { context: 1000, output: 100 } },
        beta: { id: 'beta', name: 'Beta Model', tool_call: true, limit: { context: 2000, output: 200 } },
      },
    }],
  };
  const { lastFrame, stdin, unmount } = render(
    <TuiApp options={{ copilotConfig: config }} detector={detector} catalogLoader={async () => catalog} />,
  );
  try {
    await tick();
    stdin.write('\r');
    await tick();
    stdin.write('\r');
    await tick();
    assert.match(lastFrame() ?? '', /Choose model/);
    stdin.write('alpha');
    await tick();
    stdin.write(' ');
    await tick();
    for (let index = 0; index < 5; index += 1) {
      stdin.write('\u007f');
      await tick();
    }
    stdin.write('beta');
    await tick();
    stdin.write(' ');
    await tick();
    stdin.write('\r');
    await tick();
    assert.match(lastFrame() ?? '', /API key source/);
    stdin.write('\u0013');
    await tick();
    assert.match(lastFrame() ?? '', /Review 2 models/);
    assert.match(lastFrame() ?? '', /Alpha Model/);
    assert.match(lastFrame() ?? '', /Beta Model/);
    stdin.write('\r');
    await tick();
    await tick();
    assert.match(lastFrame() ?? '', /Models written/);
    const written = fs.readFileSync(config, 'utf8');
    assert.match(written, /alpha/);
    assert.match(written, /beta/);
  } finally {
    unmount();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('TUI accepts an inline API key after model selection', async () => {
  const catalog = {
    url: 'test',
    providers: [{
      id: 'test',
      name: 'Test Provider',
      env: ['TEST_KEY'],
      api: 'https://api.test/v1',
      models: {
        alpha: {
          id: 'alpha',
          name: 'Alpha Model',
          tool_call: true,
          reasoning: true,
          reasoning_options: [{ type: 'effort', values: ['low', 'high'] }],
        },
      },
    }],
  };
  const { lastFrame, stdin, unmount } = render(
    <TuiApp options={{}} detector={detector} catalogLoader={async () => catalog} />,
  );
  try {
    await tick();
    stdin.write('\r');
    await tick();
    stdin.write('\r');
    await tick();
    stdin.write('\r');
    await tick();
    await tick();
    assert.match(lastFrame() ?? '', /paste key/);
    assert.match(lastFrame() ?? '', /API key/);
    stdin.write('\u0013');
    await tick();
    assert.match(lastFrame() ?? '', /API key is required/);
    stdin.write('sk-test-key');
    await tick();
    stdin.write('\u001B[B');
    await tick();
    stdin.write('\u001B[B');
    await tick();
    stdin.write('\u001B[B');
    await tick();
    assert.match(lastFrame() ?? '', /Reasoning effort/);
    stdin.write('\u0013');
    await tick();
    assert.match(lastFrame() ?? '', /inline secret/);
  } finally {
    unmount();
  }
});

test('TUI keeps an existing provider credential when adding another model', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oh-my-cli-tui-existing-'));
  const config = path.join(directory, 'providers.json');
  fs.writeFileSync(config, JSON.stringify({
    providers: [{ name: 'test', type: 'openai', baseUrl: 'https://api.test/v1', apiKey: 'existing-secret' }],
    models: [{ id: 'old-model', provider: 'test' }],
  }), 'utf8');
  const catalog = {
    url: 'test',
    providers: [{
      id: 'test',
      name: 'Test Provider',
      env: ['TEST_KEY'],
      api: 'https://api.test/v1',
      models: { alpha: { id: 'alpha', name: 'Alpha Model', tool_call: true } },
    }],
  };
  const { lastFrame, stdin, unmount } = render(
    <TuiApp options={{ copilotConfig: config }} detector={detector} catalogLoader={async () => catalog} />,
  );
  try {
    await tick();
    stdin.write('\r');
    await tick();
    stdin.write('\r');
    await tick();
    stdin.write('\r');
    await tick();
    assert.match(lastFrame() ?? '', /existing key \(unchanged\)/);
    stdin.write('\u0013');
    await tick();
    assert.match(lastFrame() ?? '', /existing \(unchanged\)/);
    stdin.write('\r');
    await tick();
    assert.match(lastFrame() ?? '', /Models written/);
    const saved = JSON.parse(fs.readFileSync(config, 'utf8')) as {
      providers: Array<{ apiKey?: string }>;
      models: Array<{ id: string }>;
    };
    assert.equal(saved.providers[0]?.apiKey, 'existing-secret');
    assert.equal(saved.models.some((model) => model.id === 'alpha'), true);
  } finally {
    unmount();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('TUI locks sidebar switching until returning to the source page', async () => {
  const catalog = {
    url: 'test',
    providers: [{ id: 'test', name: 'Test', models: { alpha: { id: 'alpha', name: 'Alpha', tool_call: true } } }],
  };
  const { lastFrame, stdin, unmount } = render(
    <TuiApp options={{}} detector={detector} catalogLoader={async () => catalog} />,
  );
  try {
    await tick();
    stdin.write('\r');
    await tick();
    assert.match(lastFrame() ?? '', /Choose provider/);
    assert.match(lastFrame() ?? '', /\[esc\] back to switch CLI/);
    stdin.write('\u001B[1;5B');
    await tick();
    assert.match(lastFrame() ?? '', /Choose provider/);
    stdin.write('\u001B');
    await tick();
    assert.match(lastFrame() ?? '', /Configuration source/);
    assert.match(lastFrame() ?? '', /switch CLI/);
  } finally {
    unmount();
  }
});

test('TUI validates required model ID before review', async () => {
  const { lastFrame, stdin, unmount } = render(<TuiApp options={{}} detector={detector} />);
  try {
    await tick();
    stdin.write('\u001B[D');
    await tick();
    stdin.write('\r');
    await tick();
    stdin.write('\u0013');
    await tick();
    assert.match(lastFrame() ?? '', /Model ID is required/);
  } finally {
    unmount();
  }
});

test('TUI keeps advanced fields collapsed until navigation reaches the end', async () => {
  const { lastFrame, stdin, unmount } = render(<TuiApp options={{}} detector={detector} />);
  try {
    await tick();
    stdin.write('\u001B[D');
    await tick();
    stdin.write('\r');
    await tick();
    assert.match(lastFrame() ?? '', /Provider ID/);
    assert.doesNotMatch(lastFrame() ?? '', /Context window/);
    for (let index = 0; index < 4; index += 1) {
      stdin.write('\u001B[B');
      await tick();
    }
    assert.match(lastFrame() ?? '', /Context window/);
  } finally {
    unmount();
  }
});
