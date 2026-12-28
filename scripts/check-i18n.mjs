import fs from 'node:fs';
import path from 'node:path';
import { messages } from '../src/i18n.ts';

const files = ['src/tui.tsx', 'src/tui-components.tsx', 'src/tui-form.ts', 'src/tui-review.tsx', 'src/tui-source.tsx', 'src/tui-config.tsx', 'src/tui-done.tsx', 'src/tui-actions.tsx', 'src/tui-help.tsx', 'src/tui-ui.tsx'];
const ids = new Set(Object.keys(messages));
const english = new Map();
const errors = [];
for (const [id, [en, zh]] of Object.entries(messages)) {
  if (!en.trim() || !zh.trim()) errors.push(`${id}: empty translation`);
  if (english.has(en) && english.get(en) !== zh) errors.push(`${id}: conflicting translation for ${en}`);
  english.set(en, zh);
}
for (const file of files) {
  const source = fs.readFileSync(path.resolve(file), 'utf8');
  for (const match of source.matchAll(/\bt\('([^']+)'\)/g)) {
    if (!ids.has(match[1])) errors.push(`${file}: unknown message ID ${match[1]}`);
  }
  for (const match of source.matchAll(/\btr\('((?:\\.|[^'\\])*)'/g)) {
    errors.push(`${file}: unmigrated static message ${match[1]}`);
  }
}
if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`i18n check passed: ${ids.size} messages, ${files.length} files.`);
}
