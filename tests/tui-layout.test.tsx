import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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
const snapshots = fileURLToPath(new URL('./snapshots/', import.meta.url));
const cases = [
  { name: 'source-en-60x14', columns: 60, rows: 14, locale: 'en', title: /Terminal too small/ },
  { name: 'source-en-80x24', columns: 80, rows: 24, locale: 'en', title: /Configuration source/ },
  { name: 'source-en-120x40', columns: 120, rows: 40, locale: 'en', title: /Configuration source/ },
  { name: 'source-zh-80x24', columns: 80, rows: 24, locale: 'zh', title: /配置来源/ },
];

for (const item of cases) {
  test(`layout snapshot: ${item.name}`, async () => {
    process.env.OH_MY_CLI_LANG = item.locale;
    const { lastFrame, stdout, unmount } = render(<TuiApp options={{}} detector={detector} />);
    try {
      Object.defineProperty(stdout, 'columns', { value: item.columns, configurable: true });
      Object.defineProperty(stdout, 'rows', { value: item.rows, configurable: true });
      stdout.emit('resize');
      await waitForFrame(lastFrame, item.title);
      const frame = (lastFrame() ?? '').trimEnd();
      const file = path.join(snapshots, `${item.name}.txt`);
      if (process.env.UPDATE_SNAPSHOTS === '1') {
        fs.mkdirSync(snapshots, { recursive: true });
        fs.writeFileSync(file, `${frame}\n`, 'utf8');
      } else {
        assert.equal(frame, fs.readFileSync(file, 'utf8').trimEnd());
      }
    } finally {
      process.env.OH_MY_CLI_LANG = 'en';
      unmount();
    }
  });
}
