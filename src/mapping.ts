import { fail } from './errors.js';
import { targetMetadata } from './targets.js';
import type { ModelsDevProvider, Protocol, TargetId } from './types.js';

const OPENAI_COMPATIBLE_DEFAULTS: Record<string, string> = {
  anthropic: 'https://api.anthropic.com',
  cerebras: 'https://api.cerebras.ai/v1',
  deepinfra: 'https://api.deepinfra.com/v1',
  fireworks: 'https://api.fireworks.ai/inference/v1',
  groq: 'https://api.groq.com/openai/v1',
  mistral: 'https://api.mistral.ai/v1',
  openai: 'https://api.openai.com/v1',
  perplexity: 'https://api.perplexity.ai',
  togetherai: 'https://api.together.xyz/v1',
  xai: 'https://api.x.ai/v1',
};

export function protocolsForTarget(target: TargetId): Protocol[] {
  return [...targetMetadata(target).protocols];
}

export function validateProtocol(target: TargetId, protocol: Protocol): void {
  if (!protocolsForTarget(target).includes(protocol)) {
    fail(
      'unsupported_protocol',
      `Protocol "${protocol}" is not supported by ${target}. Supported: ${protocolsForTarget(target).join(', ')}.`,
    );
  }
}

export function inferProtocol(provider: ModelsDevProvider, target: TargetId, wireApi?: 'completions' | 'responses'): Protocol {
  if (target === 'claude') return 'anthropic';
  if (target === 'codex') return wireApi === 'completions' ? 'openai' : 'openai-responses';
  const npm = provider.npm ?? '';
  if (provider.id === 'anthropic' || npm === '@ai-sdk/anthropic') return 'anthropic';
  if (provider.id === 'google' || npm.startsWith('@ai-sdk/google')) return target === 'copilot' ? 'google' : 'gemini';
  if (provider.id === 'azure' || npm === '@ai-sdk/azure') return 'azure';
  if (wireApi === 'responses' && protocolsForTarget(target).includes('openai-responses')) return 'openai-responses';
  return 'openai';
}

export function resolveBaseUrl(
  provider: ModelsDevProvider,
  target: TargetId,
  protocol: Protocol,
  override?: string,
): string {
  if (override) return override;
  if (provider.api) return provider.api;
  if (protocol === 'anthropic') return 'https://api.anthropic.com';
  if (protocol === 'google' || protocol === 'gemini') return 'https://generativelanguage.googleapis.com/v1beta';
  if (protocol === 'azure') {
    fail('missing_base_url', `Provider "${provider.id}" requires an explicit --base-url for Azure.`);
  }
  const defaultUrl = OPENAI_COMPATIBLE_DEFAULTS[provider.id];
  if (defaultUrl) return defaultUrl;
  fail(
    'missing_base_url',
    `models.dev does not provide an API URL for provider "${provider.id}". Pass --base-url explicitly.`,
  );
}
