import { performance } from 'node:perf_hooks';
import { fetchModelsDev } from '../src/models-dev.ts';

const providerCount = 2_000;
const modelsPerProvider = 5;
const catalog = Object.fromEntries(Array.from({ length: providerCount }, (_, providerIndex) => {
  const id = `provider-${providerIndex}`;
  return [id, {
    id,
    name: `Provider ${providerIndex}`,
    api: 'https://example.com/v1',
    models: Object.fromEntries(Array.from({ length: modelsPerProvider }, (_, modelIndex) => {
      const modelId = `model-${modelIndex}`;
      return [modelId, { id: modelId, name: `Model ${modelIndex}`, tool_call: true, limit: { context: 128000, output: 8192 } }];
    })),
  }];
}));
const body = JSON.stringify(catalog);
const started = performance.now();
const result = await fetchModelsDev('https://benchmark.invalid/api.json', {
  cache: false,
  fetchImpl: async () => new Response(body, { status: 200, headers: { 'content-type': 'application/json' } }),
});
const elapsed = performance.now() - started;
const models = result.providers.reduce((total, provider) => total + Object.keys(provider.models).length, 0);
console.log(JSON.stringify({ providers: result.providers.length, models, bytes: Buffer.byteLength(body), elapsedMs: Math.round(elapsed) }, null, 2));
