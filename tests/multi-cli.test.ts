import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, test } from 'node:test';
import { parse } from 'smol-toml';
import { applyChangePlan } from '../src/change.js';
import { addClaudeModel, listClaudeModels, removeClaudeModel } from '../src/claude.js';
import { addCodexModel, listCodexModels, removeCodexModel } from '../src/codex.js';
import { addKimiModel, listKimiModels, removeKimiModel } from '../src/kimi.js';
import { addPiModel, listPiModels, removePiModel } from '../src/pi.js';
import { addStepModel, listStepModels, removeStepModel } from '../src/step.js';
import type { AddModelInput } from '../src/types.js';
import { readJsonFile } from '../src/util.js';

const dirs: string[] = [];

function tempDir(): string {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oh-my-cli-multi-'));
  dirs.push(directory);
  return directory;
}

afterEach(() => {
  for (const directory of dirs.splice(0)) fs.rmSync(directory, { recursive: true, force: true });
});

function input(target: AddModelInput['target'], overrides: Partial<AddModelInput> = {}): AddModelInput {
  return {
    target,
    provider: 'my-provider',
    model: 'my-model',
    baseUrl: 'https://example.com/v1',
    protocol: 'openai',
    credential: { kind: 'env', explicit: true, envName: 'MY_API_KEY' },
    contextWindow: 128000,
    outputLimit: 8192,
    vision: true,
    tools: true,
    reasoning: true,
    reasoningEfforts: ['low', 'high'],
    reasoningEffort: 'high',
    setDefault: true,
    ...overrides,
  };
}

test('Codex writes provider, model and reasoning effort to config.toml', () => {
  const file = path.join(tempDir(), 'config.toml');
  applyChangePlan(addCodexModel(input('codex'), file), false);
  const data = parse(fs.readFileSync(file, 'utf8')) as {
    model_provider: string;
    model: string;
    model_reasoning_effort: string;
    model_providers: Record<string, { env_key: string }>;
  };
  assert.equal(data.model_provider, 'my-provider');
  assert.equal(data.model, 'my-model');
  assert.equal(data.model_reasoning_effort, 'high');
  assert.equal(data.model_providers['my-provider']!.env_key, 'MY_API_KEY');
  assert.equal(listCodexModels(file).length, 1);
  applyChangePlan(removeCodexModel('my-provider', 'my-model', true, file), false);
  assert.equal(listCodexModels(file).length, 0);
});

test('Kimi Code writes provider, model alias and thinking metadata', () => {
  const file = path.join(tempDir(), 'config.toml');
  applyChangePlan(addKimiModel(input('kimi'), file), false);
  const data = parse(fs.readFileSync(file, 'utf8')) as {
    default_model: string;
    providers: Record<string, { api_key_env: string }>;
    models: Record<string, { max_context_size: number; support_efforts: string[] }>;
  };
  assert.equal(data.default_model, 'my-model');
  assert.equal(data.providers['my-provider']!.api_key_env, 'MY_API_KEY');
  assert.equal(data.models['my-model']!.max_context_size, 128000);
  assert.deepEqual(data.models['my-model']!.support_efforts, ['low', 'high']);
  assert.equal(listKimiModels(file).length, 1);
  applyChangePlan(removeKimiModel('my-provider', 'my-model', true, file), false);
  assert.equal(listKimiModels(file).length, 0);
});

test('Pi writes models.json and default settings', () => {
  const modelsFile = path.join(tempDir(), 'models.json');
  const settingsFile = path.join(tempDir(), 'settings.json');
  fs.writeFileSync(settingsFile, '{}\n', 'utf8');
  applyChangePlan(addPiModel(input('pi'), modelsFile, settingsFile), false);
  const models = readJsonFile(modelsFile) as { providers: Record<string, { apiKey: string }> };
  assert.equal(models.providers['my-provider']!.apiKey, '$MY_API_KEY');
  assert.equal(listPiModels(modelsFile).length, 1);
  const settings = readJsonFile(settingsFile) as { defaultProvider: string; defaultModel: string };
  assert.equal(settings.defaultProvider, 'my-provider');
  assert.equal(settings.defaultModel, 'my-model');
  applyChangePlan(removePiModel('my-provider', 'my-model', true, modelsFile, settingsFile), false);
  assert.equal(listPiModels(modelsFile).length, 0);
});

test('Step Code writes models.json and default config.toml model', () => {
  const modelsFile = path.join(tempDir(), 'models.json');
  const configFile = path.join(tempDir(), 'config.toml');
  applyChangePlan(addStepModel(input('step'), modelsFile, configFile), false);
  const models = readJsonFile(modelsFile) as { providers: Record<string, { apiKey: string }> };
  assert.equal(models.providers['my-provider']!.apiKey, '$MY_API_KEY');
  assert.equal(listStepModels(modelsFile).length, 1);
  const config = parse(fs.readFileSync(configFile, 'utf8')) as { model: string };
  assert.equal(config.model, 'my-model');
  applyChangePlan(removeStepModel('my-provider', 'my-model', true, modelsFile, configFile), false);
  assert.equal(listStepModels(modelsFile).length, 0);
});

test('Claude Code writes gateway env, helper and default effort', () => {
  const file = path.join(tempDir(), 'settings.json');
  applyChangePlan(addClaudeModel(input('claude', { protocol: 'anthropic' }), file), false);
  const settings = readJsonFile(file) as {
    model: string;
    effortLevel: string;
    env: Record<string, string>;
    apiKeyHelper: string;
  };
  assert.equal(settings.model, 'my-model');
  assert.equal(settings.effortLevel, 'high');
  assert.equal(settings.env.ANTHROPIC_BASE_URL, 'https://example.com/v1');
  assert.match(String(settings.apiKeyHelper), /MY_API_KEY/);
  assert.equal(listClaudeModels(file).length, 1);
  applyChangePlan(removeClaudeModel('anthropic', 'my-model', true, file), false);
  assert.equal(listClaudeModels(file).length, 0);
});
