import { fail } from './errors.js';
import { claudeSettingsPath } from './paths.js';
import type { AddModelInput, ChangePlan, ConfiguredModel, FileChange } from './types.js';
import { envNameFromCommand, isRecord, readJsonFile, validateHttpUrl } from './util.js';

function envCommand(envName: string): string {
  if (process.platform === 'win32') {
    return `powershell.exe -NoProfile -NonInteractive -Command "[Console]::Out.Write([Environment]::GetEnvironmentVariable('${envName}'))"`;
  }
  return `printenv ${envName}`;
}

export function listClaudeModels(filePath = claudeSettingsPath()): ConfiguredModel[] {
  const raw = readJsonFile(filePath, { createMissing: true });
  const env = isRecord(raw.env) ? raw.env : {};
  const model = typeof raw.model === 'string' ? raw.model : typeof env.ANTHROPIC_MODEL === 'string' ? env.ANTHROPIC_MODEL : undefined;
  const baseUrl = typeof env.ANTHROPIC_BASE_URL === 'string' ? env.ANTHROPIC_BASE_URL : '';
  if (!model) return [];
  const apiKey = typeof env.ANTHROPIC_API_KEY === 'string' ? env.ANTHROPIC_API_KEY : undefined;
  const helper = typeof raw.apiKeyHelper === 'string' ? raw.apiKeyHelper : undefined;
  return [
    {
      target: 'claude',
      provider: 'anthropic',
      model,
      selector: `anthropic/${model}`,
      baseUrl,
      protocol: 'anthropic',
      credential: helper ? 'command' : apiKey ? 'inline' : baseUrl ? 'none' : 'env',
      ...(helper ? { credentialEnv: envNameFromCommand(helper) } : apiKey ? {} : baseUrl ? {} : { credentialEnv: 'ANTHROPIC_API_KEY' }),
    },
  ];
}

export function addClaudeModel(input: AddModelInput, filePath = claudeSettingsPath()): ChangePlan {
  if (input.protocol !== 'anthropic') {
    fail('unsupported_protocol', 'Claude Code custom gateways use the Anthropic Messages protocol.');
  }
  const raw = readJsonFile(filePath, { createMissing: true });
  const env = isRecord(raw.env) ? { ...raw.env } : {};
  env.ANTHROPIC_BASE_URL = validateHttpUrl(input.baseUrl);
  env.ANTHROPIC_CUSTOM_MODEL_OPTION = input.model;
  if (input.displayName) {
    env.ANTHROPIC_CUSTOM_MODEL_OPTION_NAME = input.displayName;
  }
  const hasExistingCredential = Boolean(env.ANTHROPIC_API_KEY || raw.apiKeyHelper);
  const shouldApplyCredential = input.credential.explicit || (!hasExistingCredential && input.credential.kind !== 'none');
  if (!shouldApplyCredential) {
    return finish(input, filePath, { ...raw, env });
  }
  if (input.credential.kind === 'env' && input.credential.envName) {
    env.ANTHROPIC_API_KEY = '';
    const next: Record<string, unknown> = { ...raw, env };
    delete next.ANTHROPIC_API_KEY;
    delete next.apiKeyHelper;
    next.apiKeyHelper = envCommand(input.credential.envName);
    return finish(input, filePath, next);
  }
  if (input.credential.kind === 'inline') {
    env.ANTHROPIC_API_KEY = input.credential.value ?? '';
    const next: Record<string, unknown> = { ...raw, env };
    delete next.ANTHROPIC_API_KEY;
    delete next.apiKeyHelper;
    return finish(input, filePath, next);
  }
  delete env.ANTHROPIC_API_KEY;
  const next: Record<string, unknown> = { ...raw, env };
  delete next.apiKeyHelper;
  delete next.ANTHROPIC_API_KEY;
  return finish(input, filePath, next);
}

function finish(input: AddModelInput, filePath: string, raw: Record<string, unknown>): ChangePlan {
  if (input.setDefault) raw.model = input.model;
  if (input.reasoningEffort) raw.effortLevel = input.reasoningEffort;
  const changes: FileChange[] = [{ kind: 'json', path: filePath, after: raw }];
  return { target: 'claude', action: 'add', changes, selector: `anthropic/${input.model}`, warnings: [] };
}

export function removeClaudeModel(provider: string, model: string, removeProvider: boolean, filePath = claudeSettingsPath()): ChangePlan {
  const raw = readJsonFile(filePath, { createMissing: true });
  const env = isRecord(raw.env) ? { ...raw.env } : {};
  const current = typeof raw.model === 'string' ? raw.model : typeof env.ANTHROPIC_MODEL === 'string' ? env.ANTHROPIC_MODEL : undefined;
  if (provider !== 'anthropic' || current !== model) {
    fail('model_not_found', `Claude Code active model is ${current ?? 'unset'}.`);
  }
  delete env.ANTHROPIC_CUSTOM_MODEL_OPTION;
  delete env.ANTHROPIC_CUSTOM_MODEL_OPTION_NAME;
  delete env.ANTHROPIC_MODEL;
  delete raw.model;
  delete raw.apiKeyHelper;
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_BASE_URL;
  delete raw.effortLevel;
  return {
    target: 'claude',
    action: 'remove',
    changes: [{ kind: 'json', path: filePath, after: { ...raw, env } }],
    selector: `anthropic/${model}`,
    warnings: [],
  };
}
