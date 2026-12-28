import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { render } from 'ink-testing-library';
import { ReviewChanges } from '../src/tui-review.js';
import type { ChangePlan } from '../src/types.js';
import { tick, waitForFrame } from './tui-test-utils.js';

test('review collapses file diffs by default', () => {
  const plan: ChangePlan = {
    target: 'copilot',
    action: 'add',
    warnings: [],
    changes: [{ kind: 'json', path: 'providers.json', after: { token: 'secret' } }],
  };
  const { lastFrame, unmount } = render(<ReviewChanges plans={[plan]} />);
  try {
    assert.match(lastFrame() ?? '', /providers\.json/);
    assert.doesNotMatch(lastFrame() ?? '', /<redacted>/);
  } finally {
    unmount();
  }
});

test('review diff supports keyboard navigation', async () => {
  const plan: ChangePlan = {
    target: 'copilot',
    action: 'add',
    warnings: [],
    changes: [{ kind: 'text', path: 'config.txt', after: Array.from({ length: 100 }, (_, index) => `line ${index}`).join('\n') }],
  };
  const { lastFrame, stdin, unmount } = render(<ReviewChanges plans={[plan]} />);
  try {
    stdin.write('\t');
    await tick();
    stdin.write('\r');
    await waitForFrame(lastFrame, /Show more/);
    stdin.write('m');
    await waitForFrame(lastFrame, /Show less/);
  } finally {
    unmount();
  }
});

test('review offers more lines for long diffs', () => {
  const plan: ChangePlan = {
    target: 'copilot',
    action: 'add',
    warnings: [],
    changes: [{ kind: 'text', path: 'config.txt', after: Array.from({ length: 100 }, (_, index) => `line ${index}`).join('\n') }],
  };
  const { lastFrame, unmount } = render(<ReviewChanges plans={[plan]} defaultExpanded />);
  try {
    assert.match(lastFrame() ?? '', /Show more/);
  } finally {
    unmount();
  }
});

test('review renders a redacted file diff', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oh-my-cli-review-'));
  try {
    const file = path.join(directory, 'providers.json');
    fs.writeFileSync(file, '{"token":"old-secret","keep":true}\n', 'utf8');
    const plan: ChangePlan = {
      target: 'copilot',
      action: 'add',
      selector: 'local/model',
      warnings: [],
      changes: [{ kind: 'json', path: file, after: { token: 'new-secret', keep: false } }],
    };
    const { lastFrame, unmount } = render(<ReviewChanges plans={[plan]} defaultExpanded />);
    try {
      assert.match(lastFrame() ?? '', /Planned file changes/);
      assert.match(lastFrame() ?? '', /<redacted>/);
      assert.doesNotMatch(lastFrame() ?? '', /new-secret|old-secret/);
    } finally {
      unmount();
    }
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
