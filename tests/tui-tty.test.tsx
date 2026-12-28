import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TuiApp } from '../src/tui.js';
import type { TargetStatus } from '../src/detect.js';
import { renderTty, tick, waitFor } from './tui-test-utils.js';

const detector = async (): Promise<TargetStatus[]> => [
  {
    target: 'copilot',
    command: 'copilot',
    installed: true,
    configPath: 'providers.json',
    settingsPath: 'settings.json',
    configExists: true,
    configValid: true,
    modelCount: 0,
  },
];

test('real Ink TTY rendering survives input, scrolling, resize and alternate-screen teardown', async () => {
  const view = renderTty(<TuiApp options={{}} detector={detector} />, { alternateScreen: true });
  try {
    await waitFor(() => view.text().includes('Configuration source'), 'source page');
    assert.match(view.output(), /\u001B\[\?1049h/);
    view.stdin.write('1');
    await tick();
    view.stdin.write('\r');
    await waitFor(() => view.text().includes('Provider ID'), 'manual configuration');
    for (let index = 0; index < 4; index += 1) {
      view.stdin.write('\u001B[B');
      await tick();
    }

    const inputStart = view.output().length;
    view.stdin.write('\u001B[B');
    await waitFor(() => view.output().length > inputStart, 'keyboard-driven frame');
    assert.doesNotMatch(view.output().slice(inputStart), /\u001B\[(?:0|2)J/);

    const wheelStart = view.output().length;
    view.stdin.write('\u001B[<65;40;10M');
    await tick();
    view.stdin.write('\u001B[<64;40;10M');
    await waitFor(() => view.output().length > wheelStart, 'mouse-wheel frame');

    const resizeStart = view.output().length;
    view.resize(80, 16);
    await waitFor(() => view.output().length > resizeStart, 'resized frame');
    assert.match(view.output().slice(resizeStart), /oh-my-cli/);

    const pageStart = view.output().length;
    view.stdin.write('\u001B[6~');
    await waitFor(() => view.output().length > pageStart, 'paged frame');
  } finally {
    view.unmount();
    await view.waitUntilExit();
    view.cleanup();
  }
  assert.match(view.output(), /\u001B\[\?1049l/);
});
