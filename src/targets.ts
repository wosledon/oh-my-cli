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
  defaultProtocol: Protocol;
  multiModel: boolean;
  configPath: () => string;
}

export const TARGET_METADATA: Record<TargetId, TargetMetadata> = {
  copilot: {
    label: 'GitHub Copilot CLI',
    shortLabel: 'Copilot',
    command: 'copilot',
    protocols: ['openai', 'anthropic', 'google', 'azure'],
    defaultProtocol: 'openai',
    multiModel: true,
    configPath: () => copilotProvidersPath(),
  },
  qwen: {
    label: 'Qwen Code',
    shortLabel: 'Qwen',
    command: 'qwen',
    protocols: ['openai', 'openai-responses', 'anthropic', 'gemini'],
    defaultProtocol: 'openai',
    multiModel: true,
    configPath: () => qwenSettingsPath(),
  },
  codex: {
    label: 'OpenAI Codex',
    shortLabel: 'Codex',
    command: 'codex',
    protocols: ['openai-responses'],
    defaultProtocol: 'openai-responses',
    multiModel: false,
    configPath: () => codexConfigPath(),
  },
  kimi: {
    label: 'Kimi Code',
    shortLabel: 'Kimi',
    command: 'kimi',
    protocols: ['openai', 'openai-responses', 'anthropic', 'gemini'],
    defaultProtocol: 'openai',
    multiModel: true,
    configPath: () => kimiConfigPath(),
  },
  pi: {
    label: 'Pi Coding Agent',
    shortLabel: 'Pi',
    command: 'pi',
    protocols: ['openai', 'openai-responses', 'anthropic', 'gemini'],
    defaultProtocol: 'openai',
    multiModel: true,
    configPath: () => piModelsPath(),
  },
  step: {
    label: 'Step Code',
    shortLabel: 'Step',
    command: 'step',
    protocols: ['openai', 'openai-responses', 'anthropic', 'gemini'],
    defaultProtocol: 'openai',
    multiModel: true,
    configPath: () => stepModelsPath(),
  },
  claude: {
    label: 'Claude Code',
    shortLabel: 'Claude',
    command: 'claude',
    protocols: ['anthropic'],
    defaultProtocol: 'anthropic',
    multiModel: false,
    configPath: () => claudeSettingsPath(),
  },
};

export function targetMetadata(target: TargetId): TargetMetadata {
  return TARGET_METADATA[target];
}
