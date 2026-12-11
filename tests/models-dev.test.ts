import assert from 'node:assert/strict';
import { createServer } from 'node:http';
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
  t.after(() => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));

  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const catalog = await fetchModelsDev(`http://127.0.0.1:${address.port}/api.json`);
  assert.equal(catalog.providers.length, 1);
  const provider = findProvider(catalog, 'demo');
  const model = findModel(provider, 'vision');
  assert.equal(modelHasVision(model), true);
  assert.deepEqual(modelEffortLevels(model), ['low', 'high']);
  assert.throws(() => findModel(provider, 'missing'), /was not found/);
});

test('Codex protocol inference defaults to Responses and rejects Chat Completions', () => {
  const provider = { id: 'demo', name: 'Demo', api: 'https://example.test/v1', models: {} };
  assert.equal(inferProtocol(provider, 'codex'), 'openai-responses');
  assert.equal(inferProtocol(provider, 'codex', 'responses'), 'openai-responses');
  assert.equal(inferProtocol(provider, 'codex', 'completions'), 'openai');
  assert.throws(() => validateProtocol('codex', 'openai'), /Supported: openai-responses/);
});
