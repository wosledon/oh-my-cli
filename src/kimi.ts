import { fail } from './errors.js';
import { kimiConfigPath } from './paths.js';
import type { AddModelInput, ChangePlan, ConfiguredModel, FileChange } from './types.js';
import { quoteTomlKey, readTomlFile, removeTableToml, removeTableTomlKey, setTableToml, setTopLevelToml } from './toml.js';
import { isRecord, slugify, validateHttpUrl } from './util.js';

function kimiType(protocol: string): string {
  if (protocol === 'openai-responses') return 'openai_responses';
  if (protocol === 'gemini') return 'google-genai';
  if (protocol === 'anthropic') return 'anthropic';
  return 'openai';
}

function providerId(input: AddModelInput): string {
  return slugify(input.provider);
}

function modelAlias(input: AddModelInput): string {
  return input.model;
}

export function listKimiModels(filePath = kimiConfigPath()): ConfiguredModel[] {
  const { data } = readTomlFile(filePath);
  const providers = isRecord(data.providers) ? data.providers : {};
  const models = isRecord(data.models) ? data.models : {};
  return Object.entries(models).flatMap(([alias, value]) => {
    if (!isRecord(value) || typeof value.provider !== 'string' || typeof value.model !== 'string') return [];
    const providerValue = providers[value.provider];
    const provider = isRecord(providerValue) ? providerValue : undefined;
    const capabilities = Array.isArray(value.capabilities)
      ? value.capabilities.filter((item): item is string => typeof item === 'string')
      : [];
    return [
      {
        target: 'kimi' as const,
        provider: value.provider,
        model: value.model,
        selector: `${value.provider}/${alias}`,
        baseUrl: provider && typeof provider.base_url === 'string' ? provider.base_url : '',
        protocol: (provider && typeof provider.type === 'string' ? provider.type : 'openai') as ConfiguredModel['protocol'],
        contextWindow: typeof value.max_context_size === 'number' ? value.max_context_size : undefined,
        outputLimit: typeof value.max_output_size === 'number' ? value.max_output_size : undefined,
        vision: capabilities.includes('image_in'),
        tools: capabilities.includes('tool_use'),
        credential:
          provider && typeof provider.api_key === 'string'
            ? 'inline'
            : provider && typeof provider.api_key_env === 'string'
              ? 'env'
              : 'none',
        credentialEnv: provider && typeof provider.api_key_env === 'string' ? provider.api_key_env : undefined,
      },
    ];
  });
}

export function addKimiModel(input: AddModelInput, filePath = kimiConfigPath()): ChangePlan {
  const { raw, data } = readTomlFile(filePath, true);
  const id = providerId(input);
  const alias = modelAlias(input);
  const providerTable = `providers.${quoteTomlKey(id)}`;
  const modelTable = `models.${quoteTomlKey(alias)}`;
  let next = setTableToml(raw, providerTable, 'type', kimiType(input.protocol));
  next = setTableToml(next, providerTable, 'base_url', validateHttpUrl(input.baseUrl));
  if (input.providerDisplayName) next = setTableToml(next, providerTable, 'display_name', input.providerDisplayName);
  const providers = isRecord(data.providers) ? data.providers : {};
  const models = isRecord(data.models) ? data.models : {};
  const existingModel = isRecord(models[alias]) ? (models[alias] as Record<string, unknown>) : undefined;
  const existingProvider = isRecord(providers[id]) ? (providers[id] as Record<string, unknown>) : {};
  const hasExistingCredential = Boolean(existingProvider.api_key || existingProvider.api_key_env);
  const shouldApplyCredential = input.credential.explicit || (!hasExistingCredential && input.credential.kind !== 'none');
  if (shouldApplyCredential) {
    if (input.credential.kind === 'env' && input.credential.envName) {
      next = setTableToml(next, providerTable, 'api_key_env', input.credential.envName);
      next = removeTableTomlKey(next, providerTable, 'api_key');
    } else if (input.credential.kind === 'inline') {
      next = setTableToml(next, providerTable, 'api_key', input.credential.value ?? '');
      next = removeTableTomlKey(next, providerTable, 'api_key_env');
    } else {
      next = removeTableTomlKey(next, providerTable, 'api_key');
      next = removeTableTomlKey(next, providerTable, 'api_key_env');
    }
  }
  next = setTableToml(next, modelTable, 'provider', id);
  next = setTableToml(next, modelTable, 'model', input.model);
  if (input.contextWindow !== undefined) next = setTableToml(next, modelTable, 'max_context_size', input.contextWindow);
  else if (!existingModel && !input.reasoning && input.vision === undefined && input.tools === undefined)
    next = setTableToml(next, modelTable, 'max_context_size', 128000);
  if (input.outputLimit !== undefined) next = setTableToml(next, modelTable, 'max_output_size', input.outputLimit);
  const existingCapabilities = Array.isArray(existingModel?.capabilities)
    ? existingModel.capabilities.filter((value): value is string => typeof value === 'string')
    : [];
  const capabilities = new Set(existingCapabilities);
  for (const [capability, enabled] of [
    ['thinking', input.reasoning],
    ['image_in', input.vision],
    ['tool_use', input.tools],
  ] as const) {
    if (enabled === true) capabilities.add(capability);
    if (enabled === false) capabilities.delete(capability);
  }
  if (input.reasoning !== undefined || input.vision !== undefined || input.tools !== undefined) {
    next = setTableToml(next, modelTable, 'capabilities', [...capabilities]);
  }
  if (input.reasoningEfforts?.length) next = setTableToml(next, modelTable, 'support_efforts', input.reasoningEfforts);
  if (input.reasoningEffort) next = setTableToml(next, modelTable, 'default_effort', input.reasoningEffort);
  if (input.setDefault) next = setTopLevelToml(next, 'default_model', alias);

  const changes: FileChange[] = [{ kind: 'text', path: filePath, after: next }];
  return { target: 'kimi', action: 'add', changes, selector: `${id}/${alias}`, warnings: [] };
}

export function removeKimiModel(provider: string, model: string, removeProvider: boolean, filePath = kimiConfigPath()): ChangePlan {
  const { raw, data } = readTomlFile(filePath);
  const id = slugify(provider);
  const models = isRecord(data.models) ? data.models : {};
  const alias = Object.keys(models).find((key) => isRecord(models[key]) && models[key]!.provider === id && models[key]!.model === model);
  if (!alias) fail('model_not_found', `Kimi model ${id}/${model} was not found.`);
  let next = removeTableToml(raw, `models.${quoteTomlKey(alias)}`);
  if (removeProvider) next = removeTableToml(next, `providers.${quoteTomlKey(id)}`);
  return {
    target: 'kimi',
    action: 'remove',
    changes: [{ kind: 'text', path: filePath, after: next }],
    selector: `${id}/${alias}`,
    warnings: [],
  };
}
