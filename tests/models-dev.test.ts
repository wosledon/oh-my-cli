import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { inferProtocol, validateProtocol } from '../src/mapping.js';
import { fetchModelsDev, findModel, findProvider, modelEffortLevels, modelHasVision } from '../src/models-dev.js';

test('fetchModelsDev validates and normalizes the catalog', async (t) => {
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(
      JSON.stringify({
        demo: {
          id: 'demo',
          name: 'Demo Provider',
          env: ['DEMO_API_KEY'],
          npm: '@ai-sdk/openai-compatible',
          api: 'https://example.test/v1',
          models: {
            vision: {
              id: 'vision',
              name: 'Vision Model',
              tool_call: true,
              attachment: true,
              reasoning: true,
              limit: { context: 128000, output: 8192 },
              reasoning_options: [{ type: 'effort', values: ['low', 'high', 'invalid'] }],
            },
            embed: {
              id: 'embed',
              name: 'Embedding Model',
              tool_call: false,
            },
          },
        },
      }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))));

  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const catalog = await fetchModelsDev(`http://127.0.0.1:${address.port}/api.json`, { cache: false });
  assert.equal(catalog.providers.length, 1);
  const provider = findProvider(catalog, 'demo');
  const model = findModel(provider, 'vision');
  assert.equal(modelHasVision(model), true);
  assert.deepEqual(modelEffortLevels(model), ['low', 'high']);
  assert.throws(() => findModel(provider, 'missing'), /was not found/);
});

test('fetchModelsDev caches responses and refresh bypasses the cache', async (t) => {
  const cacheDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'oh-my-cli-cache-'));
  const previousCacheDir = process.env.OH_MY_CLI_CACHE_DIR;
  process.env.OH_MY_CLI_CACHE_DIR = cacheDirectory;
  t.after(() => {
    if (previousCacheDir === undefined) delete process.env.OH_MY_CLI_CACHE_DIR;
    else process.env.OH_MY_CLI_CACHE_DIR = previousCacheDir;
    fs.rmSync(cacheDirectory, { recursive: true, force: true });
  });
  let requests = 0;
  const server = createServer((_request, response) => {
    requests += 1;
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(
      JSON.stringify({
        demo: {
          id: 'demo',
          name: 'Demo Provider',
          api: 'https://example.test/v1',
          models: { 'demo-model': { id: 'demo-model', name: 'Demo Model', tool_call: true } },
        },
      }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const url = `http://127.0.0.1:${address.port}/api.json`;

  const first = await fetchModelsDev(url, { cacheTtlMs: 60_000 });
  const second = await fetchModelsDev(url, { cacheTtlMs: 60_000 });
  assert.equal(requests, 1);
  assert.deepEqual(second.providers, first.providers);
  const refreshed = await fetchModelsDev(url, { refresh: true });
  assert.equal(requests, 2);
  assert.equal(refreshed.providers.length, 1);
  const stale = await fetchModelsDev(url, {
    cacheTtlMs: -1,
    fetchImpl: async () => {
      throw new Error('offline');
    },
  });
  assert.equal(stale.stale, true);
  assert.equal(stale.providers.length, 1);
});

test('fetchModelsDev rejects oversized responses before parsing', async (t) => {
  const previous = process.env.OH_MY_CLI_MODELS_DEV_MAX_BYTES;
  process.env.OH_MY_CLI_MODELS_DEV_MAX_BYTES = '8';
  t.after(() => {
    if (previous === undefined) delete process.env.OH_MY_CLI_MODELS_DEV_MAX_BYTES;
    else process.env.OH_MY_CLI_MODELS_DEV_MAX_BYTES = previous;
  });
  await assert.rejects(
    fetchModelsDev('https://models.dev/api.json', {
      cache: false,
      fetchImpl: async () => new Response(JSON.stringify({ demo: { models: {} } }), { status: 200 }),
    }),
    /exceeds the 8-byte limit/,
  );
});

test('Codex protocol inference defaults to Responses and rejects Chat Completions', () => {
  const provider = { id: 'demo', name: 'Demo', api: 'https://example.test/v1', models: {} };
  assert.equal(inferProtocol(provider, 'codex'), 'openai-responses');
  assert.equal(inferProtocol(provider, 'codex', 'responses'), 'openai-responses');
  assert.equal(inferProtocol(provider, 'codex', 'completions'), 'openai');
  assert.throws(() => validateProtocol('codex', 'openai'), /Supported: openai-responses/);
});
