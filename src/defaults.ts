import {
  claudeSettingsPath,
  codexConfigPath,
  copilotSettingsPath,
  kimiConfigPath,
  piSettingsPath,
  qwenSettingsPath,
  stepConfigPath,
} from './paths.js';
import type { TargetOptions } from './registry.js';
import { readTomlFile } from './toml.js';
import type { TargetId } from './types.js';
import { isRecord, readJsonFile } from './util.js';

export function defaultModelSelector(target: TargetId, options: TargetOptions): string | undefined {
  try {
    if (target === 'copilot') {
      const value = readJsonFile(copilotSettingsPath(), { createMissing: true }).model;
      return typeof value === 'string' ? value : undefined;
    }
    if (target === 'qwen') {
      const model = readJsonFile(qwenSettingsPath(options.qwenSettings), { createMissing: true }).model;
      return isRecord(model) && typeof model.name === 'string' ? model.name : undefined;
    }
    if (target === 'codex') {
      const { data } = readTomlFile(codexConfigPath(options.codexConfig), true);
      return typeof data.model === 'string' && typeof data.model_provider === 'string' ? `${data.model_provider}/${data.model}` : undefined;
    }
    if (target === 'kimi') {
      const { data } = readTomlFile(kimiConfigPath(options.kimiConfig), true);
      return typeof data.default_model === 'string' ? data.default_model : undefined;
    }
    if (target === 'pi') {
      const settings = readJsonFile(piSettingsPath(options.piSettings), { createMissing: true });
      return typeof settings.defaultProvider === 'string' && typeof settings.defaultModel === 'string'
        ? `${settings.defaultProvider}/${settings.defaultModel}`
        : undefined;
    }
    if (target === 'step') {
      const { data } = readTomlFile(stepConfigPath(options.stepConfig), true);
      return typeof data.model === 'string' ? data.model : undefined;
    }
    const value = readJsonFile(claudeSettingsPath(options.claudeSettings), { createMissing: true }).model;
    return typeof value === 'string' ? value : undefined;
  } catch {
    return undefined;
  }
}
