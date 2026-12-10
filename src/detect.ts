import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { copilotSettingsPath } from './paths.js';
import { TARGET_ADAPTERS, type TargetOptions } from './registry.js';
import { targetMetadata } from './targets.js';
import type { TargetId } from './types.js';

export interface TargetStatus {
  target: TargetId;
  command: string;
  installed: boolean;
  version?: string;
  configPath: string;
  settingsPath: string;
  configExists: boolean;
  configValid: boolean;
  modelCount: number;
  error?: string;
}

type DetectOptions = TargetOptions;

function commandVersion(command: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    const windows = process.platform === 'win32';
    const child = spawn(windows ? 'cmd.exe' : command, windows ? ['/d', '/s', '/c', `${command} --version`] : ['--version'], {
      timeout: 8_000,
      windowsHide: true,
    });
    let stdout = '';
    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => { stdout += chunk; });
    const finish = () => {
      const value = stdout.trim().split(/\r?\n/, 1)[0];
      resolve(child.exitCode === 0 && value ? value : undefined);
    };
    child.on('error', () => resolve(undefined));
    child.on('close', finish);
    child.on('timeout', () => {
      child.kill();
      resolve(undefined);
    });
  });
}

async function detectTarget(
  target: TargetId,
  command: string,
  configPath: string,
  settingsPath: string,
  countModels: (path: string) => number,
): Promise<TargetStatus> {
  const version = await commandVersion(command);
  let configExists = false;
  let configValid = false;
  let modelCount = 0;
  let error: string | undefined;
  try {
    modelCount = countModels(configPath);
    configExists = fs.existsSync(configPath);
    configValid = true;
  } catch (caught) {
    error = caught instanceof Error ? caught.message : String(caught);
    configExists = fs.existsSync(configPath);
  }
  return {
    target,
    command,
    installed: Boolean(version),
    version,
    configPath,
    settingsPath,
    configExists,
    configValid,
    modelCount,
    error,
  };
}

export async function detectTargets(options: DetectOptions = {}): Promise<TargetStatus[]> {
  const ids = Object.keys(TARGET_ADAPTERS) as TargetId[];
  return Promise.all(ids.map((target) => {
    const metadata = targetMetadata(target);
    const configPath = TARGET_ADAPTERS[target].configPath(options);
    return detectTarget(
      target,
      metadata.command,
      configPath,
      target === 'copilot' ? copilotSettingsPath() : configPath,
      (path) => TARGET_ADAPTERS[target].list({ ...options, copilotConfig: path, qwenSettings: path, codexConfig: path, kimiConfig: path, piModels: path, stepModels: path, claudeSettings: path }).length,
    );
  }));
}
