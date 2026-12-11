import { fail } from './errors.js';
import { qwenSettingsPath } from './paths.js';
import type {
  AddModelInput,
  ChangePlan,
  ConfiguredModel,
  CredentialInput,
  FileChange,
  Protocol,
} from './types.js';
import { defaultApiKeyEnvName, isRecord, readJsonFile, slugify, validateHttpUrl } from './util.js';

interface QwenModelRecord extends Record<string, unknown> {
  model: string;
  contextWindow?: number;
  maxOutputTokens?: number;
  capabilities?: Record<string, unknown>;
}

interface QwenProviderRecord extends Record<string, unknown> {
  protocol: string;
  baseUrl: string;
  models?: QwenModelRecord[];
  apiKey?: string;
}

interface QwenProviderModelRecord extends Record<string, unknown> {
  id: string;
  name?: string;
  envKey?: string;
  baseUrl?: string;
  wireApi?: string;
  capabilities?: Record<string, unknown>;
  generationConfig?: Record<string, unknown>;
}

interface QwenConfig {
  raw: Record<string, unknown>;
  schema: 'legacy' | 'modelProviders';
  providers: Record<string, QwenProviderRecord>;
  modelProviders: Record<string, QwenProviderModelRecord[]>;
  providerProtocol: Record<string, string>;
}

const BUILTIN_PROVIDER_PROTOCOLS: Record<string, Protocol> = {
  openai: 'openai',
  'openai-responses': 'openai-responses',
  anthropic: 'anthropic',
  gemini: 'gemini',
  'vertex-ai': 'gemini',
};

function defaultBaseUrl(protocol: Protocol): string {
  if (protocol === 'anthropic') return 'https://api.anthropic.com';
  if (protocol === 'gemini') return 'https://generativelanguage.googleapis.com/v1beta';
  return 'https://api.openai.com/v1';
}

function readConfig(filePath: string): QwenConfig {
  const raw = readJsonFile(filePath, { createMissing: true });
  const legacyValue = raw.providers ?? {};
  if (!isRecord(legacyValue)) {
    fail('invalid_config', `${filePath}: "providers" must be an object.`);
  }
  const providers: Record<string, QwenProviderRecord> = {};
  for (const [key, entry] of Object.entries(legacyValue)) {
    if (!isRecord(entry) || typeof entry.baseUrl !== 'string') {
      fail('invalid_config', `Invalid Qwen provider entry at ${filePath}:providers.${key}.`);
    }
    providers[key] = entry as QwenProviderRecord;
  }

  const modelProviders: Record<string, QwenProviderModelRecord[]> = {};
  if (raw.modelProviders !== undefined) {
    if (!isRecord(raw.modelProviders)) {
      fail('invalid_config', `${filePath}: "modelProviders" must be an object.`);
    }
    for (const [providerKey, entries] of Object.entries(raw.modelProviders)) {
      if (!Array.isArray(entries)) {
        fail('invalid_config', `${filePath}:modelProviders.${providerKey} must be an array.`);
      }
      for (const [index, entry] of entries.entries()) {
        if (!isRecord(entry) || typeof entry.id !== 'string' || !entry.id) {
          fail('invalid_config', `${filePath}:modelProviders.${providerKey}[${index}] must have a non-empty "id".`);
        }
      }
      modelProviders[providerKey] = entries as QwenProviderModelRecord[];
    }
  }

  const providerProtocol: Record<string, string> = {};
  if (raw.providerProtocol !== undefined) {
    if (!isRecord(raw.providerProtocol)) {
      fail('invalid_config', `${filePath}: "providerProtocol" must be an object.`);
    }
    for (const [key, value] of Object.entries(raw.providerProtocol)) {
      if (typeof value !== 'string') {
        fail('invalid_config', `${filePath}:providerProtocol.${key} must be a string.`);
      }
      providerProtocol[key] = value;
    }
  }

  return {
    raw,
    schema: raw.modelProviders !== undefined || raw.$version === 4 ? 'modelProviders' : 'legacy',
    providers,
    modelProviders,
    providerProtocol,
  };
}

function protocolForProvider(config: QwenConfig, providerKey: string): Protocol | undefined {
  const mapped = config.providerProtocol[providerKey] ?? BUILTIN_PROVIDER_PROTOCOLS[providerKey];
  return mapped === 'openai' || mapped === 'openai-responses' || mapped === 'anthropic' || mapped === 'gemini'
    ? mapped
    : undefined;
}

function protocolForModel(config: QwenConfig, providerKey: string, model: QwenProviderModelRecord): Protocol | undefined {
  if (model.wireApi === 'responses') return 'openai-responses';
  if (model.wireApi === 'chat-completions') return 'openai';
  return protocolForProvider(config, providerKey);
}

function hasCredential(provider: QwenProviderRecord): boolean {
  return Boolean(provider.apiKey);
}

function applyCredential(
  provider: QwenProviderRecord,
  credential: CredentialInput,
  warnings: string[],
): void {
  if (credential.kind === 'inline' && credential.value) {
    provider.apiKey = credential.value;
    warnings.push('API key is stored in plain text in settings.json.');
    return;
  }
  if (credential.kind === 'env' && credential.envName) {
    provider.apiKey = `$${credential.envName}`;
    warnings.push(`API key is read at request time from ${credential.envName}; the key itself is not stored.`);
    return;
  }
  if (credential.kind === 'none') {
    delete provider.apiKey;
  }
}

function authTypeFor(protocol: Protocol): string | undefined {
  if (protocol === 'anthropic') return 'api-key';
  if (protocol === 'gemini') return 'google-api-key';
  return undefined;
}

export function listQwenModels(filePath = qwenSettingsPath()): ConfiguredModel[] {
  const config = readConfig(filePath);
  const legacyModels = Object.entries(config.providers).flatMap(([providerKey, provider]) =>
    (provider.models ?? []).map((model) => {
      const credential = provider.apiKey
        ? /^\$[A-Z_][A-Z0-9_]*$/.test(provider.apiKey)
          ? 'env'
          : 'inline'
        : 'none';
      return {
        target: 'qwen' as const,
        provider: providerKey,
        providerDisplayName:
          typeof provider.displayName === 'string' ? provider.displayName : undefined,
        model: model.model,
        selector: `${providerKey}/${model.model}`,
        baseUrl: provider.baseUrl,
        protocol: (provider.protocol ?? 'openai') as Protocol,
        displayName: typeof model.displayName === 'string' ? model.displayName : undefined,
        contextWindow:
          typeof model.contextWindow === 'number' ? model.contextWindow : undefined,
        outputLimit:
          typeof model.maxOutputTokens === 'number' ? model.maxOutputTokens : undefined,
        vision:
          isRecord(model.capabilities) && model.capabilities.vision === true,
        tools:
          isRecord(model.capabilities) && model.capabilities.tools === true,
        credential,
        credentialEnv: credential === 'env' ? provider.apiKey?.slice(1) : undefined,
      } satisfies ConfiguredModel;
    }),
  );

  const providerModels = Object.entries(config.modelProviders).flatMap(([providerKey, models]) =>
    models.map((model) => {
      const protocol = protocolForModel(config, providerKey, model);
      if (!protocol) {
        fail('invalid_config', `Qwen provider "${providerKey}" has no valid providerProtocol mapping.`);
      }
      const generationConfig = isRecord(model.generationConfig) ? model.generationConfig : {};
      const samplingParams = isRecord(generationConfig.samplingParams) ? generationConfig.samplingParams : {};
      const capabilities = isRecord(model.capabilities) ? model.capabilities : {};
      const reasoning = isRecord(capabilities.reasoning) ? capabilities.reasoning : undefined;
      return {
        target: 'qwen' as const,
        provider: providerKey,
        model: model.id,
        selector: `${providerKey}/${model.id}`,
        baseUrl: typeof model.baseUrl === 'string' ? model.baseUrl : defaultBaseUrl(protocol),
        protocol,
        displayName: typeof model.name === 'string' ? model.name : undefined,
        contextWindow:
          typeof generationConfig.contextWindowSize === 'number'
            ? generationConfig.contextWindowSize
            : undefined,
        outputLimit: typeof samplingParams.max_tokens === 'number' ? samplingParams.max_tokens : undefined,
        vision: capabilities.vision === true,
        tools: capabilities.agent === true,
        credential: typeof model.envKey === 'string' && model.envKey ? 'env' : 'none',
        credentialEnv: typeof model.envKey === 'string' ? model.envKey : undefined,
        reasoning: reasoning?.thinking === true ? true : undefined,
        reasoningEfforts: Array.isArray(reasoning?.efforts)
          ? reasoning.efforts.filter((effort): effort is string => typeof effort === 'string')
          : undefined,
      } satisfies ConfiguredModel;
    }),
  );

  return [...legacyModels, ...providerModels];
}

function addModelProviderModel(
  input: AddModelInput,
  config: QwenConfig,
  filePath: string,
): ChangePlan {
  const providerKey = input.providerName ?? slugify(input.provider);
  const baseUrl = validateHttpUrl(input.baseUrl);
  const warnings: string[] = [];
  const existingProtocol = protocolForProvider(config, providerKey);
  if (existingProtocol && existingProtocol !== input.protocol && !(existingProtocol === 'openai' && input.protocol === 'openai-responses')) {
    fail(
      'provider_conflict',
      `Provider "${providerKey}" is already mapped to "${existingProtocol}". Use --provider-name to create a separate provider.`,
    );
  }
  if (!existingProtocol) {
    config.providerProtocol[providerKey] = input.protocol === 'openai-responses' ? 'openai' : input.protocol;
  }

  const models = (config.modelProviders[providerKey] ??= []);
  const existingModel = models.find((entry) => entry.id === input.model);
  if (existingModel) {
    const modelProtocol = protocolForModel(config, providerKey, existingModel);
    const modelBaseUrl = typeof existingModel.baseUrl === 'string'
      ? validateHttpUrl(existingModel.baseUrl)
      : defaultBaseUrl(modelProtocol ?? input.protocol);
    if (modelProtocol !== input.protocol || modelBaseUrl !== baseUrl) {
      fail(
        'provider_conflict',
        `Model "${providerKey}/${input.model}" already exists with a different base URL or protocol.`,
      );
    }
  }

  const model: QwenProviderModelRecord = { ...(existingModel ?? {}), id: input.model, baseUrl };
  if (input.displayName) model.name = input.displayName;
  if (input.protocol === 'openai-responses') model.wireApi = 'responses';
  else delete model.wireApi;

  const env = isRecord(config.raw.env) ? { ...config.raw.env } : {};
  const shouldApplyCredential = input.credential.explicit || (!model.envKey && input.credential.kind !== 'none');
  if (shouldApplyCredential && input.credential.kind === 'inline' && input.credential.value) {
    const envName = model.envKey && /api[-_]?key|bearer[-_]?token|secret|password|authorization/i.test(model.envKey)
      ? model.envKey
      : defaultApiKeyEnvName(providerKey);
    model.envKey = envName;
    env[envName] = input.credential.value;
    config.raw.env = env;
    warnings.push('API key is stored in plain text in settings.json.');
  } else if (shouldApplyCredential && input.credential.kind === 'env' && input.credential.envName) {
    model.envKey = input.credential.envName;
    warnings.push(`API key is read at request time from ${input.credential.envName}; the key itself is not stored.`);
  } else if (input.credential.kind === 'none' && input.credential.explicit) {
    delete model.envKey;
  }

  const capabilities: Record<string, unknown> = isRecord(model.capabilities) ? { ...model.capabilities } : {};
  if (input.vision !== undefined) capabilities.vision = input.vision;
  if (input.tools !== undefined) capabilities.agent = input.tools;
  if (input.reasoning) {
    capabilities.reasoning = {
      thinking: true,
      ...(input.reasoningEfforts?.length
        ? { efforts: input.reasoningEfforts }
        : { toggleOnly: true }),
      disableField: input.protocol === 'anthropic' || input.protocol === 'gemini' ? 'thinking' : 'enable_thinking',
    };
  }
  if (Object.keys(capabilities).length > 0) model.capabilities = capabilities;

  const generationConfig: Record<string, unknown> = isRecord(model.generationConfig)
    ? { ...model.generationConfig }
    : {};
  if (input.contextWindow !== undefined) generationConfig.contextWindowSize = input.contextWindow;
  if (input.outputLimit !== undefined) {
    const samplingParams = isRecord(generationConfig.samplingParams) ? { ...generationConfig.samplingParams } : {};
    samplingParams.max_tokens = input.outputLimit;
    generationConfig.samplingParams = samplingParams;
  }
  if (Object.keys(generationConfig).length > 0) model.generationConfig = generationConfig;

  if (existingModel) Object.assign(existingModel, model);
  else models.push(model);

  const selector = `${providerKey}/${input.model}`;
  if (input.setDefault) {
    const modelConfig = isRecord(config.raw.model) ? config.raw.model : {};
    config.raw.model = { ...modelConfig, name: input.model };
    const securityConfig = isRecord(config.raw.security) ? config.raw.security : {};
    const authConfig = isRecord(securityConfig.auth) ? securityConfig.auth : {};
    config.raw.security = { ...securityConfig, auth: { ...authConfig, selectedType: providerKey } };
  }
  if (input.credential.kind === 'none') {
    warnings.push('No API credential was configured; the provider must accept unauthenticated requests.');
  }

  config.raw.$version = 4;
  return {
    target: 'qwen',
    action: 'add',
    changes: [
      {
        kind: 'json',
        path: filePath,
        after: {
          ...config.raw,
          modelProviders: config.modelProviders,
          ...(Object.keys(config.providerProtocol).length > 0 ? { providerProtocol: config.providerProtocol } : {}),
        },
      },
    ],
    selector,
    warnings,
  };
}

export function addQwenModel(input: AddModelInput, filePath = qwenSettingsPath()): ChangePlan {
  if (input.alias) {
    fail('alias_unsupported', 'Qwen Code preview does not support model aliases; omit --alias.');
  }
  const config = readConfig(filePath);
  if (config.schema === 'modelProviders') return addModelProviderModel(input, config, filePath);
  const providerKey = input.providerName ?? slugify(input.provider);
  const baseUrl = validateHttpUrl(input.baseUrl);
  const warnings: string[] = [];
  const existingProvider = config.providers[providerKey];
  let provider: QwenProviderRecord;

  if (existingProvider) {
    if (existingProvider.baseUrl !== baseUrl || (existingProvider.protocol ?? 'openai') !== input.protocol) {
      fail(
        'provider_conflict',
        `Provider "${providerKey}" already exists with a different base URL or protocol. Use --provider-name to create a separate provider.`,
      );
    }
    provider = existingProvider;
    if (input.credential.explicit || (!hasCredential(provider) && input.credential.kind !== 'none')) {
      applyCredential(provider, input.credential, warnings);
    }
  } else {
    const authType = authTypeFor(input.protocol);
    provider = {
      protocol: input.protocol,
      baseUrl,
      ...(authType ? { authType } : {}),
      models: [],
    };
    applyCredential(provider, input.credential, warnings);
    config.providers[providerKey] = provider;
  }

  if (input.providerDisplayName) provider.displayName = input.providerDisplayName;
  provider.models ??= [];
  const existingModel = provider.models.find((entry) => entry.model === input.model);
  const capabilities: Record<string, unknown> = isRecord(existingModel?.capabilities)
    ? { ...(existingModel.capabilities as Record<string, unknown>) }
    : {};
  if (input.tools !== undefined) capabilities.tools = input.tools;
  if (input.vision !== undefined) capabilities.vision = input.vision;
  if (input.reasoning) {
    capabilities.thinking = {
      modes: ['enabled'],
      ...(input.reasoningEfforts?.length
        ? {
            supportsEffort: true,
            supportedEffortLevels: input.reasoningEfforts,
          }
        : {}),
    };
  }

  const model: QwenModelRecord = {
    ...(existingModel ?? {}),
    model: input.model,
    ...(input.displayName ? { displayName: input.displayName } : {}),
    ...(input.contextWindow !== undefined ? { contextWindow: input.contextWindow } : {}),
    ...(input.outputLimit !== undefined ? { maxOutputTokens: input.outputLimit } : {}),
    ...(Object.keys(capabilities).length > 0 ? { capabilities } : {}),
  };
  if (existingModel) {
    Object.assign(existingModel, model);
  } else {
    provider.models.push(model);
  }

  const selector = `${providerKey}/${input.model}`;
  if (input.setDefault) {
    const modelConfig = isRecord(config.raw.model) ? config.raw.model : {};
    config.raw.model = { ...modelConfig, name: selector };
    const securityConfig = isRecord(config.raw.security) ? config.raw.security : {};
    const authConfig = isRecord(securityConfig.auth) ? securityConfig.auth : {};
    config.raw.security = { ...securityConfig, auth: { ...authConfig, selectedType: providerKey } };
  }
  const changes: FileChange[] = [
    {
      kind: 'json',
      path: filePath,
      after: {
        ...config.raw,
        providers: config.providers,
      },
    },
  ];
  if (input.credential.kind === 'none') {
    warnings.push('No API credential was configured; the provider must accept unauthenticated requests.');
  }

  return { target: 'qwen', action: 'add', changes, selector, warnings };
}

export function removeQwenModel(
  providerKey: string,
  modelId: string,
  removeProvider: boolean,
  filePath = qwenSettingsPath(),
): ChangePlan {
  const config = readConfig(filePath);
  const providerModels = config.modelProviders[providerKey];
  if (providerModels) {
    const remainingModels = providerModels.filter((entry) => entry.id !== modelId);
    if (remainingModels.length === providerModels.length) {
      fail('model_not_found', `Qwen model "${providerKey}/${modelId}" was not found.`);
    }
    if (removeProvider && remainingModels.length > 0) {
      fail(
        'provider_in_use',
        `Provider "${providerKey}" still has configured models. Remove them first or omit --remove-provider.`,
      );
    }
    config.modelProviders[providerKey] = remainingModels;
    if (removeProvider) {
      delete config.modelProviders[providerKey];
      delete config.providerProtocol[providerKey];
    }
    return {
      target: 'qwen',
      action: 'remove',
      changes: [
        {
          kind: 'json',
          path: filePath,
          after: {
            ...config.raw,
            modelProviders: config.modelProviders,
            providerProtocol: config.providerProtocol,
          },
        },
      ],
      selector: `${providerKey}/${modelId}`,
      warnings: [],
    };
  }

  const provider = config.providers[providerKey];
  if (!provider) fail('provider_not_found', `Qwen provider "${providerKey}" was not found.`);
  provider.models ??= [];
  const legacyModels = provider.models;
  const remainingModels = legacyModels.filter((entry) => entry.model !== modelId);
  if (remainingModels.length === legacyModels.length) {
    fail('model_not_found', `Qwen model "${providerKey}/${modelId}" was not found.`);
  }
  if (removeProvider && remainingModels.length > 0) {
    fail(
      'provider_in_use',
      `Provider "${providerKey}" still has configured models. Remove them first or omit --remove-provider.`,
    );
  }

  provider.models = remainingModels;
  if (removeProvider) delete config.providers[providerKey];
  return {
    target: 'qwen',
    action: 'remove',
    changes: [
      {
        kind: 'json',
        path: filePath,
        after: {
          ...config.raw,
          providers: config.providers,
        },
      },
    ],
    selector: `${providerKey}/${modelId}`,
    warnings: [],
  };
}
