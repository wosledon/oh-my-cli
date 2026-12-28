import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, test } from 'node:test';
import { parse as parseJsonc } from 'jsonc-parser';
import { parse as parseToml } from 'smol-toml';
import { applyChangePlan, applyChangePlansWithRollback, applyChangePlansWithRollbackAsync } from '../src/change.js';
import { addClaudeModel } from '../src/claude.js';
import { addCodexModel, removeCodexModel } from '../src/codex.js';
import { addKimiModel } from '../src/kimi.js';
import { addPiModel, listPiModels } from '../src/pi.js';
import { addStepModel, listStepModels } from '../src/step.js';
import type { AddModelInput, ChangePlan } from '../src/types.js';
import { readJsonFile, redactText, redactValue } from '../src/util.js';

const directories: string[] = [];

function tempDir(): string {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oh-my-cli-regress-'));
  directories.push(directory);
  return directory;
}

afterEach(() => {
  for (const directory of directories.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

function input(target: AddModelInput['target'], overrides: Partial<AddModelInput> = {}): AddModelInput {
  return {
    target,
    provider: 'my-provider',
    model: 'my-model',
    baseUrl: 'https://example.com/v1',
    protocol: target === 'codex' ? 'openai-responses' : target === 'claude' ? 'anthropic' : 'openai',
    credential: { kind: 'env', explicit: true, envName: 'MY_API_KEY' },
    contextWindow: 128000,
    outputLimit: 8192,
    vision: true,
    tools: true,
    reasoning: true,
    reasoningEfforts: ['low', 'high'],
    reasoningEffort: 'high',
    setDefault: false,
    ...overrides,
  };
}

test('Codex TOML top-level writes do not touch profile tables', () => {
  const file = path.join(tempDir(), 'config.toml');
  fs.writeFileSync(file, '[profiles.fast]\nmodel = "profile-model"\n', 'utf8');
  applyChangePlan(addCodexModel(input('codex', { model: 'gpt-5' }), file), false);
  const added = parseToml(fs.readFileSync(file, 'utf8')) as {
    model?: string;
    profiles?: { fast?: { model?: string } };
  };
  assert.equal(added.model, 'gpt-5');
  assert.equal(added.profiles?.fast?.model, 'profile-model');
  applyChangePlan(removeCodexModel('my-provider', 'gpt-5', true, file), false);
  const removed = parseToml(fs.readFileSync(file, 'utf8')) as {
    model?: string;
    profiles?: { fast?: { model?: string } };
  };
  assert.equal(removed.model, undefined);
  assert.equal(removed.profiles?.fast?.model, 'profile-model');
});

test('Pi and Step preserve existing credentials and omit apiKey for none', () => {
  const piFile = path.join(tempDir(), 'pi-models.json');
  applyChangePlan(addPiModel(input('pi'), piFile), false);
  applyChangePlan(
    addPiModel(
      input('pi', {
        model: 'my-model-2',
        credential: { kind: 'inline', explicit: false, value: '' },
      }),
      piFile,
    ),
    false,
  );
  const piProviders = readJsonFile(piFile).providers as Record<string, { apiKey?: string }>;
  assert.equal(piProviders['my-provider']?.apiKey, '$MY_API_KEY');
  assert.deepEqual(
    listPiModels(piFile).map((model) => model.credential),
    ['env', 'env'],
  );
  applyChangePlan(
    addPiModel(
      input('pi', {
        model: 'my-model-3',
        credential: { kind: 'none', explicit: true },
      }),
      piFile,
    ),
    false,
  );
  const cleared = readJsonFile(piFile).providers as Record<string, { apiKey?: string }>;
  assert.equal(cleared['my-provider']?.apiKey, undefined);
  assert.equal(listPiModels(piFile).find((model) => model.model === 'my-model-3')?.credential, 'none');

  const stepFile = path.join(tempDir(), 'step-models.json');
  applyChangePlan(addStepModel(input('step'), stepFile), false);
  applyChangePlan(
    addStepModel(
      input('step', {
        model: 'my-model-2',
        credential: { kind: 'none', explicit: false },
      }),
      stepFile,
    ),
    false,
  );
  const stepProviders = readJsonFile(stepFile).providers as Record<string, { apiKey?: string }>;
  assert.equal(stepProviders['my-provider']?.apiKey, '$MY_API_KEY');
  assert.equal(listStepModels(stepFile).length, 2);
});

test('Pi and Step preserve unspecified model capabilities during updates', () => {
  for (const target of ['pi', 'step'] as const) {
    const file = path.join(tempDir(), `${target}.json`);
    const add = target === 'pi' ? addPiModel : addStepModel;
    applyChangePlan(add(input(target), file), false);
    applyChangePlan(
      add(
        input(target, {
          reasoning: undefined,
          reasoningEffort: undefined,
          reasoningEfforts: undefined,
          vision: undefined,
          contextWindow: undefined,
          outputLimit: undefined,
        }),
        file,
      ),
      false,
    );
    const providers = readJsonFile(file).providers as Record<string, { models: Array<Record<string, unknown>> }>;
    const model = providers['my-provider']?.models[0];
    assert.equal(model?.reasoning, true);
    assert.deepEqual(model?.input, ['text', 'image']);
    assert.equal(model?.contextWindow, 128000);
    assert.equal(model?.maxTokens, 8192);
    assert.deepEqual(model?.thinkingLevelMap, { low: 'low', high: 'high' });
  }
});

test('Claude preserves an existing credential when the credential is not explicit', () => {
  const file = path.join(tempDir(), 'settings.json');
  applyChangePlan(
    addClaudeModel(
      input('claude', {
        credential: { kind: 'inline', explicit: true, value: 'secret-key' },
      }),
      file,
    ),
    false,
  );
  applyChangePlan(
    addClaudeModel(
      input('claude', {
        credential: { kind: 'none', explicit: false },
      }),
      file,
    ),
    false,
  );
  const settings = readJsonFile(file);
  assert.equal((settings.env as Record<string, unknown>).ANTHROPIC_API_KEY, 'secret-key');
});

test('Kimi and Codex preserve existing environment credentials when not explicit', () => {
  const kimiFile = path.join(tempDir(), 'kimi.toml');
  applyChangePlan(addKimiModel(input('kimi'), kimiFile), false);
  applyChangePlan(
    addKimiModel(
      input('kimi', {
        model: 'my-model-2',
        credential: { kind: 'none', explicit: false },
      }),
      kimiFile,
    ),
    false,
  );
  const kimi = parseToml(fs.readFileSync(kimiFile, 'utf8')) as {
    providers: Record<string, { api_key_env?: string }>;
  };
  assert.equal(kimi.providers['my-provider']?.api_key_env, 'MY_API_KEY');

  const codexFile = path.join(tempDir(), 'codex.toml');
  applyChangePlan(addCodexModel(input('codex'), codexFile), false);
  applyChangePlan(
    addCodexModel(
      input('codex', {
        credential: { kind: 'none', explicit: false },
      }),
      codexFile,
    ),
    false,
  );
  const codex = parseToml(fs.readFileSync(codexFile, 'utf8')) as {
    model_providers: Record<string, { env_key?: string }>;
  };
  assert.equal(codex.model_providers['my-provider']?.env_key, 'MY_API_KEY');
});

test('redaction hides token-like secrets without touching max_tokens', () => {
  const redacted = redactValue({
    ANTHROPIC_AUTH_TOKEN: 'token-value',
    MY_TOKEN: 'other-token',
    max_tokens: 100,
    maxOutputTokens: 200,
    maxContextWindowTokens: 300,
    apiKeyCommand: 'printenv MY_API_KEY',
    nested: { credential: 'cred' },
  }) as Record<string, unknown>;
  assert.equal(redacted.ANTHROPIC_AUTH_TOKEN, '<redacted>');
  assert.equal(redacted.MY_TOKEN, '<redacted>');
  assert.equal(redacted.max_tokens, 100);
  assert.equal(redacted.maxOutputTokens, 200);
  assert.equal(redacted.maxContextWindowTokens, 300);
  assert.equal(redacted.apiKeyCommand, '<redacted>');
  assert.deepEqual(redacted.nested, { credential: '<redacted>' });

  const text = [
    '[providers.my-provider]',
    'api_key = "plain-secret"',
    'base_url = "https://example.com/v1"',
    '"api_key_env" = "MY_API_KEY"',
  ].join('\n');
  const output = redactText(text);
  assert.equal(output.includes('plain-secret'), false);
  assert.equal(output.includes('https://example.com/v1'), true);
  assert.equal(output.includes('api_key = "<redacted>"'), true);
  assert.equal(output.includes('"api_key_env" = "<redacted>"'), true);
});

test('change plans reject duplicate writes to the same path across kinds', () => {
  const file = path.join(tempDir(), 'settings.json');
  const plan: ChangePlan = {
    target: 'copilot',
    action: 'add',
    warnings: [],
    changes: [
      { kind: 'json', path: file, after: {} },
      { kind: 'jsonc-set', path: file, setPath: ['model'], value: 'x' },
    ],
  };
  assert.throws(() => applyChangePlan(plan, false), /duplicate writes/);
});

test('async batch apply reports progress for every plan', async () => {
  const directory = tempDir();
  const plans: ChangePlan[] = ['one', 'two'].map((name) => ({
    target: 'copilot',
    action: 'add',
    warnings: [],
    changes: [{ kind: 'json', path: path.join(directory, `${name}.json`), after: { name } }],
  }));
  const progress: number[][] = [];
  const result = await applyChangePlansWithRollbackAsync(
    plans.map((plan) => () => plan),
    (completed, total) => progress.push([completed, total]),
  );
  assert.equal(result.plans.length, 2);
  assert.deepEqual(progress, [
    [1, 2],
    [2, 2],
  ]);
});

test('batch apply restores existing files and removes new files after failure', () => {
  const directory = tempDir();
  const existing = path.join(directory, 'existing.json');
  const created = path.join(directory, 'created.json');
  const original = '{"keep":true}\n';
  fs.writeFileSync(existing, original, 'utf8');
  const first: ChangePlan = {
    target: 'copilot',
    action: 'add',
    warnings: [],
    changes: [
      { kind: 'json', path: existing, after: { keep: false } },
      { kind: 'json', path: created, after: { created: true } },
    ],
  };

  assert.throws(
    () =>
      applyChangePlansWithRollback([
        () => first,
        () => {
          throw new Error('injected failure');
        },
      ]),
    /injected failure.*rolled back/,
  );
  assert.equal(fs.readFileSync(existing, 'utf8'), original);
  assert.equal(fs.existsSync(created), false);
});

test('jsonc-set-many preserves comments in a single pass', () => {
  const file = path.join(tempDir(), 'settings.json');
  fs.writeFileSync(file, '{\n  // keep me\n  "model": "old"\n}\n', 'utf8');
  applyChangePlan(
    {
      target: 'copilot',
      action: 'add',
      warnings: [],
      changes: [
        {
          kind: 'jsonc-set-many',
          path: file,
          sets: [
            { setPath: ['model'], value: 'local/new' },
            { setPath: ['effortLevel'], value: 'high' },
          ],
        },
      ],
    },
    false,
  );
  const text = fs.readFileSync(file, 'utf8');
  assert.equal(text.includes('// keep me'), true);
  const parsed = parseJsonc(text) as { model?: string; effortLevel?: string };
  assert.equal(parsed.model, 'local/new');
  assert.equal(parsed.effortLevel, 'high');
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['settings.json']);
});
