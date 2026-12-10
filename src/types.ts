export type TargetId = 'copilot' | 'qwen' | 'codex' | 'kimi' | 'pi' | 'step' | 'claude';

export type Protocol = 'openai' | 'openai-responses' | 'anthropic' | 'gemini' | 'google' | 'azure';

export interface ModelsDevModel {
  id: string;
  name: string;
  description?: string;
  tool_call?: boolean;
  attachment?: boolean;
  reasoning?: boolean;
  limit?: {
    context?: number;
    output?: number;
  };
  modalities?: {
    input?: string[];
    output?: string[];
  };
  reasoning_options?: Array<{
    type?: string;
    values?: string[];
  }>;
}

export interface ModelsDevProvider {
  id: string;
  name: string;
  env?: string[];
  npm?: string;
  api?: string;
  doc?: string;
  models: Record<string, ModelsDevModel>;
}

export type CredentialKind = 'inline' | 'env' | 'none';

export interface CredentialInput {
  kind: CredentialKind;
  explicit: boolean;
  envName?: string;
  value?: string;
}

export interface AddModelInput {
  target: TargetId;
  provider: string;
  providerName?: string;
  providerDisplayName?: string;
  model: string;
  alias?: string;
  displayName?: string;
  baseUrl: string;
  protocol: Protocol;
  wireApi?: 'completions' | 'responses';
  credential: CredentialInput;
  contextWindow?: number;
  outputLimit?: number;
  vision?: boolean;
  tools?: boolean;
  reasoning?: boolean;
  reasoningEffort?: string;
  reasoningEfforts?: string[];
  setDefault?: boolean;
}

export interface JsonFileChange {
  kind: 'json';
  path: string;
  after: Record<string, unknown>;
}

export interface JsoncSetChange {
  kind: 'jsonc-set';
  path: string;
  setPath: Array<string | number>;
  value: unknown;
}

export interface JsoncSetManyChange {
  kind: 'jsonc-set-many';
  path: string;
  sets: Array<{ setPath: Array<string | number>; value: unknown }>;
}

export interface TextFileChange {
  kind: 'text';
  path: string;
  after: string;
}

export type FileChange = JsonFileChange | JsoncSetChange | JsoncSetManyChange | TextFileChange;

export interface ChangePlan {
  target: TargetId;
  action: 'add' | 'remove' | 'set-default';
  changes: FileChange[];
  selector?: string;
  warnings: string[];
}

export interface ConfiguredModel {
  target: TargetId;
  provider: string;
  providerDisplayName?: string;
  model: string;
  selector: string;
  baseUrl: string;
  protocol: Protocol;
  wireModel?: string;
  displayName?: string;
  contextWindow?: number;
  outputLimit?: number;
  vision?: boolean;
  tools?: boolean;
  credential: 'inline' | 'env' | 'command' | 'bearer' | 'none';
  credentialEnv?: string;
  reasoning?: boolean;
  reasoningEfforts?: string[];
}
