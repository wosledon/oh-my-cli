import type { Protocol, TargetId } from './types.js';
import {
  claudeSettingsPath,
  codexConfigPath,
  copilotProvidersPath,
  kimiConfigPath,
  piModelsPath,
  qwenSettingsPath,
  stepModelsPath,
} from './paths.js';

export interface TargetMetadata {
  label: string;
  shortLabel: string;
  command: string;
  protocols: Protocol[];
  configPath: () => string;
}

export const TARGET_METADATA: Record<TargetId, TargetMetadata> = {
  copilot: {
    label: 'GitHub Copilot CLI',
    shortLabel: 'Copilot',
    command: 'copilot',
    protocols: ['openai', 'anthropic', 'google', 'azure'],
    configPath: () => copilotProvidersPath(),
  },
  qwen: {
    label: 'Qwen Code',
    shortLabel: 'Qwen',
    command: 'qwen',
    protocols: ['openai', 'openai-responses', 'anthropic', 'gemini'],
    configPath: () => qwenSettingsPath(),
  },
  codex: {
    label: 'OpenAI Codex',
    shortLabel: 'Codex',
    command: 'codex',
    protocols: ['openai', 'openai-responses'],
    configPath: () => codexConfigPath(),
  },
  kimi: {
    label: 'Kimi Code',
    shortLabel: 'Kimi',
    command: 'kimi',
    protocols: ['openai', 'openai-responses', 'anthropic', 'gemini'],
    configPath: () => kimiConfigPath(),
  },
  pi: {
    label: 'Pi Coding Agent',
    shortLabel: 'Pi',
    command: 'pi',
    protocols: ['openai', 'openai-responses', 'anthropic', 'gemini'],
    configPath: () => piModelsPath(),
  },
  step: {
    label: 'Step Code',
    shortLabel: 'Step',
    command: 'step',
    protocols: ['openai', 'openai-responses', 'anthropic', 'gemini'],
    configPath: () => stepModelsPath(),
  },
  claude: {
    label: 'Claude Code',
    shortLabel: 'Claude',
    command: 'claude',
    protocols: ['anthropic'],
    configPath: () => claudeSettingsPath(),
  },
};

export function targetMetadata(target: TargetId): TargetMetadata {
  return TARGET_METADATA[target];
}
