import os from 'node:os';
import type { TargetStatus } from './detect.js';
import { t, tr } from './i18n.js';
import { inferProtocol, protocolsForTarget, resolveBaseUrl, validateProtocol } from './mapping.js';
import { modelEffortLevels, modelHasVision } from './models-dev.js';
import type { TargetOptions } from './registry.js';
import { targetMetadata } from './targets.js';
import type { ConfiguredModel, ModelsDevProvider, Protocol, TargetId } from './types.js';
import { defaultApiKeyEnvName, validateEnvName, validateHttpUrl } from './util.js';

export type Step = 'welcome' | 'source' | 'manage' | 'delete-confirm' | 'provider' | 'model' | 'config' | 'review' | 'done' | 'error';

export interface RegisteredDeleteTarget {
  kind: 'provider' | 'model';
  provider: string;
  model?: string;
}

export interface RegisteredManageEntry extends RegisteredDeleteTarget {
  id: string;
  label: string;
  hint: string;
}

export interface FormValues {
  provider: string;
  modelId: string;
  providerDisplayName: string;
  modelDisplayName: string;
  baseUrl: string;
  protocol: string;
  credentialMode: 'env' | 'inline' | 'none';
  keepExistingCredential: boolean;
  credentialValue: string;
  inlineKey: string;
  contextWindow: string;
  outputLimit: string;
  vision: string;
  tools: string;
  reasoning: string;
  reasoningEffort: string;
  setDefault: string;
}

export interface Field {
  key: keyof FormValues;
  label: string;
  placeholder: string;
  secret?: boolean;
  choice?: string[];
  choiceLabels?: string[];
  advanced?: boolean;
}

export function compactPath(filePath: string): string {
  const home = os.homedir();
  return filePath.startsWith(home) ? `~${filePath.slice(home.length)}` : filePath;
}

export function optionsForDetectedTarget(options: TargetOptions, entry?: TargetStatus): TargetOptions {
  if (!entry) return options;
  switch (entry.target) {
    case 'copilot':
      return options.copilotConfig ? options : { ...options, copilotConfig: entry.configPath };
    case 'qwen':
      return options.qwenSettings ? options : { ...options, qwenSettings: entry.configPath };
    case 'codex':
      return options.codexConfig ? options : { ...options, codexConfig: entry.configPath };
    case 'kimi':
      return options.kimiConfig ? options : { ...options, kimiConfig: entry.configPath };
    case 'pi':
      return options.piModels ? options : { ...options, piModels: entry.configPath };
    case 'step':
      return options.stepModels ? options : { ...options, stepModels: entry.configPath };
    case 'claude':
      return options.claudeSettings ? options : { ...options, claudeSettings: entry.configPath };
  }
}

export function previewRegisteredEntries(models: ConfiguredModel[]): RegisteredDeleteTarget[] {
  const grouped = new Map<string, ConfiguredModel[]>();
  for (const model of models) {
    const current = grouped.get(model.provider) ?? [];
    current.push(model);
    grouped.set(model.provider, current);
  }
  return Array.from(grouped.values())
    .slice(0, 3)
    .flatMap((group) => [
      { kind: 'provider' as const, provider: group[0]!.provider },
      ...group.slice(0, 2).map((model) => ({ kind: 'model' as const, provider: model.provider, model: model.model })),
    ]);
}

export function defaultForm(target: TargetId, provider?: ModelsDevProvider, modelId?: string, existing?: ConfiguredModel): FormValues {
  const protocol = provider ? inferProtocol(provider, target) : targetMetadata(target).defaultProtocol;
  let baseUrl = '';
  if (provider) {
    try {
      baseUrl = resolveBaseUrl(provider, target, protocol);
    } catch {
      baseUrl = '';
    }
  }
  const selectedModel = provider?.models[modelId ?? ''];
  const selectedEfforts = selectedModel ? modelEffortLevels(selectedModel) : [];
  return {
    provider: provider?.id ?? (target === 'claude' ? 'anthropic' : 'my-provider'),
    modelId: modelId ?? '',
    providerDisplayName: provider?.name ?? 'My Provider',
    modelDisplayName: selectedModel?.name ?? modelId ?? '',
    baseUrl,
    protocol,
    keepExistingCredential: Boolean(existing),
    credentialMode: existing
      ? existing.credential === 'env' || existing.credential === 'command'
        ? 'env'
        : existing.credential === 'none'
          ? 'none'
          : 'inline'
      : provider?.env?.[0]
        ? target === 'codex' || process.env[defaultApiKeyEnvName(provider.id)]
          ? 'env'
          : 'inline'
        : 'none',
    credentialValue: existing?.credentialEnv ?? (provider ? defaultApiKeyEnvName(provider.id) : ''),
    inlineKey: '',
    contextWindow: String(selectedModel?.limit?.context ?? ''),
    outputLimit: String(selectedModel?.limit?.output ?? ''),
    vision: String(selectedModel ? modelHasVision(selectedModel) : false),
    tools: String(selectedModel?.tool_call ?? true),
    reasoning: String(selectedModel ? (selectedModel.reasoning ?? selectedEfforts.length > 0) : target === 'copilot'),
    reasoningEffort: selectedModel ? (selectedEfforts[0] ?? '') : 'low',
    setDefault: String(target === 'codex'),
  };
}

export function formFromConfiguredModel(model: ConfiguredModel): FormValues {
  return {
    ...defaultForm(model.target, undefined, model.model, model),
    provider: model.provider,
    providerDisplayName: model.providerDisplayName ?? model.provider,
    modelDisplayName: model.displayName ?? model.model,
    baseUrl: model.baseUrl,
    protocol: model.protocol,
    contextWindow: model.contextWindow === undefined ? '' : String(model.contextWindow),
    outputLimit: model.outputLimit === undefined ? '' : String(model.outputLimit),
    vision: String(model.vision ?? false),
    tools: String(model.tools ?? true),
    reasoning: String(model.reasoning ?? Boolean(model.reasoningEfforts?.length)),
    reasoningEffort: model.reasoningEfforts?.[0] ?? 'low',
    setDefault: String(model.target === 'codex'),
  };
}

export function fieldsFor(target: TargetId, source: 'models.dev' | 'manual', reasoningEfforts: string[] = []): Field[] {
  const fields: Field[] = [
    {
      key: 'provider',
      label: t('provider-id'),
      placeholder: target === 'claude' ? 'anthropic' : 'openrouter',
      ...(target === 'claude' ? { choice: ['anthropic'] } : {}),
    },
  ];
  if (source === 'manual') {
    fields.push({ key: 'modelId', label: t('model-id'), placeholder: 'qwen3-coder' });
  }
  fields.push(
    { key: 'baseUrl', label: t('base-url'), placeholder: 'https://example.com/v1' },
    {
      key: 'credentialMode',
      label: t('api-key-source'),
      placeholder: 'env',
      choice: ['env', 'inline', 'none'],
      choiceLabels: [t('env-var'), t('paste-key'), t('no-auth')],
    },
    { key: 'credentialValue', label: t('api-key-environment-variable'), placeholder: 'MY_API_KEY', secret: true },
    { key: 'providerDisplayName', label: t('provider-display-name'), placeholder: 'OpenRouter', advanced: true },
    { key: 'protocol', label: t('protocol'), placeholder: 'openai', choice: protocolsForTarget(target), advanced: true },
  );
  if (source === 'manual') {
    fields.push(
      { key: 'modelDisplayName', label: t('model-display-name'), placeholder: 'Qwen3 Coder', advanced: true },
      { key: 'contextWindow', label: t('context-window'), placeholder: '128000', advanced: true },
      { key: 'outputLimit', label: t('output-limit'), placeholder: '8192', advanced: true },
      { key: 'vision', label: t('vision-support'), placeholder: 'true', choice: ['true', 'false'], advanced: true },
      { key: 'tools', label: t('tool-calling'), placeholder: 'true', choice: ['true', 'false'], advanced: true },
      { key: 'reasoning', label: t('reasoning-support'), placeholder: 'false', choice: ['true', 'false'], advanced: true },
    );
  }
  if (reasoningEfforts.length > 0) {
    fields.push({
      key: 'reasoningEffort',
      label: t('reasoning-effort'),
      placeholder: 'default',
      choice: reasoningEfforts,
      advanced: true,
    });
  }
  fields.push({
    key: 'setDefault',
    label: t('set-as-default-model'),
    placeholder: String(target === 'codex'),
    choice: target === 'codex' ? ['true'] : ['true', 'false'],
    advanced: true,
  });
  return fields;
}

export function visibleFieldsFor(
  target: TargetId,
  values: FormValues,
  advanced: boolean,
  source: 'models.dev' | 'manual',
  reasoningEfforts: string[] = [],
): Field[] {
  return fieldsFor(target, source, reasoningEfforts).filter((field) => {
    if (field.advanced) return advanced;
    if (field.key === 'reasoningEffort' && values.reasoning !== 'true') return false;
    return !(field.key === 'credentialValue' && values.credentialMode === 'none');
  });
}

export function credentialFocusIndex(target: TargetId, values: FormValues, source: 'models.dev' | 'manual'): number {
  const fields = visibleFieldsFor(target, values, false, source);
  const valueIndex = fields.findIndex((field) => field.key === 'credentialValue');
  if (valueIndex >= 0) return valueIndex;
  return Math.max(
    0,
    fields.findIndex((field) => field.key === 'credentialMode'),
  );
}

export interface FormError {
  field?: keyof FormValues;
  message: string;
}

export function validateFormDetailed(target: TargetId, values: FormValues, source: 'models.dev' | 'manual'): FormError | null {
  if (!values.provider.trim()) return { field: 'provider', message: t('provider-id-is-required') };
  if (source === 'manual' && !values.modelId.trim()) return { field: 'modelId', message: t('model-id-is-required') };
  if (!values.baseUrl.trim()) return { field: 'baseUrl', message: t('base-url-is-required') };
  try {
    validateHttpUrl(values.baseUrl);
  } catch (error) {
    return { field: 'baseUrl', message: error instanceof Error ? error.message : String(error) };
  }
  try {
    validateProtocol(target, values.protocol as Protocol);
  } catch (error) {
    return { field: 'protocol', message: error instanceof Error ? error.message : String(error) };
  }
  if (values.credentialMode === 'env' && !values.keepExistingCredential) {
    try {
      validateEnvName(values.credentialValue.trim());
    } catch (error) {
      return { field: 'credentialValue', message: error instanceof Error ? error.message : String(error) };
    }
  }
  if (values.credentialMode === 'inline' && !values.keepExistingCredential && !values.inlineKey.trim()) {
    return { field: 'inlineKey', message: t('api-key-is-required-in-inline-mode') };
  }
  for (const [key, label] of [
    ['contextWindow', t('context-window')],
    ['outputLimit', t('output-limit')],
  ] as const) {
    if (!values[key].trim()) continue;
    if (!Number.isInteger(Number(values[key])) || Number(values[key]) <= 0) {
      return { field: key, message: tr(`${label} must be a positive integer.`, `${label}必须是正整数。`) };
    }
  }
  return null;
}

export function validateForm(target: TargetId, values: FormValues, source: 'models.dev' | 'manual'): string | null {
  return validateFormDetailed(target, values, source)?.message ?? null;
}
