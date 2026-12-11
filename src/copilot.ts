import { fail } from './errors.js';
import { copilotProvidersPath, copilotSettingsPath } from './paths.js';
import type {
  AddModelInput,
  ChangePlan,
  ConfiguredModel,
  CredentialInput,
  FileChange,
  JsoncSetChange,
} from './types.js';
import { envNameFromCommand, isRecord, readJsonFile, slugify, validateHttpUrl } from './util.js';

interface CopilotProviderRecord extends Record<string, unknown> {
  name: string;
  baseUrl: string;
  type?: string;
  apiKey?: string;
  apiKeyCommand?: string;
  bearerToken?: string;
}

interface CopilotModelRecord extends Record<string, unknown> {
  id: string;
  provider: string;
}

interface CopilotConfig {
  raw: Record<string, unknown>;
  providers: CopilotProviderRecord[];
  models: CopilotModelRecord[];
}

function readConfig(filePath: string): CopilotConfig {
  const raw = readJsonFile(filePath, { createMissing: true });
  const providersValue = raw.providers ?? [];
  const modelsValue = raw.models ?? [];
  if (!Array.isArray(providersValue) || !Array.isArray(modelsValue)) {
    fail('invalid_config', `${filePath} must contain "providers" and "models" arrays.`);
  }
  const providers = providersValue.map((entry, index) => {
    if (!isRecord(entry) || typeof entry.name !== 'string' || typeof entry.baseUrl !== 'string') {
      fail('invalid_config', `Invalid provider entry at ${filePath}:providers[${index}].`);
    }
    return entry as CopilotProviderRecord;
  });
  const models = modelsValue.map((entry, index) => {
    if (!isRecord(entry) || typeof entry.id !== 'string' || typeof entry.provider !== 'string') {
      fail('invalid_config', `Invalid model entry at ${filePath}:models[${index}].`);
    }
    return entry as CopilotModelRecord;
  });
  return { raw, providers, models };
}

function hasCredential(provider: CopilotProviderRecord): boolean {
  return Boolean(provider.apiKey || provider.apiKeyCommand || provider.bearerToken);
}

function envCommand(envName: string): string {
  if (process.platform === 'win32') {
    return `powershell.exe -NoProfile -NonInteractive -Command "[Console]::Out.Write([Environment]::GetEnvironmentVariable('${envName}'))"`;
  }
  return `printenv ${envName}`;
}

function applyCredential(
  provider: CopilotProviderRecord,
  credential: CredentialInput,
  warnings: string[],
): void {
  if (credential.kind === 'inline' && credential.value) {
    provider.apiKey = credential.value;
    delete provider.apiKeyCommand;
    delete provider.bearerToken;
    warnings.push('API key is stored in plain text in providers.json.');
    return;
  }
  if (credential.kind === 'env' && credential.envName) {
    provider.apiKeyCommand = envCommand(credential.envName);
    delete provider.apiKey;
    delete provider.bearerToken;
    if (process.env[credential.envName]) {
      warnings.push(`API key is read at request time from ${credential.envName}; the key itself is not stored.`);
    } else {
      warnings.push(`Environment variable ${credential.envName} is not set in this shell; set it before using this provider.`);
    }
    return;
  }
  if (credential.kind === 'none') {
    delete provider.apiKey;
    delete provider.apiKeyCommand;
    delete provider.bearerToken;
  }
}

function mergeSupports(
  existing: unknown,
  vision?: boolean,
  tools?: boolean,
  reasoningEfforts?: string[],
): unknown {
  const current = isRecord(existing) ? existing : {};
  const supports = isRecord(current.supports) ? current.supports : {};
  return {
    ...current,
    supports: {
      ...supports,
      ...(vision === undefined ? {} : { vision }),
      ...(tools === undefined ? {} : { toolCalls: tools }),
      ...(reasoningEfforts?.length ? { reasoning_effort: reasoningEfforts } : {}),
    },
  };
}

export function listCopilotModels(filePath = copilotProvidersPath()): ConfiguredModel[] {
  const config = readConfig(filePath);
  return config.models.flatMap((model) => {
    const provider = config.providers.find((entry) => entry.name === model.provider);
    if (!provider) return [];
    const credential = provider.apiKeyCommand
      ? 'command'
      : provider.bearerToken
        ? 'bearer'
        : provider.apiKey
          ? 'inline'
          : 'none';
    return [
      {
        target: 'copilot' as const,
        provider: provider.name,
        providerDisplayName: typeof provider.displayName === 'string' ? provider.displayName : undefined,
        model: model.id,
        selector: `${provider.name}/${model.id}`,
        baseUrl: provider.baseUrl,
        protocol: (provider.type ?? 'openai') as ConfiguredModel['protocol'],
        wireModel: typeof model.wireModel === 'string' ? model.wireModel : undefined,
        displayName: typeof model.name === 'string' ? model.name : undefined,
        contextWindow:
          typeof model.maxContextWindowTokens === 'number' ? model.maxContextWindowTokens : undefined,
        outputLimit: typeof model.maxOutputTokens === 'number' ? model.maxOutputTokens : undefined,
        vision:
          isRecord(model.capabilities) &&
          isRecord(model.capabilities.supports) &&
          model.capabilities.supports.vision === true,
        tools:
          isRecord(model.capabilities) &&
          isRecord(model.capabilities.supports) &&
          (model.capabilities.supports.toolCalls === true ||
            model.capabilities.supports.tool_calls === true),
        credential,
        credentialEnv: credential === 'command' && typeof provider.apiKeyCommand === 'string'
          ? envNameFromCommand(provider.apiKeyCommand)
          : undefined,
      },
    ];
  });
}

export function addCopilotModel(input: AddModelInput, filePath = copilotProvidersPath()): ChangePlan {
  const config = readConfig(filePath);
  const providerName = input.providerName ?? slugify(input.provider);
  if (providerName.includes('/')) {
    fail('invalid_provider_name', 'Copilot provider names must not contain "/".');
  }
  const baseUrl = validateHttpUrl(input.baseUrl);
  const warnings: string[] = [];
  const existingProvider = config.providers.find((entry) => entry.name === providerName);
  let provider: CopilotProviderRecord;

  if (existingProvider) {
    if (existingProvider.baseUrl !== baseUrl || (existingProvider.type ?? 'openai') !== input.protocol) {
      fail(
        'provider_conflict',
        `Provider "${providerName}" already exists with a different base URL or protocol. Use --provider-name to create a separate provider.`,
      );
    }
    provider = existingProvider;
    if (input.credential.explicit || (!hasCredential(provider) && input.credential.kind !== 'none')) {
      applyCredential(provider, input.credential, warnings);
    }
  } else {
    provider = {
      name: providerName,
      type: input.protocol,
      baseUrl,
      ...(input.wireApi === 'responses' ? { wireApi: 'responses' } : {}),
    };
    applyCredential(provider, input.credential, warnings);
    config.providers.push(provider);
  }

  if (input.providerDisplayName) provider.displayName = input.providerDisplayName;

  const modelId = input.alias ?? input.model;
  const existingModel = config.models.find(
    (entry) => entry.provider === providerName && entry.id === modelId,
  );
  const newModel: CopilotModelRecord = {
    ...(existingModel ?? {}),
    id: modelId,
    provider: providerName,
  };
  if (input.alias) {
    newModel.wireModel = input.model;
    newModel.modelId = input.model;
  }
  if (input.displayName) newModel.name = input.displayName;
  if (input.contextWindow !== undefined) {
    newModel.maxContextWindowTokens = input.contextWindow;
    newModel.maxPromptTokens = Math.max(
      1,
      input.outputLimit === undefined ? input.contextWindow : input.contextWindow - input.outputLimit,
    );
  }
  if (input.outputLimit !== undefined) newModel.maxOutputTokens = input.outputLimit;
  if (input.vision !== undefined || input.tools !== undefined || input.reasoningEfforts?.length) {
    newModel.capabilities = mergeSupports(
      newModel.capabilities,
      input.vision,
      input.tools,
      input.reasoningEfforts,
    );
  }

  if (existingModel) {
    Object.assign(existingModel, newModel);
  } else {
    config.models.push(newModel);
  }

  const changes: FileChange[] = [
    {
      kind: 'json',
      path: filePath,
      after: {
        ...config.raw,
        providers: config.providers,
        models: config.models,
      },
    },
  ];
  const selector = `${providerName}/${modelId}`;
  const settingsChanges: JsoncSetChange[] = [];
  if (input.setDefault) {
    settingsChanges.push({ kind: 'jsonc-set', path: copilotSettingsPath(), setPath: ['model'], value: selector });
  }
  if (input.reasoningEffort) {
    settingsChanges.push({
      kind: 'jsonc-set',
      path: copilotSettingsPath(),
      setPath: ['effortLevel'],
      value: input.reasoningEffort,
    });
  }
  if (settingsChanges.length === 1) {
    changes.push(settingsChanges[0]!);
  } else if (settingsChanges.length > 1) {
    const firstPath = settingsChanges[0]!.path;
    if (settingsChanges.every((change) => change.path === firstPath && change.kind === 'jsonc-set')) {
      changes.push({
        kind: 'jsonc-set-many',
        path: firstPath,
        sets: settingsChanges.map((change) => ({ setPath: change.setPath, value: change.value })),
      });
    } else {
      changes.push(...settingsChanges);
    }
  }
  if (input.credential.kind === 'none') {
    warnings.push('No API credential was configured; the provider must accept unauthenticated requests.');
  }

  return { target: 'copilot', action: 'add', changes, selector, warnings };
}

export function removeCopilotModel(
  providerName: string,
  modelId: string,
  removeProvider: boolean,
  filePath = copilotProvidersPath(),
): ChangePlan {
  const config = readConfig(filePath);
  const provider = config.providers.find((entry) => entry.name === providerName);
  if (!provider) fail('provider_not_found', `Copilot provider "${providerName}" was not found.`);
  const providerModels = config.models.filter((entry) => entry.provider === providerName);
  const remainingModels = providerModels.filter((entry) => entry.id !== modelId);
  if (remainingModels.length === providerModels.length) {
    fail('model_not_found', `Copilot model "${providerName}/${modelId}" was not found.`);
  }
  if (removeProvider && remainingModels.length > 0) {
    fail(
      'provider_in_use',
      `Provider "${providerName}" still has configured models. Remove them first or omit --remove-provider.`,
    );
  }

  config.models = config.models.filter(
    (entry) => !(entry.provider === providerName && entry.id === modelId),
  );
  if (removeProvider) config.providers = config.providers.filter((entry) => entry.name !== providerName);
  return {
    target: 'copilot',
    action: 'remove',
    changes: [
      {
        kind: 'json',
        path: filePath,
        after: { ...config.raw, providers: config.providers, models: config.models },
      },
    ],
    selector: `${providerName}/${modelId}`,
    warnings: [],
  };
}
