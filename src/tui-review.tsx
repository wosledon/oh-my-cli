import fs from 'node:fs';
import React from 'react';
import { applyEdits, modify } from 'jsonc-parser';
import { Box, Text } from 'ink';
import { tr } from './i18n.js';
import { useTheme } from './tui-ui.js';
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
  if (start === left.length && start === right.length) return [{ kind: ' ', text: tr('(no content changes)', '（内容无变化）') }];
  const lines: DiffLine[] = [];
  for (let index = Math.max(0, start - 2); index < start; index += 1) lines.push({ kind: ' ', text: left[index]! });
  for (let index = start; index < leftEnd; index += 1) lines.push({ kind: '-', text: left[index]! });
  for (let index = start; index < rightEnd; index += 1) lines.push({ kind: '+', text: right[index]! });
  for (let index = leftEnd; index < Math.min(left.length, leftEnd + 2); index += 1) lines.push({ kind: ' ', text: left[index]! });
  return lines.slice(0, 80);
}

export function ReviewChanges({ plans }: { plans: ChangePlan[] }): React.ReactElement | null {
  const theme = useTheme();
  const changes = plans.flatMap((plan) => plan.changes.map((change) => ({ selector: plan.selector, change })));
  if (changes.length === 0) return null;
  return (
    <Box flexDirection="column" marginTop={1}>
      <Text color={theme.muted} bold>
        {tr('Planned file changes (redacted)', '计划文件变更（已脱敏）')}
      </Text>
      {changes.map(({ selector, change }, index) => {
        const { before, after } = changeContent(change);
        return (
          <Box key={`${selector ?? 'change'}-${change.path}-${index}`} flexDirection="column" marginTop={1}>
            <Text color={theme.accent}>
              {compactPath(change.path)}
              {selector ? ` · ${selector}` : ''}
            </Text>
            {diffLines(before, after).map((line, lineIndex) => (
              <Text key={lineIndex} color={line.kind === '+' ? theme.green : line.kind === '-' ? theme.red : theme.faint}>
                {line.kind} {line.text}
              </Text>
            ))}
          </Box>
        );
      })}
    </Box>
  );
}
