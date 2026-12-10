import { z } from 'zod';
import type { ModelsDevModel, ModelsDevProvider } from './types.js';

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

const DEFAULT_MODELS_DEV_URL = 'https://models.dev/api.json';
const REQUEST_TIMEOUT_MS = 15_000;

export interface ModelsDevCatalog {
  url: string;
  providers: ModelsDevProvider[];
}

export async function fetchModelsDev(url = DEFAULT_MODELS_DEV_URL): Promise<ModelsDevCatalog> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: { accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error(`models.dev returned HTTP ${response.status} ${response.statusText}`.trim());
  }

  const parsed = catalogSchema.parse(await response.json());
  const providers = Object.values(parsed)
    .map((provider) => ({ ...provider, id: provider.id }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return { url, providers };
}

export function findProvider(catalog: ModelsDevCatalog, providerId: string): ModelsDevProvider {
  const provider = catalog.providers.find((entry) => entry.id === providerId);
  if (!provider) {
    throw new Error(
      `Provider "${providerId}" was not found in models.dev. Run "omc providers" to list providers.`,
    );
  }
  return provider;
}

export function findModel(provider: ModelsDevProvider, modelId: string): ModelsDevModel {
  const model = provider.models[modelId];
  if (!model) {
    throw new Error(
      `Model "${modelId}" was not found for provider "${provider.id}". Run "omc models ${provider.id}" to list models.`,
    );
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
      .filter((value) => ['low', 'medium', 'high', 'xhigh', 'max'].includes(value)) ?? []
  );
}
