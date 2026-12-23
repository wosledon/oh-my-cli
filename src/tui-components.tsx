import React, { useEffect, useMemo, useState } from 'react';
import { Box, Text, useInput, useWindowSize } from 'ink';
import Spinner from 'ink-spinner';
import TextInput from 'ink-text-input';
import type { ConfiguredModel } from './types.js';
import { KeyHint, MouseArea, Panel } from './tui-ui.js';
import { theme } from './tui-theme.js';
import { previewRegisteredEntries, type RegisteredDeleteTarget } from './tui-form.js';

export function RegisteredModelsSummary({
  models,
  error,
  keyboardActive,
  cursor,
  onManage,
  onDelete,
}: {
  models: ConfiguredModel[];
  error?: string;
  keyboardActive: boolean;
  cursor: number;
  onManage: () => void;
  onDelete: (target: RegisteredDeleteTarget) => void;
}) {
  const { groups, preview, entries } = useMemo(() => {
    const grouped = new Map<string, ConfiguredModel[]>();
    for (const model of models) {
      const current = grouped.get(model.provider) ?? [];
      current.push(model);
      grouped.set(model.provider, current);
    }
    const groups = Array.from(grouped, ([provider, entries]) => ({
      provider,
      displayName: entries[0]?.providerDisplayName,
      models: entries,
    }));
    const preview = groups.slice(0, 3).map((group) => ({
      ...group,
      models: group.models.slice(0, 2),
    }));
    return { groups, preview, entries: previewRegisteredEntries(models) };
  }, [models]);
  const shownModels = preview.reduce((total, group) => total + group.models.length, 0);
  const hiddenModels = models.length - shownModels;
  let entryIndex = 0;

  return (
    <Panel
      title="Registered models"
      aside={<Text color={theme.faint}>{models.length} model{models.length === 1 ? '' : 's'} · {groups.length} provider{groups.length === 1 ? '' : 's'}</Text>}
    >
      {error ? <Text color={theme.red}>{error}</Text> : null}
      {!error && models.length === 0 ? <Text color={theme.faint}>No models registered for this CLI yet.</Text> : null}
      {!error && preview.map((group, groupIndex) => {
        const providerEntryIndex = entryIndex;
        entryIndex += 1;
        return (
          <Box key={group.provider} flexDirection="column" marginBottom={1}>
            <MouseArea
              id={`registered-provider-${groupIndex}`}
              compact
              active={keyboardActive && cursor === providerEntryIndex}
              onSelect={() => onDelete({ kind: 'provider', provider: group.provider })}
            >
              <Text color={theme.accent} bold>{keyboardActive && cursor === providerEntryIndex ? '▸ ' : '▍ '}{group.displayName ?? group.provider}</Text>
              <Text color={theme.faint}>   {groups[groupIndex]!.models.length}{group.models.length < groups[groupIndex]!.models.length ? ` (${group.models.length} shown)` : ''} model{groups[groupIndex]!.models.length === 1 ? '' : 's'} · enter/click to delete</Text>
            </MouseArea>
            {group.models.map((model, modelIndex) => {
              const modelEntryIndex = entryIndex;
              entryIndex += 1;
              return (
                <MouseArea
                  key={`${group.provider}/${model.model}`}
                  id={`registered-model-${groupIndex}-${modelIndex}`}
                  compact
                  active={keyboardActive && cursor === modelEntryIndex}
                  onSelect={() => onDelete({ kind: 'model', provider: group.provider, model: model.model })}
                >
                  <Text color={theme.muted}>   {keyboardActive && cursor === modelEntryIndex ? '▸' : '└─'} {model.displayName ?? model.model}</Text>
                  <Text color={theme.faint}>      {model.model} · {model.protocol}</Text>
                </MouseArea>
              );
            })}
          </Box>
        );
      })}
      {hiddenModels > 0 ? <Text color={theme.faint}>+{hiddenModels} more registered model{hiddenModels === 1 ? '' : 's'}</Text> : null}
      {models.length > 0 ? (
        <Box marginTop={1}>
          <MouseArea id="registered-manage" active={keyboardActive && cursor === entries.length} onSelect={onManage}>
            <Box backgroundColor={theme.accentSoft} paddingX={1} justifyContent="space-between">
              <Text color={theme.accent} bold>▸ Manage registered models</Text>
              <Text color={theme.faint}>tab / m</Text>
            </Box>
          </MouseArea>
        </Box>
      ) : null}
    </Panel>
  );
}

export function SearchPicker({
  title,
  aside,
  items,
  search,
  setSearch,
  cursor,
  setCursor,
  renderItem,
  onSelect,
  onBack,
  loading,
  error,
  selectedIds,
  onToggle,
  onConfirm,
}: {
  title: string;
  aside?: React.ReactNode;
  items: Array<{ id: string; label: string; hint?: string }>;
  search: string;
  setSearch: (value: string) => void;
  cursor: number;
  setCursor: React.Dispatch<React.SetStateAction<number>>;
  renderItem: (item: { id: string; label: string; hint?: string }) => React.ReactNode;
  onSelect?: (item: { id: string; label: string; hint?: string }) => void;
  onBack: () => void;
  loading?: boolean;
  error?: string;
  selectedIds?: string[];
  onToggle?: (id: string) => void;
  onConfirm?: (ids: string[]) => void;
}) {
  const { rows } = useWindowSize();
  const visibleCount = Math.max(4, Math.floor((rows - 14) / 2));
  const [viewport, setViewport] = useState(0);
  const [searchNonce, setSearchNonce] = useState(0);

  useEffect(() => {
    setCursor(0);
  }, [search, setCursor]);

  useEffect(() => {
    if (cursor < viewport) setViewport(cursor);
    if (cursor >= viewport + visibleCount) setViewport(cursor - visibleCount + 1);
  }, [cursor, viewport, visibleCount]);

  useInput((input, key) => {
    if (key.escape) {
      onBack();
      return;
    }
    if (key.ctrl) return;
    if (loading) return;
    if (items.length === 0) {
      if (key.return && onConfirm && selectedIds?.length) onConfirm(selectedIds);
      return;
    }
    if (key.upArrow) {
      setCursor((current) => Math.max(0, current - 1));
    } else if (key.downArrow) {
      setCursor((current) => Math.min(items.length - 1, current + 1));
    } else if (input === ' ' && onToggle && items[cursor]) {
      onToggle(items[cursor].id);
      setSearchNonce((current) => current + 1);
    } else if (key.return && items[cursor]) {
      if (onConfirm) {
        onConfirm(selectedIds?.length ? selectedIds : [items[cursor].id]);
      } else if (onSelect) {
        onSelect(items[cursor]);
      }
    }
  });

  const visible = items.slice(viewport, viewport + visibleCount);

  return (
    <Panel title={title} aside={aside}>
      {loading ? <Text color={theme.muted}><Spinner /> Loading models.dev…</Text> : null}
      {error ? <Text color={theme.red}>{error}</Text> : null}
      {!loading && !error ? (
        <>
          <Box marginBottom={2}>
            <Text color={theme.accent}>⌕</Text>
            <Text> </Text>
            <TextInput
              key={searchNonce}
              placeholder="Filter providers or models…"
              value={search}
              onChange={(value: string) => setSearch(onToggle ? value.replaceAll(' ', '') : value)}
              focus
            />
          </Box>
          {items.length === 0 ? <Text color={theme.faint}>No matches.</Text> : null}
          {visible.map((item, index) => {
            const active = cursor === viewport + index;
            const checked = selectedIds?.includes(item.id) ?? false;
            return (
              <MouseArea
                key={item.id}
                id={`picker-${item.id}`}
                active={active}
                dense
                onSelect={() => {
                  setCursor(viewport + index);
                  if (onToggle) onToggle(item.id);
                  else onSelect?.(item);
                }}
              >
                <Box flexDirection="row">
                  <Box width={3}><Text color={active ? theme.accent : theme.faint} bold={active}>{active ? '▸' : ' '}</Text></Box>
                  {onToggle ? (
                    <Text color={checked ? theme.accent : theme.faint}>{checked ? '◉' : '○'}</Text>
                  ) : null}
                  <Text> </Text>
                  {renderItem(item)}
                </Box>
              </MouseArea>
            );
          })}
          {items.length > visibleCount ? (
            <Box marginTop={1} paddingTop={1} borderTop={true} borderColor={theme.border}>
              <Text color={theme.faint}>Showing {visible.length} of {items.length}</Text>
            </Box>
          ) : null}
          <Box marginTop={1}>
            <Text color={theme.faint}>
              <KeyHint>↑/↓</KeyHint> move ·
              {onToggle ? <Text><KeyHint>space</KeyHint> select · </Text> : null}
              <KeyHint>enter</KeyHint> {onToggle ? 'confirm' : 'select'} · <KeyHint>esc</KeyHint> back
            </Text>
          </Box>
        </>
      ) : null}
      <Box marginTop={1} flexDirection="column">
        {onConfirm && selectedIds && selectedIds.length > 0 ? (
          <MouseArea id={`picker-confirm-${title}`} active onSelect={() => onConfirm(selectedIds)}>
            <Box backgroundColor={theme.accentSoft} paddingX={1} justifyContent="space-between">
              <Text color={theme.accent} bold>▸ Continue with {selectedIds.length} selected</Text>
              <Text color={theme.faint}>enter</Text>
            </Box>
          </MouseArea>
        ) : null}
        <MouseArea id={`picker-back-${title}`} compact onSelect={onBack}>
          <Box paddingX={1} justifyContent="space-between">
            <Text color={theme.muted}>← Back</Text>
            <Text color={theme.faint}>esc</Text>
          </Box>
        </MouseArea>
      </Box>
    </Panel>
  );
}
