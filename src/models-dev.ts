import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { readResponseText } from './http.js';
import type { ModelsDevModel, ModelsDevProvider } from './types.js';
import { atomicWriteText, expandHome, isRecord } from './util.js';

const modelSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  tool_call: z.boolean().optional(),
  attachment: z.boolean().optional(),
  reasoning: z.boolean().optional(),
  limit: z
    .object({
      context: z.number().int().nonnegative().optional(),
      output: z.number().int().nonnegative().optional(),
    })
    .passthrough()
    .optional(),
  modalities: z
    .object({
      input: z.array(z.string()).optional(),
      output: z.array(z.string()).optional(),
    })
    .passthrough()
    .optional(),
  reasoning_options: z
    .array(
      z
        .object({
          type: z.string().optional(),
          values: z.array(z.string()).optional(),
        })
        .passthrough(),
    )
    .optional(),
});

const providerSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  env: z.array(z.string()).optional(),
  npm: z.string().optional(),
  api: z.string().optional(),
  doc: z.string().optional(),
  models: z.record(z.string(), modelSchema),
});

const catalogSchema = z.record(z.string(), providerSchema);

export const COPILOT_REASONING_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;

const DEFAULT_MODELS_DEV_URL = 'https://models.dev/api.json';
const REQUEST_TIMEOUT_MS = 15_000;
const DEFAULT_CACHE_TTL_MS = 10 * 60 * 1000;
const DEFAULT_MAX_RESPONSE_BYTES = 10 * 1024 * 1024;
const MAX_PROVIDERS = 2_000;
const MAX_MODELS_PER_PROVIDER = 5_000;

export interface ModelsDevCatalog {
  url: string;
  providers: ModelsDevProvider[];
  stale?: boolean;
}

export interface FetchModelsDevOptions {
  fetchImpl?: typeof fetch;
  refresh?: boolean;
  cache?: boolean;
  cacheTtlMs?: number;
}

const cachedProvidersSchema = z.array(providerSchema);

function cacheDirectory(): string {
  return process.env.OH_MY_CLI_CACHE_DIR ? expandHome(process.env.OH_MY_CLI_CACHE_DIR) : path.join(os.homedir(), '.cache', 'oh-my-cli');
}

function cacheFileFor(url: string): string {
  const hash = createHash('sha256').update(url).digest('hex').slice(0, 16);
  return path.join(cacheDirectory(), `models-dev-${hash}.json`);
}

function cacheTtlMs(options: FetchModelsDevOptions): number {
  if (options.cacheTtlMs !== undefined) return options.cacheTtlMs;
  const fromEnv = Number(process.env.OH_MY_CLI_CACHE_TTL_MS);
  return Number.isFinite(fromEnv) && fromEnv >= 0 ? fromEnv : DEFAULT_CACHE_TTL_MS;
}

function maxResponseBytes(): number {
  const configured = Number(process.env.OH_MY_CLI_MODELS_DEV_MAX_BYTES);
  return Number.isSafeInteger(configured) && configured > 0 ? configured : DEFAULT_MAX_RESPONSE_BYTES;
}

function validateCatalogSize(payload: unknown): void {
  if (!isRecord(payload)) return;
  const providers = Object.values(payload);
  if (providers.length > MAX_PROVIDERS) {
    throw new Error(`models.dev catalog exceeds ${MAX_PROVIDERS} providers.`);
  }
  for (const provider of providers) {
    if (!isRecord(provider) || !isRecord(provider.models)) continue;
    if (Object.keys(provider.models).length > MAX_MODELS_PER_PROVIDER) {
      throw new Error(`A models.dev provider exceeds ${MAX_MODELS_PER_PROVIDER} models.`);
    }
  }
}

function readCache(filePath: string, url: string, ttlMs: number): ModelsDevCatalog | undefined {
  try {
    if (fs.statSync(filePath).size > maxResponseBytes()) return undefined;
    const payload = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
      savedAt?: unknown;
      url?: unknown;
      providers?: unknown;
    };
    if (payload.url !== url || typeof payload.savedAt !== 'number') return undefined;
    const stale = ttlMs === Number.POSITIVE_INFINITY || Date.now() - payload.savedAt > ttlMs;
    if (stale && ttlMs !== Number.POSITIVE_INFINITY) return undefined;
    const providers = cachedProvidersSchema.parse(payload.providers) as ModelsDevProvider[];
    return { url, providers, ...(stale ? { stale: true } : {}) };
  } catch {
    return undefined;
  }
}

function writeCache(filePath: string, catalog: ModelsDevCatalog): void {
  try {
    atomicWriteText(filePath, `${JSON.stringify({ savedAt: Date.now(), url: catalog.url, providers: catalog.providers })}\n`);
  } catch {
    // A cache write failure must not break the command.
  }
}

export async function fetchModelsDev(url = DEFAULT_MODELS_DEV_URL, options: FetchModelsDevOptions = {}): Promise<ModelsDevCatalog> {
  const useCache = options.cache !== false && process.env.OH_MY_CLI_NO_CACHE !== '1';
  const filePath = cacheFileFor(url);
  const ttlMs = cacheTtlMs(options);
  if (useCache && !options.refresh) {
    const cached = readCache(filePath, url, ttlMs);
    if (cached) return cached;
  }

  try {
    const response = await (options.fetchImpl ?? fetch)(url, {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: { accept: 'application/json' },
    });
    if (!response.ok) {
      throw new Error(`models.dev returned HTTP ${response.status} ${response.statusText}`.trim());
    }
    const payload: unknown = JSON.parse(await readResponseText(response, maxResponseBytes()));
    validateCatalogSize(payload);
    const parsed = catalogSchema.parse(payload);
    const providers = Object.values(parsed)
      .map((provider) => ({ ...provider, id: provider.id }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const catalog = { url, providers };
    if (useCache) writeCache(filePath, catalog);
    return catalog;
  } catch (error) {
    const stale = useCache && !options.refresh ? readCache(filePath, url, Number.POSITIVE_INFINITY) : undefined;
    if (stale) return stale;
    throw error;
  }
}

export function findProvider(catalog: ModelsDevCatalog, providerId: string): ModelsDevProvider {
  const provider = catalog.providers.find((entry) => entry.id === providerId);
  if (!provider) {
    throw new Error(`Provider "${providerId}" was not found in models.dev. Run "omc providers" to list providers.`);
  }
  return provider;
}

export function findModel(provider: ModelsDevProvider, modelId: string): ModelsDevModel {
  const model = provider.models[modelId];
  if (!model) {
    throw new Error(`Model "${modelId}" was not found for provider "${provider.id}". Run "omc models ${provider.id}" to list models.`);
  }
  return model;
}

export function modelHasVision(model: ModelsDevModel): boolean {
  return Boolean(
    model.attachment ||
      model.modalities?.input?.includes('image') ||
      model.modalities?.input?.includes('audio') ||
      model.modalities?.input?.includes('video'),
  );
}

export function modelEffortLevels(model: ModelsDevModel): string[] {
  return (
    model.reasoning_options
      ?.filter((option) => option.type === 'effort')
      .flatMap((option) => option.values ?? [])
      .filter((value) => (COPILOT_REASONING_EFFORTS as readonly string[]).includes(value)) ?? []
  );
}
