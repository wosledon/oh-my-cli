import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ThemeName } from './tui-theme.js';
import { atomicWriteText, expandHome, isRecord } from './util.js';

export interface Preferences {
  locale?: 'en' | 'zh';
  theme?: ThemeName;
}

function preferencesPath(): string {
  return process.env.OH_MY_CLI_PREFERENCES
    ? expandHome(process.env.OH_MY_CLI_PREFERENCES)
    : path.join(os.homedir(), '.oh-my-cli', 'preferences.json');
}

export function readPreferences(): Preferences {
  try {
    const value: unknown = JSON.parse(fs.readFileSync(preferencesPath(), 'utf8'));
    if (!isRecord(value)) return {};
    return {
      ...(value.locale === 'en' || value.locale === 'zh' ? { locale: value.locale } : {}),
      ...(value.theme === 'dark' || value.theme === 'light' || value.theme === 'high-contrast' || value.theme === 'none'
        ? { theme: value.theme }
        : {}),
    };
  } catch {
    return {};
  }
}

export function writePreferences(update: Preferences): void {
  const filePath = preferencesPath();
  const next = { ...readPreferences(), ...update };
  fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
  atomicWriteText(filePath, `${JSON.stringify(next, null, 2)}\n`);
  if (process.platform !== 'win32') fs.chmodSync(filePath, 0o600);
}
