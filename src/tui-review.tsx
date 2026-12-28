import fs from 'node:fs';
import React, { useState } from 'react';
import { applyEdits, modify } from 'jsonc-parser';
import { Box, Text, useInput } from 'ink';
import { t } from './i18n.js';
import { MouseArea, useTheme } from './tui-ui.js';
import { compactPath } from './tui-form.js';
import type { ChangePlan, FileChange } from './types.js';
import { expandHome, redactText, redactValue } from './util.js';

interface DiffLine {
  kind: ' ' | '-' | '+';
  text: string;
}

function changeContent(change: FileChange): { before: string; after: string } {
  let before = '';
  try {
    before = fs.readFileSync(expandHome(change.path), 'utf8');
  } catch {
    // Missing files are represented as additions.
  }
  if (change.kind === 'json') {
    try {
      before = `${JSON.stringify(redactValue(JSON.parse(before)), null, 2)}\n`;
    } catch {
      before = redactText(before);
    }
    return { before, after: `${JSON.stringify(redactValue(change.after), null, 2)}\n` };
  }
  if (change.kind === 'text') return { before: redactText(before), after: redactText(change.after) };
  const sets = change.kind === 'jsonc-set-many' ? change.sets : [{ setPath: change.setPath, value: change.value }];
  before = redactText(before);
  let after = before || '{}';
  for (const set of sets) {
    const value = redactValue(set.value, String(set.setPath[set.setPath.length - 1] ?? ''));
    after = applyEdits(after, modify(after, set.setPath, value, { formattingOptions: { insertSpaces: true, tabSize: 2 } }));
  }
  return { before, after: after.endsWith('\n') ? after : `${after}\n` };
}

function diffLines(before: string, after: string): DiffLine[] {
  const left = before.split('\n');
  const right = after.split('\n');
  let start = 0;
  while (start < left.length && start < right.length && left[start] === right[start]) start += 1;
  let leftEnd = left.length;
  let rightEnd = right.length;
  while (leftEnd > start && rightEnd > start && left[leftEnd - 1] === right[rightEnd - 1]) {
    leftEnd -= 1;
    rightEnd -= 1;
  }
  if (start === left.length && start === right.length) return [{ kind: ' ', text: t('no-content-changes') }];
  const lines: DiffLine[] = [];
  for (let index = Math.max(0, start - 2); index < start; index += 1) lines.push({ kind: ' ', text: left[index]! });
  for (let index = start; index < leftEnd; index += 1) lines.push({ kind: '-', text: left[index]! });
  for (let index = start; index < rightEnd; index += 1) lines.push({ kind: '+', text: right[index]! });
  for (let index = leftEnd; index < Math.min(left.length, leftEnd + 2); index += 1) lines.push({ kind: ' ', text: left[index]! });
  return lines;
}

export function ReviewChanges({
  plans,
  defaultExpanded = false,
  active = false,
  onActiveChange,
}: {
  plans: ChangePlan[];
  defaultExpanded?: boolean;
  active?: boolean;
  onActiveChange?: (active: boolean) => void;
}): React.ReactElement | null {
  const theme = useTheme();
  const [internalActive, setInternalActive] = useState(false);
  const [cursor, setCursor] = useState(0);
  const isActive = active || internalActive;
  const updateActive = (next: boolean) => {
    setInternalActive(next);
    onActiveChange?.(next);
  };
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(defaultExpanded ? ['*'] : []));
  const [showAll, setShowAll] = useState<Set<string>>(new Set());
  const toggle = (key: string, setter: React.Dispatch<React.SetStateAction<Set<string>>>) => {
    setter((current) => {
      const next = new Set(current);
      if (next.has(key) || next.has('*')) next.delete(key);
      else next.add(key);
      if (next.has('*')) next.delete('*');
      return next;
    });
  };
  const changes = plans.flatMap((plan) => plan.changes.map((change) => ({ selector: plan.selector, change })));
  useInput((input, key) => {
    if (!isActive) {
      if (key.tab) updateActive(true);
      return;
    }
    if (key.escape || key.tab) {
      updateActive(false);
      return;
    }
    if (key.upArrow) setCursor((current) => Math.max(0, current - 1));
    if (key.downArrow) setCursor((current) => Math.min(changes.length - 1, current + 1));
    if (key.return) {
      const selected = changes[cursor];
      if (selected) toggle(`${selected.selector ?? 'change'}-${selected.change.path}-${cursor}`, setExpanded);
    }
    if (input === 'm') {
      const selected = changes[cursor];
      if (selected) toggle(`${selected.selector ?? 'change'}-${selected.change.path}-${cursor}`, setShowAll);
    }
  });
  if (changes.length === 0) return null;
  return (
    <Box flexDirection="column" marginTop={1}>
      <Text color={theme.muted} bold>
        {t('planned-file-changes-redacted')}
      </Text>
      {changes.map(({ selector, change }, index) => {
        const { before, after } = changeContent(change);
        const key = `${selector ?? 'change'}-${change.path}-${index}`;
        const lines = diffLines(before, after);
        const isExpanded = expanded.has(key) || expanded.has('*');
        const allLines = showAll.has(key);
        const added = lines.filter((line) => line.kind === '+').length;
        const removed = lines.filter((line) => line.kind === '-').length;
        return (
          <Box key={key} flexDirection="column" marginTop={1}>
            <MouseArea
              id={`review-file-${index}`}
              compact
              active={isActive && cursor === index}
              onSelect={() => {
                setCursor(index);
                updateActive(true);
                toggle(key, setExpanded);
              }}
            >
              <Box justifyContent="space-between" columnGap={1}>
                <Text color={theme.accent}>
                  {isExpanded ? '▾' : '▸'} {compactPath(change.path)}
                  {selector ? ` · ${selector}` : ''}
                </Text>
                <Text color={theme.faint}>
                  +{added} -{removed}
                </Text>
              </Box>
            </MouseArea>
            {isExpanded ? (
              <>
                {(allLines ? lines : lines.slice(0, 80)).map((line, lineIndex) => (
                  <Text key={lineIndex} color={line.kind === '+' ? theme.green : line.kind === '-' ? theme.red : theme.faint}>
                    {line.kind} {line.text}
                  </Text>
                ))}
                {lines.length > 80 ? (
                  <MouseArea id={`review-more-${index}`} compact onSelect={() => toggle(key, setShowAll)}>
                    <Text color={theme.accent}>{allLines ? t('show-less') : t('show-more')}</Text>
                  </MouseArea>
                ) : null}
              </>
            ) : null}
          </Box>
        );
      })}
      <Text color={theme.faint}>{t('diff-navigation')}</Text>
    </Box>
  );
}
