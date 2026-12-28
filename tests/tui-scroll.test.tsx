import assert from 'node:assert/strict';
import { useRef } from 'react';
import { test } from 'node:test';
import { Box, Text, useStdin } from 'ink';
import { useMouseInput } from '../src/tui-mouse.js';
import { MouseArea, MouseRegistryContext, ScrollView, WheelContext } from '../src/tui-ui.js';
import type { MouseAreaMetrics } from '../src/tui-theme.js';
import { renderTty, tick, waitFor } from './tui-test-utils.js';

function ScrollHarness({ onSelect }: { onSelect: () => void }) {
  const { stdin } = useStdin();
  const registry = useRef(new Map<string, MouseAreaMetrics>());
  const wheel = useRef<((delta: number) => void) | null>(null);
  useMouseInput(stdin as NodeJS.ReadStream & { read: () => unknown }, registry, wheel);
  return (
    <MouseRegistryContext.Provider value={registry}>
      <WheelContext.Provider value={wheel}>
        <Box width={20} height={5}>
          <ScrollView>
            {Array.from({ length: 12 }, (_, index) => (
              <Text key={index}>line {index}</Text>
            ))}
            <MouseArea id="scrolled-target" compact onSelect={onSelect}>
              <Text>Target</Text>
            </MouseArea>
            {Array.from({ length: 8 }, (_, index) => (
              <Text key={`after-${index}`}>after {index}</Text>
            ))}
          </ScrollView>
        </Box>
      </WheelContext.Provider>
    </MouseRegistryContext.Provider>
  );
}

test('mouse hit testing follows content scrolling', async () => {
  let clicks = 0;
  const view = renderTty(
    <ScrollHarness
      onSelect={() => {
        clicks += 1;
      }}
    />,
    { columns: 20, rows: 24 },
  );
  try {
    await waitFor(() => view.text().includes('line 0'), 'initial scroll content');
    view.stdin.write('\u001B[6~');
    await tick();
    view.stdin.write('\u001B[<0;3;3M');
    await waitFor(() => clicks === 1, 'click on the scrolled target');
    assert.equal(clicks, 1);
  } finally {
    view.unmount();
    view.cleanup();
  }
});
