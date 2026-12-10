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
import { isRecord, readJsonFile, slugify, validateHttpUrl } from './util.js';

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

interface QwenConfig {
  raw: Record<string, unknown>;
  providers: Record<string, QwenProviderRecord>;
}

function readConfig(filePath: string): QwenConfig {
  const raw = readJsonFile(filePath, { createMissing: true });
  if (raw.modelProviders !== undefined) {
    fail(
      'unsupported_qwen_schema',
      'This Qwen Code build uses the legacy "providers" schema. The "modelProviders" schema is not supported yet.',
    );
  }
  const value = raw.providers ?? {};
  if (!isRecord(value)) {
    fail('invalid_config', `${filePath}: "providers" must be an object.`);
  }
  const providers: Record<string, QwenProviderRecord> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (!isRecord(entry) || typeof entry.baseUrl !== 'string') {
      fail('invalid_config', `Invalid Qwen provider entry at ${filePath}:providers.${key}.`);
    }
    providers[key] = entry as QwenProviderRecord;
  }
  return { raw, providers };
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
  return Object.entries(config.providers).flatMap(([providerKey, provider]) =>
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
}

export function addQwenModel(input: AddModelInput, filePath = qwenSettingsPath()): ChangePlan {
  if (input.alias) {
    fail('alias_unsupported', 'Qwen Code preview does not support model aliases; omit --alias.');
  }
  const config = readConfig(filePath);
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
  const provider = config.providers[providerKey];
  if (!provider) fail('provider_not_found', `Qwen provider "${providerKey}" was not found.`);
  provider.models ??= [];
  const providerModels = provider.models;
  const remainingModels = providerModels.filter((entry) => entry.model !== modelId);
  if (remainingModels.length === providerModels.length) {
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
