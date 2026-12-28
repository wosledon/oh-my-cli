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
    assert.match(lastFrame() ?? '', /Configuration\s+source/);
    assert.match(lastFrame() ?? '', /Browse models\.dev/);
    assert.match(lastFrame() ?? '', /models\.dev catalog/);
    stdin.write('1');
    await tick();
    stdin.write('\r');
    await tick();
    assert.match(lastFrame() ?? '', /Configure GitHub Copilot CLI model/);
    assert.match(lastFrame() ?? '', /step 2 \/ 3/);
    assert.match(lastFrame() ?? '', /Provider ID/);
  } finally {
    unmount();
  }
});

test('TUI uses horizontal arrows for CLIs and vertical arrows for configuration source', async () => {
  const { lastFrame, stdin, unmount } = render(<TuiApp options={{}} detector={detector} />);
  try {
    await tick();
    assert.match(lastFrame() ?? '', /models\.dev \/ copilot/);
    stdin.write('\u001B[C');
    await tick();
    assert.match(lastFrame() ?? '', /models\.dev \/ qwen/);
    assert.match(lastFrame() ?? '', /Browse models\.dev/);
    stdin.write('\u001B[B');
    await tick();
    assert.match(lastFrame() ?? '', /manual \/ qwen/);
    assert.match(lastFrame() ?? '', /Configure manually/);
    stdin.write('\u001B[D');
    await tick();
    assert.match(lastFrame() ?? '', /manual \/ copilot/);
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
    stdin.write('zzz');
    await tick();
    assert.match(lastFrame() ?? '', /No matches/);
    assert.match(lastFrame() ?? '', /Continue with 2 selected/);
    stdin.write('\r');
    await tick();
    assert.match(lastFrame() ?? '', /API key source/);
    stdin.write('\u0013');
    await tick();
    assert.match(lastFrame() ?? '', /Review 2 models/);
    assert.match(lastFrame() ?? '', /Alpha Model/);
    assert.match(lastFrame() ?? '', /Beta Model/);
    stdin.write('\u001B[B');
    await tick();
    stdin.write('\r');
    await tick();
    assert.match(lastFrame() ?? '', /API key source/);
    stdin.write('\u0013');
    await tick();
    stdin.write('\r');
    await tick();
    await tick();
    assert.match(lastFrame() ?? '', /Models written/);
    assert.match(lastFrame() ?? '', /Configure another CLI/);
    const written = fs.readFileSync(config, 'utf8');
    assert.match(written, /alpha/);
    assert.match(written, /beta/);
    stdin.write('\r');
    await tick();
    assert.match(lastFrame() ?? '', /Configuration\s+source/);
    assert.match(lastFrame() ?? '', /models\.dev \/ qwen/);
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
    assert.match(lastFrame() ?? '', /paste key.*2\/3/);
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
    stdin.write('\u001B[B');
    await tick();
    stdin.write('\r');
    await tick();
    assert.match(lastFrame() ?? '', /Configuration\s+source/);
    assert.match(lastFrame() ?? '', /models\.dev \/ copilot/);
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
    assert.match(lastFrame() ?? '', /Configuration\s+source/);
    assert.match(lastFrame() ?? '', /switch CLI/);
  } finally {
    unmount();
  }
});

test('TUI validates required model ID before review', async () => {
  const { lastFrame, stdin, unmount } = render(<TuiApp options={{}} detector={detector} />);
  try {
    await tick();
    stdin.write('1');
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
    stdin.write('1');
    await tick();
    stdin.write('\r');
    await tick();
    assert.match(lastFrame() ?? '', /Provider ID/);
    assert.doesNotMatch(lastFrame() ?? '', /Context window/);
    for (let index = 0; index < 4; index += 1) {
      stdin.write('\u001B[B');
      await tick();
    }
    assert.match(lastFrame() ?? '', /Provider display name/);
  } finally {
    unmount();
  }
});

test('TUI focuses registered models with the keyboard and deletes a selected model', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oh-my-cli-tui-delete-model-'));
  const config = path.join(directory, 'providers.json');
  fs.writeFileSync(config, JSON.stringify({
    providers: [
      { name: 'alpha', displayName: 'Alpha Provider', type: 'openai', baseUrl: 'https://alpha.test/v1' },
      { name: 'beta', displayName: 'Beta Provider', type: 'openai', baseUrl: 'https://beta.test/v1' },
    ],
    models: [
      { id: 'old-model', provider: 'alpha' },
      { id: 'keep-model', provider: 'beta' },
    ],
  }), 'utf8');
  const { lastFrame, stdin, unmount } = render(
    <TuiApp options={{ copilotConfig: config }} detector={detector} />,
  );
  try {
    await tick();
    await tick();
    assert.match(lastFrame() ?? '', /Registered/);
    assert.match(lastFrame() ?? '', /2 models/);
    assert.match(lastFrame() ?? '', /Alpha Provider/);
    assert.match(lastFrame() ?? '', /old-model/);
    assert.match(lastFrame() ?? '', /keep-model/);

    stdin.write('\t');
    await tick();
    assert.match(lastFrame() ?? '', /▸ Alpha Provider/);
    stdin.write('\u001B[B');
    await tick();
    stdin.write('\r');
    await tick();
    assert.match(lastFrame() ?? '', /Confirm delete/);
    assert.match(lastFrame() ?? '', /alpha\/old-model/);

    stdin.write('y');
    await tick();
    await tick();
    assert.match(lastFrame() ?? '', /Deleted model/);
    assert.match(lastFrame() ?? '', /alpha\/old-model/);
    const saved = JSON.parse(fs.readFileSync(config, 'utf8')) as {
      providers: Array<{ name: string }>;
      models: Array<{ id: string; provider: string }>;
    };
    assert.deepEqual(saved.providers.map((provider) => provider.name), ['beta']);
    assert.deepEqual(saved.models, [{ id: 'keep-model', provider: 'beta' }]);
  } finally {
    unmount();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('TUI can cancel and then confirm provider deletion', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oh-my-cli-tui-delete-provider-'));
  const config = path.join(directory, 'providers.json');
  fs.writeFileSync(config, JSON.stringify({
    providers: [{ name: 'alpha', type: 'openai', baseUrl: 'https://alpha.test/v1' }],
    models: [
      { id: 'first-model', provider: 'alpha' },
      { id: 'second-model', provider: 'alpha' },
    ],
  }), 'utf8');
  const original = fs.readFileSync(config, 'utf8');
  const { lastFrame, stdin, unmount } = render(
    <TuiApp options={{ copilotConfig: config }} detector={detector} />,
  );
  try {
    await tick();
    await tick();
    stdin.write('m');
    await tick();
    stdin.write('\r');
    await tick();
    assert.match(lastFrame() ?? '', /Delete provider alpha and 2 models\?/);

    stdin.write('\r');
    await tick();
    assert.match(lastFrame() ?? '', /Registered models · Copilot/);
    assert.equal(fs.readFileSync(config, 'utf8'), original);

    stdin.write('\r');
    await tick();
    stdin.write('y');
    await tick();
    await tick();
    assert.match(lastFrame() ?? '', /Deleted provider alpha and 2/);
    const saved = JSON.parse(fs.readFileSync(config, 'utf8')) as {
      providers: unknown[];
      models: unknown[];
    };
    assert.deepEqual(saved.providers, []);
    assert.deepEqual(saved.models, []);
  } finally {
    unmount();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('TUI allows replacing an existing provider credential', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oh-my-cli-tui-replace-credential-'));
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
    stdin.write('replacement-key');
    await tick();
    stdin.write('\u0013');
    await tick();
    assert.match(lastFrame() ?? '', /inline secret/);
    stdin.write('\r');
    await tick();
    await tick();
    assert.match(lastFrame() ?? '', /Models written/);
    const saved = JSON.parse(fs.readFileSync(config, 'utf8')) as {
      providers: Array<{ apiKey?: string }>;
      models: Array<{ id: string }>;
    };
    assert.equal(saved.providers[0]?.apiKey, 'replacement-key');
    assert.equal(saved.models.some((model) => model.id === 'alpha'), true);
  } finally {
    unmount();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
