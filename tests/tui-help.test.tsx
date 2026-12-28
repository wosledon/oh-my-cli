import { test } from 'node:test';
import os from 'node:os';
import path from 'node:path';
import { render } from 'ink-testing-library';
import { TuiApp } from '../src/tui.js';
import type { TargetStatus } from '../src/detect.js';
import { waitForFrame } from './tui-test-utils.js';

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

test('help switches language and theme without restarting', async () => {
  const previousPreferences = process.env.OH_MY_CLI_PREFERENCES;
  const previousTheme = process.env.OH_MY_CLI_THEME;
  process.env.OH_MY_CLI_PREFERENCES = path.join(os.tmpdir(), `oh-my-cli-help-${process.pid}.json`);
  process.env.OH_MY_CLI_THEME = 'dark';
  const { lastFrame, stdin, unmount } = render(<TuiApp options={{}} detector={detector} />);
  try {
    await waitForFrame(lastFrame, /Configuration source/);
    stdin.write('?');
    await waitForFrame(lastFrame, /Shortcuts/);
    stdin.write('l');
    await waitForFrame(lastFrame, /语言/);
    stdin.write('t');
    await waitForFrame(lastFrame, /主题: light/);
    stdin.write('\u001B');
    await waitForFrame(lastFrame, /配置来源/);
  } finally {
    process.env.OH_MY_CLI_LANG = 'en';
    if (previousTheme === undefined) delete process.env.OH_MY_CLI_THEME;
    else process.env.OH_MY_CLI_THEME = previousTheme;
    if (previousPreferences === undefined) delete process.env.OH_MY_CLI_PREFERENCES;
    else process.env.OH_MY_CLI_PREFERENCES = previousPreferences;
    unmount();
  }
});
