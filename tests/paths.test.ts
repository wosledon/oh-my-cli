import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { afterEach, test } from 'node:test';
import {
  claudeSettingsPath,
  codexConfigPath,
  copilotProvidersPath,
  kimiConfigPath,
  piModelsPath,
  piSettingsPath,
  qwenSettingsPath,
  stepConfigPath,
  stepModelsPath,
} from '../src/paths.js';

const envKeys = [
  'OH_MY_CLI_COPILOT_CONFIG',
  'OH_MY_CLI_QWEN_SETTINGS',
  'OH_MY_CLI_CODEX_CONFIG',
  'OH_MY_CLI_KIMI_CONFIG',
  'OH_MY_CLI_PI_MODELS',
  'OH_MY_CLI_PI_SETTINGS',
  'OH_MY_CLI_STEP_MODELS',
  'OH_MY_CLI_STEP_CONFIG',
  'OH_MY_CLI_CLAUDE_SETTINGS',
  'CODEX_HOME',
  'KIMI_CODE_HOME',
  'PI_CODING_AGENT_DIR',
  'STEP_CODE_HOME',
  'CLAUDE_CONFIG_DIR',
];

afterEach(() => {
  for (const key of envKeys) delete process.env[key];
});

test('explicit config overrides are expanded and used by every target', () => {
  process.env.OH_MY_CLI_COPILOT_CONFIG = '~/copilot.json';
  process.env.OH_MY_CLI_QWEN_SETTINGS = path.join(os.tmpdir(), 'qwen.json');
  process.env.OH_MY_CLI_CODEX_CONFIG = '~/codex.toml';
  process.env.OH_MY_CLI_KIMI_CONFIG = path.join(os.tmpdir(), 'kimi.toml');
  process.env.OH_MY_CLI_PI_MODELS = '~/pi-models.json';
  process.env.OH_MY_CLI_PI_SETTINGS = path.join(os.tmpdir(), 'pi-settings.json');
  process.env.OH_MY_CLI_STEP_MODELS = '~/step-models.json';
  process.env.OH_MY_CLI_STEP_CONFIG = path.join(os.tmpdir(), 'step.toml');
  process.env.OH_MY_CLI_CLAUDE_SETTINGS = '~/claude.json';

  assert.equal(copilotProvidersPath(), path.join(os.homedir(), 'copilot.json'));
  assert.equal(qwenSettingsPath(), path.join(os.tmpdir(), 'qwen.json'));
  assert.equal(codexConfigPath(), path.join(os.homedir(), 'codex.toml'));
  assert.equal(kimiConfigPath(), path.join(os.tmpdir(), 'kimi.toml'));
  assert.equal(piModelsPath(), path.join(os.homedir(), 'pi-models.json'));
  assert.equal(piSettingsPath(), path.join(os.tmpdir(), 'pi-settings.json'));
  assert.equal(stepModelsPath(), path.join(os.homedir(), 'step-models.json'));
  assert.equal(stepConfigPath(), path.join(os.tmpdir(), 'step.toml'));
  assert.equal(claudeSettingsPath(), path.join(os.homedir(), 'claude.json'));
});

test('target home overrides resolve relative to the expanded home directory', () => {
  process.env.CODEX_HOME = '~/custom-codex';
  process.env.KIMI_CODE_HOME = path.join(os.tmpdir(), 'kimi');
  process.env.PI_CODING_AGENT_DIR = '~/custom-pi';
  process.env.STEP_CODE_HOME = path.join(os.tmpdir(), 'step');
  process.env.CLAUDE_CONFIG_DIR = '~/custom-claude';

  assert.equal(codexConfigPath(), path.join(os.homedir(), 'custom-codex', 'config.toml'));
  assert.equal(kimiConfigPath(), path.join(os.tmpdir(), 'kimi', 'config.toml'));
  assert.equal(piModelsPath(), path.join(os.homedir(), 'custom-pi', 'models.json'));
  assert.equal(stepModelsPath(), path.join(os.tmpdir(), 'step', 'models.json'));
  assert.equal(claudeSettingsPath(), path.join(os.homedir(), 'custom-claude', 'settings.json'));
});
