import { addCopilotModel, listCopilotModels, removeCopilotModel } from './copilot.js';
import { addCodexModel, listCodexModels, removeCodexModel } from './codex.js';
import { addClaudeModel, listClaudeModels, removeClaudeModel } from './claude.js';
import { addKimiModel, listKimiModels, removeKimiModel } from './kimi.js';
import { addPiModel, listPiModels, removePiModel } from './pi.js';
import { addQwenModel, listQwenModels, removeQwenModel } from './qwen.js';
import { addStepModel, listStepModels, removeStepModel } from './step.js';
import {
  claudeSettingsPath,
  codexConfigPath,
  copilotProvidersPath,
  kimiConfigPath,
  piModelsPath,
  qwenSettingsPath,
  stepModelsPath,
} from './paths.js';
import type { AddModelInput, ChangePlan, ConfiguredModel, TargetId } from './types.js';

export interface TargetOptions {
  copilotConfig?: string;
  qwenSettings?: string;
  codexConfig?: string;
  kimiConfig?: string;
  piModels?: string;
  piSettings?: string;
  stepModels?: string;
  stepConfig?: string;
  claudeSettings?: string;
}

export interface TargetAdapter {
  configPath: (options: TargetOptions) => string;
  add: (input: AddModelInput, options: TargetOptions) => ChangePlan;
  list: (options: TargetOptions) => ConfiguredModel[];
  remove: (provider: string, model: string, removeProvider: boolean, options: TargetOptions) => ChangePlan;
}

export const TARGET_ADAPTERS: Record<TargetId, TargetAdapter> = {
  copilot: {
    configPath: (options) => copilotProvidersPath(options.copilotConfig),
    add: (input, options) => addCopilotModel(input, options.copilotConfig),
    list: (options) => listCopilotModels(options.copilotConfig),
    remove: (provider, model, removeProvider, options) => removeCopilotModel(provider, model, removeProvider, options.copilotConfig),
  },
  qwen: {
    configPath: (options) => qwenSettingsPath(options.qwenSettings),
    add: (input, options) => addQwenModel(input, options.qwenSettings),
    list: (options) => listQwenModels(options.qwenSettings),
    remove: (provider, model, removeProvider, options) => removeQwenModel(provider, model, removeProvider, options.qwenSettings),
  },
  codex: {
    configPath: (options) => codexConfigPath(options.codexConfig),
    add: (input, options) => addCodexModel(input, options.codexConfig),
    list: (options) => listCodexModels(options.codexConfig),
    remove: (provider, model, removeProvider, options) => removeCodexModel(provider, model, removeProvider, options.codexConfig),
  },
  kimi: {
    configPath: (options) => kimiConfigPath(options.kimiConfig),
    add: (input, options) => addKimiModel(input, options.kimiConfig),
    list: (options) => listKimiModels(options.kimiConfig),
    remove: (provider, model, removeProvider, options) => removeKimiModel(provider, model, removeProvider, options.kimiConfig),
  },
  pi: {
    configPath: (options) => piModelsPath(options.piModels),
    add: (input, options) => addPiModel(input, options.piModels, options.piSettings),
    list: (options) => listPiModels(options.piModels),
    remove: (provider, model, removeProvider, options) =>
      removePiModel(provider, model, removeProvider, options.piModels, options.piSettings),
  },
  step: {
    configPath: (options) => stepModelsPath(options.stepModels),
    add: (input, options) => addStepModel(input, options.stepModels, options.stepConfig),
    list: (options) => listStepModels(options.stepModels),
    remove: (provider, model, removeProvider, options) =>
      removeStepModel(provider, model, removeProvider, options.stepModels, options.stepConfig),
  },
  claude: {
    configPath: (options) => claudeSettingsPath(options.claudeSettings),
    add: (input, options) => addClaudeModel(input, options.claudeSettings),
    list: (options) => listClaudeModels(options.claudeSettings),
    remove: (provider, model, removeProvider, options) => removeClaudeModel(provider, model, removeProvider, options.claudeSettings),
  },
};
