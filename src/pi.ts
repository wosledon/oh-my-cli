import fs from 'node:fs';
import { fail } from './errors.js';
import { piModelsPath, piSettingsPath } from './paths.js';
import type { AddModelInput, ChangePlan, ConfiguredModel, FileChange } from './types.js';
import { isRecord, readJsonFile, slugify } from './util.js';

function piApi(protocol: string): string {
  if (protocol === 'openai-responses') return 'openai-responses';
  if (protocol === 'anthropic') return 'anthropic-messages';
  if (protocol === 'gemini') return 'google-generative-ai';
  return 'openai-completions';
}

function providerId(input: AddModelInput): string {
  return slugify(input.provider);
}

function hasCredential(provider: Record<string, unknown>): boolean {
  return typeof provider.apiKey === 'string' && provider.apiKey.length > 0 && provider.apiKey !== 'none';
}

export function listPiModels(filePath = piModelsPath()): ConfiguredModel[] {
  const raw = readJsonFile(filePath, { createMissing: true });
  const providers = isRecord(raw.providers) ? raw.providers : {};
  return Object.entries(providers).flatMap(([id, value]) => {
    if (!isRecord(value)) return [];
    const models = Array.isArray(value.models) ? value.models : [];
    return models.flatMap((model) => {
      if (!isRecord(model) || typeof model.id !== 'string') return [];
      const api = typeof model.api === 'string' ? model.api : typeof value.api === 'string' ? value.api : 'openai-completions';
      const thinking = isRecord(model.thinkingLevelMap) ? model.thinkingLevelMap : {};
      return [
        {
          target: 'pi' as const,
          provider: id,
          model: model.id,
          selector: `${id}/${model.id}`,
          baseUrl: typeof model.baseUrl === 'string' ? model.baseUrl : typeof value.baseUrl === 'string' ? value.baseUrl : '',
          protocol:
            api === 'anthropic-messages'
              ? 'anthropic'
              : api === 'google-generative-ai'
                ? 'gemini'
                : api === 'openai-responses'
                  ? 'openai-responses'
                  : 'openai',
          contextWindow: typeof model.contextWindow === 'number' ? model.contextWindow : undefined,
          outputLimit: typeof model.maxTokens === 'number' ? model.maxTokens : undefined,
          vision: Array.isArray(model.input) && model.input.includes('image'),
          tools: true,
          credential:
            typeof value.apiKey === 'string' && value.apiKey.startsWith('$')
              ? 'env'
              : typeof value.apiKey === 'string' && value.apiKey && value.apiKey !== 'none'
                ? 'inline'
                : 'none',
          credentialEnv: typeof value.apiKey === 'string' && value.apiKey.startsWith('$') ? value.apiKey.slice(1) : undefined,
          reasoning: model.reasoning === true,
          reasoningEfforts: Object.keys(thinking).filter((key) => typeof thinking[key] === 'string'),
        },
      ];
    });
  });
}

export function addPiModel(input: AddModelInput, filePath = piModelsPath(), settingsFile = piSettingsPath()): ChangePlan {
  const raw = readJsonFile(filePath, { createMissing: true });
  const id = providerId(input);
  const providers = isRecord(raw.providers) ? { ...raw.providers } : {};
  const existing = isRecord(providers[id]) ? (providers[id] as Record<string, unknown>) : {};
  const models = Array.isArray(existing.models) ? existing.models : [];
  const existingModel = models.find((entry) => isRecord(entry) && entry.id === input.model);
  const previous = isRecord(existingModel) ? existingModel : {};
  const model: Record<string, unknown> = {
    ...previous,
    id: input.model,
    ...(input.displayName ? { name: input.displayName } : {}),
    reasoning: input.reasoning ?? Boolean(previous.reasoning),
    input: input.vision === undefined ? (previous.input ?? ['text']) : input.vision ? ['text', 'image'] : ['text'],
    contextWindow: input.contextWindow ?? (typeof previous.contextWindow === 'number' ? previous.contextWindow : 128000),
    maxTokens: input.outputLimit ?? (typeof previous.maxTokens === 'number' ? previous.maxTokens : 16384),
  };
  if (input.reasoningEfforts !== undefined) {
    const thinkingLevelMap = Object.fromEntries(input.reasoningEfforts.map((effort) => [effort, effort]));
    if (input.reasoningEfforts.length > 0) model.thinkingLevelMap = thinkingLevelMap;
    else delete model.thinkingLevelMap;
  }
  const provider: Record<string, unknown> = {
    ...existing,
    ...(input.providerDisplayName ? { name: input.providerDisplayName } : {}),
    baseUrl: input.baseUrl,
    api: piApi(input.protocol),
    models: [...models.filter((entry) => !(isRecord(entry) && entry.id === input.model)), model],
  };
  const shouldApplyCredential = input.credential.explicit || (!hasCredential(existing) && input.credential.kind !== 'none');
  if (shouldApplyCredential) {
    if (input.credential.kind === 'env' && input.credential.envName) {
      provider.apiKey = `$${input.credential.envName}`;
    } else if (input.credential.kind === 'inline') {
      provider.apiKey = input.credential.value ?? '';
    } else {
      delete provider.apiKey;
    }
  }
  providers[id] = provider;
  const changes: FileChange[] = [
    {
      kind: 'json',
      path: filePath,
      after: { ...raw, providers },
    },
  ];

  if (input.setDefault) {
    const settingsPath = settingsFile;
    const settings = readJsonFile(settingsPath, { createMissing: true });
    const nextSettings: Record<string, unknown> = { ...settings, defaultProvider: id, defaultModel: input.model };
    if (input.reasoningEffort) nextSettings.defaultThinkingLevel = input.reasoningEffort;
    changes.push({ kind: 'json', path: settingsPath, after: nextSettings });
  }
  return { target: 'pi', action: 'add', changes, selector: `${id}/${input.model}`, warnings: [] };
}

export function removePiModel(
  provider: string,
  model: string,
  removeProvider: boolean,
  filePath = piModelsPath(),
  settingsFile = piSettingsPath(),
): ChangePlan {
  const raw = readJsonFile(filePath, { createMissing: true });
  const id = slugify(provider);
  const providers = isRecord(raw.providers) ? { ...raw.providers } : {};
  const existing = isRecord(providers[id]) ? (providers[id] as Record<string, unknown>) : undefined;
  const models = Array.isArray(existing?.models) ? existing.models : [];
  if (!models.some((entry) => isRecord(entry) && entry.id === model)) {
    fail('model_not_found', `Pi model ${id}/${model} was not found.`);
  }
  const nextModels = models.filter((entry) => !(isRecord(entry) && entry.id === model));
  if (removeProvider && nextModels.length === 0) delete providers[id];
  else providers[id] = { ...existing, models: nextModels };
  const changes: FileChange[] = [{ kind: 'json', path: filePath, after: { ...raw, providers } }];
  const settingsPath = settingsFile;
  if (fs.existsSync(settingsPath)) {
    const settings = readJsonFile(settingsPath, { createMissing: true });
    if (settings.defaultProvider === id && settings.defaultModel === model) {
      changes.push({ kind: 'json', path: settingsPath, after: { ...settings, defaultProvider: undefined, defaultModel: undefined } });
    }
  }
  return { target: 'pi', action: 'remove', changes, selector: `${id}/${model}`, warnings: [] };
}
