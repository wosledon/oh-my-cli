import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, test } from 'node:test';
import { addCopilotModel, listCopilotModels, removeCopilotModel } from '../src/copilot.js';
import { applyChangePlan } from '../src/change.js';
import { OhMyCliError } from '../src/errors.js';
import { addQwenModel, listQwenModels, removeQwenModel } from '../src/qwen.js';
import type { AddModelInput } from '../src/types.js';
import { defaultApiKeyEnvName, readJsonFile, redactValue } from '../src/util.js';

const tempDirs: string[] = [];

function tempDir(): string {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oh-my-cli-test-'));
  tempDirs.push(directory);
  return directory;
}

afterEach(() => {
  delete process.env.OH_MY_CLI_COPILOT_SETTINGS;
  for (const directory of tempDirs.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

function baseInput(target: AddModelInput['target'], overrides: Partial<AddModelInput> = {}): AddModelInput {
  return {
    target,
    provider: 'openrouter',
    model: 'anthropic/claude-sonnet-4',
    baseUrl: 'https://openrouter.ai/api/v1',
    protocol: 'openai',
    credential: { kind: 'none', explicit: true },
    contextWindow: 200_000,
    outputLimit: 64_000,
    vision: true,
    tools: true,
    ...overrides,
  };
}

test('default API key env names use a unified OMC prefix', () => {
  assert.equal(defaultApiKeyEnvName('openrouter'), 'OMC_OPENROUTER_API_KEY');
  assert.equal(defaultApiKeyEnvName('302.AI'), 'OMC_302_AI_API_KEY');
});

test('Copilot add stores an env command instead of the API key', () => {
  const file = path.join(tempDir(), 'providers.json');
  const plan = addCopilotModel(
    baseInput('copilot', {
      credential: { kind: 'env', explicit: true, envName: 'OPENROUTER_API_KEY' },
    }),
    file,
  );

  const provider = (plan.changes[0] as { after: Record<string, unknown> }).after.providers as Array<Record<string, unknown>>;
  assert.equal(String(provider[0]?.apiKeyCommand).includes('OPENROUTER_API_KEY'), true);
  assert.equal(provider[0]?.apiKey, undefined);

  applyChangePlan(plan, false);
  const saved = readJsonFile(file);
  assert.equal(saved.model, undefined);
  const models = listCopilotModels(file);
  assert.equal(models[0]?.selector, 'openrouter/anthropic/claude-sonnet-4');
  assert.equal(models[0]?.credential, 'command');
  assert.equal(models[0]?.contextWindow, 200_000);
});

test('Copilot dry-run does not create files', () => {
  const file = path.join(tempDir(), 'providers.json');
  const plan = addCopilotModel(baseInput('copilot'), file);
  applyChangePlan(plan, true);
  assert.equal(fs.existsSync(file), false);
});

test('Copilot alias keeps the provider wire model separate', () => {
  const file = path.join(tempDir(), 'providers.json');
  const plan = addCopilotModel(baseInput('copilot', { alias: 'my-claude' }), file);
  applyChangePlan(plan, false);
  const models = listCopilotModels(file);
  assert.equal(models[0]?.model, 'my-claude');
  assert.equal(models[0]?.selector, 'openrouter/my-claude');
  const saved = readJsonFile(file);
  const savedModels = saved.models as Array<Record<string, unknown>>;
  assert.equal(savedModels[0]?.wireModel, 'anthropic/claude-sonnet-4');
});

test('Copilot refuses to remove a provider that still has models', () => {
  const file = path.join(tempDir(), 'providers.json');
  applyChangePlan(addCopilotModel(baseInput('copilot'), file), false);
  applyChangePlan(addCopilotModel(baseInput('copilot', { model: 'openai/gpt-4.1' }), file), false);
  assert.throws(
    () => removeCopilotModel('openrouter', 'anthropic/claude-sonnet-4', true, file),
    (error) => error instanceof OhMyCliError && error.code === 'provider_in_use',
  );
});

test('Copilot removing one model preserves models from other providers', () => {
  const file = path.join(tempDir(), 'providers.json');
  applyChangePlan(addCopilotModel(baseInput('copilot'), file), false);
  applyChangePlan(
    addCopilotModel(
      baseInput('copilot', {
        provider: 'openai',
        model: 'gpt-4.1',
        baseUrl: 'https://api.openai.com/v1',
      }),
      file,
    ),
    false,
  );
  applyChangePlan(removeCopilotModel('openrouter', 'anthropic/claude-sonnet-4', false, file), false);

  const models = listCopilotModels(file);
  assert.deepEqual(
    models.map((model) => model.selector),
    ['openai/gpt-4.1'],
  );
  const saved = readJsonFile(file);
  assert.equal((saved.providers as Array<{ name: string }>).length, 2);
});

test('Copilot set-default preserves JSONC comments', () => {
  const directory = tempDir();
  const providersFile = path.join(directory, 'providers.json');
  const settingsFile = path.join(directory, 'settings.json');
  fs.writeFileSync(settingsFile, '{\n  // keep this comment\n  "theme": "dark"\n}\n', 'utf8');
  process.env.OH_MY_CLI_COPILOT_SETTINGS = settingsFile;

  const plan = addCopilotModel(baseInput('copilot', { setDefault: true }), providersFile);
  applyChangePlan(plan, false);

  const text = fs.readFileSync(settingsFile, 'utf8');
  assert.equal(text.includes('// keep this comment'), true);
  assert.equal(readJsonFile(settingsFile, { jsonc: true }).model, 'openrouter/anthropic/claude-sonnet-4');
});

test('Copilot add writes reasoning effort capabilities and default effort', () => {
  const directory = tempDir();
  const providersFile = path.join(directory, 'providers.json');
  const settingsFile = path.join(directory, 'settings.json');
  fs.writeFileSync(settingsFile, '{}\n', 'utf8');
  process.env.OH_MY_CLI_COPILOT_SETTINGS = settingsFile;

  const plan = addCopilotModel(
    baseInput('copilot', {
      reasoning: true,
      reasoningEfforts: ['low', 'high'],
      reasoningEffort: 'high',
      setDefault: true,
    }),
    providersFile,
  );
  applyChangePlan(plan, false);

  const saved = readJsonFile(providersFile);
  const model = (saved.models as Array<Record<string, unknown>>)[0]!;
  const capabilities = model.capabilities as Record<string, Record<string, unknown>>;
  assert.deepEqual(capabilities.supports?.reasoning_effort, ['low', 'high']);
  const settings = readJsonFile(settingsFile, { jsonc: true });
  assert.equal(settings.effortLevel, 'high');
  assert.equal(settings.model, 'openrouter/anthropic/claude-sonnet-4');
});

test('Qwen add writes the legacy provider schema and env reference', () => {
  process.env.OH_MY_CLI_TEST_KEY = 'not-a-real-key';
  const file = path.join(tempDir(), 'settings.json');
  fs.writeFileSync(file, JSON.stringify({ $version: 1, theme: 'dark' }), 'utf8');
  const plan = addQwenModel(
    baseInput('qwen', {
      credential: { kind: 'env', explicit: true, envName: 'OH_MY_CLI_TEST_KEY' },
      reasoning: true,
      reasoningEfforts: ['low', 'high'],
      setDefault: true,
    }),
    file,
  );
  applyChangePlan(plan, false);

  const saved = readJsonFile(file);
  assert.equal(saved.$version, 1);
  assert.equal(saved.theme, 'dark');
  assert.equal((saved.model as Record<string, unknown>).name, 'openrouter/anthropic/claude-sonnet-4');
  assert.equal(((saved.security as Record<string, Record<string, unknown>>).auth as Record<string, unknown>).selectedType, 'openrouter');
  const providers = saved.providers as Record<string, Record<string, unknown>>;
  assert.equal(providers.openrouter?.authType, undefined);
  assert.equal(providers.openrouter?.apiKey, '$OH_MY_CLI_TEST_KEY');
  assert.deepEqual(providers.openrouter?.models, [
    {
      model: 'anthropic/claude-sonnet-4',
      contextWindow: 200_000,
      maxOutputTokens: 64_000,
      capabilities: {
        tools: true,
        vision: true,
        thinking: { modes: ['enabled'], supportsEffort: true, supportedEffortLevels: ['low', 'high'] },
      },
    },
  ]);

  const models = listQwenModels(file);
  assert.equal(models[0]?.credential, 'env');
  assert.equal(models[0]?.credentialEnv, 'OH_MY_CLI_TEST_KEY');
  assert.equal(models[0]?.vision, true);
  assert.equal(models[0]?.tools, true);
});

test('Qwen remove deletes an empty provider only when requested', () => {
  const file = path.join(tempDir(), 'settings.json');
  applyChangePlan(addQwenModel(baseInput('qwen'), file), false);
  applyChangePlan(removeQwenModel('openrouter', 'anthropic/claude-sonnet-4', true, file), false);
  const saved = readJsonFile(file);
  assert.deepEqual(saved.providers, {});
});

test('Qwen lists modelProviders alongside legacy providers', () => {
  const file = path.join(tempDir(), 'settings.json');
  fs.writeFileSync(
    file,
    JSON.stringify({
      $version: 4,
      modelProviders: {
        openai: [
          {
            id: 'gpt-4o',
            name: 'GPT-4o',
            envKey: 'OPENAI_API_KEY',
            baseUrl: 'https://api.openai.com/v1',
            generationConfig: {
              contextWindowSize: 128000,
              samplingParams: { max_tokens: 4096 },
            },
            capabilities: {
              vision: true,
              agent: true,
              reasoning: { thinking: true, efforts: ['low', 'high'] },
            },
          },
        ],
        custom: [{ id: 'claude', baseUrl: 'https://example.com/v1' }],
      },
      providerProtocol: { custom: 'anthropic' },
      providers: {
        legacy: {
          protocol: 'openai',
          baseUrl: 'https://legacy.example.com/v1',
          models: [{ model: 'old-model' }],
        },
      },
    }),
    'utf8',
  );

  const models = listQwenModels(file);
  assert.equal(models.length, 3);
  const openai = models.find((model) => model.selector === 'openai/gpt-4o');
  assert.equal(openai?.credential, 'env');
  assert.equal(openai?.credentialEnv, 'OPENAI_API_KEY');
  assert.equal(openai?.contextWindow, 128000);
  assert.equal(openai?.outputLimit, 4096);
  assert.equal(openai?.vision, true);
  assert.equal(openai?.tools, true);
  assert.equal(openai?.reasoning, true);
  assert.deepEqual(openai?.reasoningEfforts, ['low', 'high']);
  assert.equal(models.find((model) => model.selector === 'custom/claude')?.protocol, 'anthropic');
  assert.equal(models.find((model) => model.selector === 'legacy/old-model')?.model, 'old-model');
});

test('Qwen rejects malformed modelProviders arrays', () => {
  const file = path.join(tempDir(), 'settings.json');
  fs.writeFileSync(file, JSON.stringify({ modelProviders: { openai: {} } }), 'utf8');
  assert.throws(
    () => listQwenModels(file),
    (error) => error instanceof OhMyCliError && error.code === 'invalid_config',
  );
});

test('Qwen adds models to modelProviders without replacing legacy providers', () => {
  process.env.OH_MY_CLI_TEST_KEY = 'not-a-real-key';
  const file = path.join(tempDir(), 'settings.json');
  fs.writeFileSync(
    file,
    JSON.stringify({
      $version: 4,
      theme: 'dark',
      modelProviders: { openai: [{ id: 'existing-model' }] },
      providers: {
        legacy: {
          protocol: 'openai',
          baseUrl: 'https://legacy.example.com/v1',
          models: [{ model: 'old-model' }],
        },
      },
    }),
    'utf8',
  );

  applyChangePlan(
    addQwenModel(
      baseInput('qwen', {
        displayName: 'Claude Sonnet 4',
        credential: { kind: 'env', explicit: true, envName: 'OH_MY_CLI_TEST_KEY' },
        reasoning: true,
        reasoningEfforts: ['low', 'high'],
        setDefault: true,
      }),
      file,
    ),
    false,
  );

  const saved = readJsonFile(file);
  assert.equal(saved.$version, 4);
  assert.equal(saved.theme, 'dark');
  assert.equal((saved.model as Record<string, unknown>).name, 'anthropic/claude-sonnet-4');
  assert.equal(((saved.security as Record<string, Record<string, unknown>>).auth as Record<string, unknown>).selectedType, 'openrouter');
  assert.equal((saved.providerProtocol as Record<string, string>).openrouter, 'openai');
  assert.deepEqual((saved.providers as Record<string, unknown>).legacy, {
    protocol: 'openai',
    baseUrl: 'https://legacy.example.com/v1',
    models: [{ model: 'old-model' }],
  });
  const models = (saved.modelProviders as Record<string, Array<Record<string, unknown>>>).openrouter;
  assert.deepEqual(models, [
    {
      id: 'anthropic/claude-sonnet-4',
      name: 'Claude Sonnet 4',
      baseUrl: 'https://openrouter.ai/api/v1',
      envKey: 'OH_MY_CLI_TEST_KEY',
      capabilities: {
        vision: true,
        agent: true,
        reasoning: { thinking: true, efforts: ['low', 'high'], disableField: 'enable_thinking' },
      },
      generationConfig: {
        contextWindowSize: 200000,
        samplingParams: { max_tokens: 64000 },
      },
    },
  ]);
  assert.equal(listQwenModels(file).find((model) => model.selector === 'openrouter/anthropic/claude-sonnet-4')?.tools, true);
});

test('Qwen keeps existing modelProviders credentials unless explicitly changed', () => {
  const file = path.join(tempDir(), 'settings.json');
  fs.writeFileSync(
    file,
    JSON.stringify({
      $version: 4,
      modelProviders: {
        openrouter: [
          {
            id: 'anthropic/claude-sonnet-4',
            baseUrl: 'https://openrouter.ai/api/v1',
            envKey: 'EXISTING_API_KEY',
          },
        ],
      },
      providerProtocol: { openrouter: 'openai' },
    }),
    'utf8',
  );

  applyChangePlan(
    addQwenModel(
      baseInput('qwen', {
        credential: { kind: 'env', explicit: false, envName: 'REPLACEMENT_API_KEY' },
      }),
      file,
    ),
    false,
  );
  const saved = readJsonFile(file);
  const models = (saved.modelProviders as Record<string, Array<Record<string, unknown>>>).openrouter;
  assert.equal(models?.[0]?.envKey, 'EXISTING_API_KEY');
});

test('Qwen stores inline modelProviders credentials under a redactable env key', () => {
  const file = path.join(tempDir(), 'settings.json');
  fs.writeFileSync(
    file,
    JSON.stringify({
      $version: 4,
      modelProviders: {
        local: [{ id: 'qwen3-coder', baseUrl: 'http://127.0.0.1:8000/v1', envKey: 'CUSTOM' }],
      },
      providerProtocol: { local: 'openai' },
    }),
    'utf8',
  );

  const plan = addQwenModel(
    baseInput('qwen', {
      provider: 'local',
      model: 'qwen3-coder',
      baseUrl: 'http://127.0.0.1:8000/v1',
      credential: { kind: 'inline', explicit: true, value: 'not-a-real-secret' },
    }),
    file,
  );
  const after = (plan.changes[0] as { after: Record<string, unknown> }).after;
  const models = (after.modelProviders as Record<string, Array<Record<string, unknown>>>).local;
  assert.equal(models?.[0]?.envKey, 'OMC_LOCAL_API_KEY');
  assert.equal((after.env as Record<string, unknown>).OMC_LOCAL_API_KEY, 'not-a-real-secret');
  assert.equal(JSON.stringify(redactValue(after)).includes('not-a-real-secret'), false);
});

test('Qwen removes modelProviders entries and their custom protocol mapping', () => {
  const file = path.join(tempDir(), 'settings.json');
  fs.writeFileSync(file, JSON.stringify({ $version: 4, modelProviders: {} }), 'utf8');
  applyChangePlan(addQwenModel(baseInput('qwen'), file), false);
  applyChangePlan(addQwenModel(baseInput('qwen', { model: 'second-model' }), file), false);
  applyChangePlan(removeQwenModel('openrouter', 'anthropic/claude-sonnet-4', false, file), false);

  let saved = readJsonFile(file);
  let providers = saved.modelProviders as Record<string, Array<Record<string, unknown>>>;
  assert.deepEqual(
    providers.openrouter?.map((model) => model.id),
    ['second-model'],
  );
  assert.equal((saved.providerProtocol as Record<string, string>).openrouter, 'openai');

  applyChangePlan(removeQwenModel('openrouter', 'second-model', true, file), false);
  saved = readJsonFile(file);
  providers = saved.modelProviders as Record<string, Array<Record<string, unknown>>>;
  assert.equal(providers.openrouter, undefined);
  assert.equal((saved.providerProtocol as Record<string, string>).openrouter, undefined);
});
