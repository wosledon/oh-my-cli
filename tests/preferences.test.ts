import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, test } from 'node:test';
import { currentLocale } from '../src/i18n.js';
import { readPreferences, writePreferences } from '../src/preferences.js';
import { resolveThemeName } from '../src/tui-theme.js';

const keys = ['OH_MY_CLI_PREFERENCES', 'OH_MY_CLI_LANG', 'OH_MY_CLI_THEME', 'NO_COLOR'] as const;
const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));

afterEach(() => {
  for (const key of keys) {
    if (previous[key] === undefined) delete process.env[key];
    else process.env[key] = previous[key];
  }
});

test('language and theme preferences persist and can be overridden', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oh-my-cli-preferences-'));
  process.env.OH_MY_CLI_PREFERENCES = path.join(directory, 'preferences.json');
  delete process.env.OH_MY_CLI_LANG;
  delete process.env.OH_MY_CLI_THEME;
  delete process.env.NO_COLOR;
  writePreferences({ locale: 'zh', theme: 'light' });
  assert.deepEqual(readPreferences(), { locale: 'zh', theme: 'light' });
  assert.equal(currentLocale(), 'zh');
  assert.equal(resolveThemeName(), 'light');
  process.env.OH_MY_CLI_LANG = 'en';
  process.env.OH_MY_CLI_THEME = 'dark';
  assert.equal(currentLocale(), 'en');
  assert.equal(resolveThemeName(), 'dark');
  process.env.NO_COLOR = '1';
  assert.equal(resolveThemeName(), 'none');
  fs.rmSync(directory, { recursive: true, force: true });
});
