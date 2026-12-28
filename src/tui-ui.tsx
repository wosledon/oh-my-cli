import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Box, Text, measureElement, useInput } from 'ink';
import { theme, type MouseAreaMetrics } from './tui-theme.js';

export const MouseRegistryContext = React.createContext<React.MutableRefObject<Map<string, MouseAreaMetrics>> | null>(null);
export const WheelContext = React.createContext<React.MutableRefObject<((delta: number) => void) | null> | null>(null);

export function ScrollView({ children }: { children: React.ReactNode }) {
  const viewportRef = useRef<React.ElementRef<typeof Box>>(null);
  const contentRef = useRef<React.ElementRef<typeof Box>>(null);
  const wheel = React.useContext(WheelContext);
  const [offset, setOffset] = useState(0);
  const [maxOffset, setMaxOffset] = useState(0);

  useLayoutEffect(() => {
    if (!viewportRef.current || !contentRef.current) return;
    const viewport = measureElement(viewportRef.current);
    const content = measureElement(contentRef.current);
    const nextMax = Math.max(0, content.height - viewport.clientHeight);
    setMaxOffset(nextMax);
    setOffset((current) => Math.min(current, nextMax));
  });

  useInput((input, key) => {
    if (key.pageDown) setOffset((current) => Math.min(maxOffset, current + 10));
    if (key.pageUp) setOffset((current) => Math.max(0, current - 10));
  });

  useEffect(() => {
    if (!wheel) return;
    wheel.current = (delta) => setOffset((current) => Math.max(0, Math.min(maxOffset, current + delta)));
    return () => { wheel.current = null; };
  }, [wheel, maxOffset]);

  return (
    <Box ref={viewportRef} flexDirection="column" flexGrow={1} overflowY="hidden">
      <Box ref={contentRef} flexDirection="column" flexShrink={0} contentOffsetY={offset}>
        {children}
      </Box>
    </Box>
  );
}

export function MouseArea({
  id,
  onSelect,
  children,
  active,
  compact,
  dense,
}: {
  id: string;
  onSelect: () => void;
  children: React.ReactNode;
  active?: boolean;
  compact?: boolean;
  dense?: boolean;
}) {
  const ref = useRef<React.ElementRef<typeof Box>>(null);
  const registry = React.useContext(MouseRegistryContext);
  useLayoutEffect(() => {
    if (!ref.current || !registry) return;
    const metrics = measureElement(ref.current);
    if (metrics.width > 0 && metrics.height > 0) {
      registry.current.set(id, { ...metrics, onSelect });
    }
    return () => { registry.current.delete(id); };
  });
  return (
    <Box
      ref={ref}
      flexDirection="column"
      flexShrink={0}
      paddingX={compact ? 0 : 1}
      marginBottom={compact || dense ? 0 : 1}
      backgroundColor={active ? theme.accentSoft : undefined}
    >
      {children}
    </Box>
  );
}

export function Panel({ children, title, aside }: { children: React.ReactNode; title: string; aside?: React.ReactNode }) {
  return (
    <Box flexDirection="column" marginBottom={1}>
      <Box justifyContent="space-between" marginBottom={1}>
        <Box flexDirection="row">
          <Text color={theme.accent} bold>▍</Text>
          <Text color={theme.muted} bold>{title}</Text>
        </Box>
        {aside}
      </Box>
      <Box marginTop={1} flexDirection="column">{children}</Box>
    </Box>
  );
}

export function KeyHint({ children }: { children: React.ReactNode }) {
  return <Text color={theme.faint}>[{children}]</Text>;
}

export function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <Box flexDirection="row" marginBottom={1}>
      <Box width={12}><Text color={theme.faint}>{label}</Text></Box>
      <Text color={theme.text}>{value}</Text>
    </Box>
  );
}

export function HorizontalChoice({
  choices,
  labels,
  value,
  active = false,
}: {
  choices: string[];
  labels?: string[];
  value: string;
  active?: boolean;
}) {
  const index = Math.max(0, choices.indexOf(value));
  const label = labels?.[index] ?? choices[index] ?? value;
  return (
    <Box flexDirection="row">
      <Text color={active ? theme.accent : theme.faint}>◀ </Text>
      <Box paddingX={1} backgroundColor={active ? theme.accentSoft : undefined}>
        <Text color={active ? theme.accent : theme.muted} bold={active}>{label}</Text>
      </Box>
      <Text color={active ? theme.accent : theme.faint}> ▶</Text>
      <Text color={theme.faint}>  {index + 1}/{choices.length}</Text>
    </Box>
  );
}
