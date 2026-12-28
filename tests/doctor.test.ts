import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagnoseModels } from '../src/doctor.js';
import type { ConfiguredModel } from '../src/types.js';

const model: ConfiguredModel = {
  target: 'copilot',
  provider: 'local',
  model: 'one',
  selector: 'local/one',
  baseUrl: 'https://example.com/v1',
  protocol: 'openai',
  credential: 'none',
};

test('doctor reports duplicate selectors and invalid model metadata', () => {
  const issues = diagnoseModels('copilot', [
    model,
    { ...model, baseUrl: 'not-a-url', protocol: 'gemini', reasoning: false, reasoningEfforts: ['high'] },
  ]);
  assert.equal(
    issues.some((issue) => issue.message.includes('Duplicate model selector')),
    true,
  );
  assert.equal(
    issues.some((issue) => issue.message.includes('invalid base URL')),
    true,
  );
  assert.equal(
    issues.some((issue) => issue.message.includes('unsupported protocol')),
    true,
  );
  assert.equal(
    issues.some((issue) => issue.severity === 'warning' && issue.message.includes('reasoning is disabled')),
    true,
  );
});
