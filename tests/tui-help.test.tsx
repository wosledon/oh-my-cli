import { test } from 'node:test';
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
    delete process.env.OH_MY_CLI_THEME;
    unmount();
  }
});
