import fs from 'node:fs';
import path from 'node:path';
import type { ChangePlan, FileChange } from './types.js';
import { writeJsonFile, writeJsoncPath } from './util.js';

export function applyChangePlan(plan: ChangePlan, dryRun: boolean): void {
  const seen = new Set<string>();
  for (const change of plan.changes) {
    const key = `${change.kind}:${change.path}`;
    if (seen.has(key)) {
      throw new Error(`Change plan contains duplicate writes to ${change.path}.`);
    }
    seen.add(key);
  }

  if (dryRun) return;

  for (const change of plan.changes) {
    if (change.kind === 'json') {
      if (!fs.existsSync(change.path)) {
        fs.mkdirSync(path.dirname(change.path), { recursive: true });
      }
      writeJsonFile(change.path, change.after);
    } else if (change.kind === 'text') {
      fs.mkdirSync(path.dirname(change.path), { recursive: true });
      fs.writeFileSync(change.path, change.after, 'utf8');
    } else if (change.kind === 'jsonc-set-many') {
      for (const set of change.sets) {
        writeJsoncPath(change.path, set.setPath, set.value);
      }
    } else {
      writeJsoncPath(change.path, change.setPath, change.value);
    }
  }
}
