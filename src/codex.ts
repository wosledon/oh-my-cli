import { fail } from './errors.js';
import { codexConfigPath } from './paths.js';
import type { AddModelInput, ChangePlan, ConfiguredModel, FileChange } from './types.js';
import {
  quoteTomlKey,
  readTomlFile,
  removeTableToml,
  removeTableTomlKey,
  removeTopLevelToml,
  setTableToml,
  setTopLevelToml,
} from './toml.js';
import { isRecord, slugify, validateHttpUrl } from './util.js';

function providerId(input: AddModelInput): string {
  return slugify(input.provider);
}

function tableFor(id: string): string {
  return `model_providers.${quoteTomlKey(id)}`;
}

export function listCodexModels(filePath = codexConfigPath()): ConfiguredModel[] {
  const { data } = readTomlFile(filePath);
  const provider = typeof data.model_provider === 'string' ? data.model_provider : undefined;
  const model = typeof data.model === 'string' ? data.model : undefined;
  if (!provider || !model) return [];
  const providers = isRecord(data.model_providers) ? data.model_providers : {};
  const entry = isRecord(providers[provider]) ? providers[provider] : undefined;
  const baseUrl = entry && typeof entry.base_url === 'string' ? entry.base_url : '';
  const protocol =
    entry && typeof entry.wire_api === 'string' ? (entry.wire_api === 'responses' ? 'openai-responses' : 'openai') : 'openai-responses';
  return [
    {
      target: 'codex',
      provider,
      model,
      selector: `${provider}/${model}`,
      baseUrl,
      protocol,
      credential: entry && typeof entry.env_key === 'string' ? 'env' : 'none',
      credentialEnv: entry && typeof entry.env_key === 'string' ? entry.env_key : undefined,
    },
  ];
}

export function addCodexModel(input: AddModelInput, filePath = codexConfigPath()): ChangePlan {
  if (input.protocol !== 'openai-responses') {
    fail(
      'unsupported_protocol',
      'Current Codex versions support the Responses API only. Use --protocol openai-responses or --wire-api responses.',
    );
  }
  if (input.credential.kind === 'inline') {
    fail('unsupported_credential', 'Codex reads API keys from environment variables. Use an environment variable name.');
  }
  const { raw, data } = readTomlFile(filePath, true);
  const id = providerId(input);
  const table = tableFor(id);
  let next = setTableToml(raw, table, 'name', input.providerDisplayName ?? input.provider);
  next = setTableToml(next, table, 'base_url', validateHttpUrl(input.baseUrl));
  next = setTableToml(next, table, 'wire_api', 'responses');
  const providers = isRecord(data.model_providers) ? data.model_providers : {};
  const existingProvider = isRecord(providers[id]) ? (providers[id] as Record<string, unknown>) : {};
  const hasExistingCredential = Boolean(existingProvider.env_key);
  const shouldApplyCredential = input.credential.explicit || (!hasExistingCredential && input.credential.kind !== 'none');
  if (shouldApplyCredential) {
    if (input.credential.kind === 'env' && input.credential.envName) {
      next = setTableToml(next, table, 'env_key', input.credential.envName);
    } else {
      next = removeTableTomlKey(next, table, 'env_key');
    }
  }
  next = setTopLevelToml(next, 'model_provider', id);
  next = setTopLevelToml(next, 'model', input.model);
  if (input.reasoningEffort) next = setTopLevelToml(next, 'model_reasoning_effort', input.reasoningEffort);

  const changes: FileChange[] = [{ kind: 'text', path: filePath, after: next }];
  return { target: 'codex', action: 'add', changes, selector: `${id}/${input.model}`, warnings: [] };
}

export function removeCodexModel(provider: string, model: string, removeProvider: boolean, filePath = codexConfigPath()): ChangePlan {
  const { raw, data } = readTomlFile(filePath);
  const id = slugify(provider);
  const currentProvider = typeof data.model_provider === 'string' ? data.model_provider : undefined;
  const currentModel = typeof data.model === 'string' ? data.model : undefined;
  if (currentProvider !== id || currentModel !== model) {
    fail('model_not_found', `Codex active model is ${currentProvider ?? 'unset'}/${currentModel ?? 'unset'}.`);
  }
  let next = removeTopLevelModel(raw);
  if (removeProvider) next = removeTableToml(next, `model_providers.${quoteTomlKey(id)}`);
  return {
    target: 'codex',
    action: 'remove',
    changes: [{ kind: 'text', path: filePath, after: next }],
    selector: `${id}/${model}`,
    warnings: [],
  };
}

function removeTopLevelModel(raw: string): string {
  let next = removeTopLevelToml(raw, 'model_provider');
  next = removeTopLevelToml(next, 'model');
  return removeTopLevelToml(next, 'model_reasoning_effort');
}
