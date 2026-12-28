import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Box, Text, measureElement, useInput } from 'ink';
import { createTheme, type MouseAreaMetrics, type Theme } from './tui-theme.js';
import { t } from './i18n.js';

export const ThemeContext = React.createContext<Theme>(createTheme('dark'));
export function useTheme(): Theme {
  return React.useContext(ThemeContext);
}

export const MouseRegistryContext = React.createContext<React.MutableRefObject<Map<string, MouseAreaMetrics>> | null>(null);
export const WheelContext = React.createContext<React.MutableRefObject<((delta: number) => void) | null> | null>(null);
export const ScrollOffsetContext = React.createContext(0);
const ScrollIntoViewContext = React.createContext<((target: { y: number; height: number }) => void) | null>(null);

export function ScrollView({ children, footer }: { children: React.ReactNode; footer?: React.ReactNode }) {
  const theme = useTheme();
  const viewportRef = useRef<React.ElementRef<typeof Box>>(null);
  const contentRef = useRef<React.ElementRef<typeof Box>>(null);
  const wheel = React.useContext(WheelContext);
  const [offset, setOffset] = useState(0);
  const [maxOffset, setMaxOffset] = useState(0);
  const scrollIntoView = useCallback((target: { y: number; height: number }) => {
    if (!viewportRef.current || !contentRef.current) return;
    const viewport = measureElement(viewportRef.current);
    const content = measureElement(contentRef.current);
    const nextMax = Math.max(0, content.height - viewport.clientHeight);
    const top = target.y - viewport.y;
    const bottom = top + target.height;
    setOffset((current) => {
      const next = top < current ? top : bottom > current + viewport.clientHeight ? bottom - viewport.clientHeight : current;
      return Math.max(0, Math.min(nextMax, next));
    });
  }, []);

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
    return () => {
      wheel.current = null;
    };
  }, [wheel, maxOffset]);

  return (
    <ScrollIntoViewContext.Provider value={scrollIntoView}>
      <ScrollOffsetContext.Provider value={offset}>
        <Box flexDirection="column" flexGrow={1}>
          <Box ref={viewportRef} flexDirection="column" flexGrow={1} overflowY="hidden">
            <Box ref={contentRef} flexDirection="column" flexShrink={0} contentOffsetY={offset}>
              {children}
            </Box>
          </Box>
          {maxOffset > 0 ? (
            <Box height={1} paddingX={1} justifyContent="space-between">
              <Text color={offset > 0 ? theme.accent : theme.faint}>↑ {t('more')}</Text>
              <Text color={theme.faint}>
                {offset} / {maxOffset}
              </Text>
              <Text color={offset < maxOffset ? theme.accent : theme.faint}>{t('more')} ↓</Text>
            </Box>
          ) : null}
          {footer ? (
            <Box borderTop borderColor={theme.border} paddingX={1}>
              {footer}
            </Box>
          ) : null}
        </Box>
      </ScrollOffsetContext.Provider>
    </ScrollIntoViewContext.Provider>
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
  const theme = useTheme();
  const registry = React.useContext(MouseRegistryContext);
  const scrollOffset = React.useContext(ScrollOffsetContext);
  const scrollIntoView = React.useContext(ScrollIntoViewContext);
  useLayoutEffect(() => {
    if (!ref.current || !registry) return;
    const metrics = measureElement(ref.current);
    if (metrics.width > 0 && metrics.height > 0) {
      registry.current.set(id, { ...metrics, y: metrics.y - scrollOffset, onSelect });
    }
    return () => {
      registry.current.delete(id);
    };
  });
  useLayoutEffect(() => {
    if (!active || !ref.current || !scrollIntoView) return;
    const metrics = measureElement(ref.current);
    if (metrics.width > 0 && metrics.height > 0) scrollIntoView(metrics);
  }, [active, id, scrollIntoView]);
  return (
    <Box
      ref={ref}
      aria-label={id}
      aria-role="button"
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
  const theme = useTheme();
  return (
    <Box aria-label={title} flexDirection="column" marginBottom={1}>
      <Box justifyContent="space-between" marginBottom={1}>
        <Box flexDirection="row">
          <Text color={theme.accent} bold>
            ▍
          </Text>
          <Text color={theme.muted} bold>
            {title}
          </Text>
        </Box>
        {aside}
      </Box>
      <Box marginTop={1} flexDirection="column">
        {children}
      </Box>
    </Box>
  );
}

export function KeyHint({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  return <Text color={theme.faint}>[{children}]</Text>;
}

export function SummaryRow({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  return (
    <Box flexDirection="row" marginBottom={1}>
      <Box width={12}>
        <Text color={theme.faint}>{label}</Text>
      </Box>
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
  const theme = useTheme();
  const index = Math.max(0, choices.indexOf(value));
  const label = labels?.[index] ?? choices[index] ?? value;
  return (
    <Box flexDirection="row">
      <Text color={active ? theme.accent : theme.faint}>◀ </Text>
      <Box paddingX={1} backgroundColor={active ? theme.accentSoft : undefined}>
        <Text color={active ? theme.accent : theme.muted} bold={active}>
          {label}
        </Text>
      </Box>
      <Text color={active ? theme.accent : theme.faint}> ▶</Text>
      <Text color={theme.faint}>
        {' '}
        {index + 1}/{choices.length}
      </Text>
    </Box>
  );
}
