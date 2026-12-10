import os from 'node:os';
import path from 'node:path';
import { expandHome } from './util.js';

export function copilotHome(): string {
  return expandHome(process.env.COPILOT_HOME ?? path.join(os.homedir(), '.copilot'));
}

export function qwenHome(): string {
  return expandHome(process.env.QWEN_CODE_HOME ?? process.env.QWEN_HOME ?? path.join(os.homedir(), '.qwen'));
}

export function copilotProvidersPath(override?: string): string {
  return expandHome(
    override ??
      process.env.OH_MY_CLI_COPILOT_CONFIG ??
      process.env.COPILOT_PROVIDERS_CONFIG ??
      path.join(copilotHome(), 'providers.json'),
  );
}

export function copilotSettingsPath(): string {
  return expandHome(
    process.env.OH_MY_CLI_COPILOT_SETTINGS ?? path.join(copilotHome(), 'settings.json'),
  );
}

export function qwenSettingsPath(override?: string): string {
  return expandHome(
    override ??
      process.env.OH_MY_CLI_QWEN_SETTINGS ??
      path.join(qwenHome(), 'settings.json'),
  );
}

export function codexHome(): string {
  return expandHome(process.env.CODEX_HOME ?? path.join(os.homedir(), '.codex'));
}

export function kimiHome(): string {
  return expandHome(process.env.KIMI_CODE_HOME ?? path.join(os.homedir(), '.kimi-code'));
}

export function piHome(): string {
  return expandHome(process.env.PI_CODING_AGENT_DIR ?? path.join(os.homedir(), '.pi', 'agent'));
}

export function stepHome(): string {
  return expandHome(process.env.STEP_CODE_HOME ?? path.join(os.homedir(), '.stepcode'));
}

export function claudeHome(): string {
  return expandHome(process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), '.claude'));
}

export function codexConfigPath(override?: string): string {
  return expandHome(override ?? process.env.OH_MY_CLI_CODEX_CONFIG ?? path.join(codexHome(), 'config.toml'));
}

export function kimiConfigPath(override?: string): string {
  return expandHome(override ?? process.env.OH_MY_CLI_KIMI_CONFIG ?? path.join(kimiHome(), 'config.toml'));
}

export function piModelsPath(override?: string): string {
  return expandHome(override ?? process.env.OH_MY_CLI_PI_MODELS ?? path.join(piHome(), 'models.json'));
}

export function piSettingsPath(override?: string): string {
  return expandHome(override ?? process.env.OH_MY_CLI_PI_SETTINGS ?? path.join(piHome(), 'settings.json'));
}

export function stepModelsPath(override?: string): string {
  return expandHome(override ?? process.env.OH_MY_CLI_STEP_MODELS ?? path.join(stepHome(), 'models.json'));
}

export function stepConfigPath(override?: string): string {
  return expandHome(override ?? process.env.OH_MY_CLI_STEP_CONFIG ?? path.join(stepHome(), 'config.toml'));
}

export function claudeSettingsPath(override?: string): string {
  return expandHome(override ?? process.env.OH_MY_CLI_CLAUDE_SETTINGS ?? path.join(claudeHome(), 'settings.json'));
}
