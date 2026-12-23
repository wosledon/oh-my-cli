import type { ChangePlan, FileChange } from './types.js';
import { atomicWriteText, expandHome, writeJsonFile, writeJsoncPaths } from './util.js';

export function applyChangePlan(plan: ChangePlan, dryRun: boolean): void {
  const seen = new Set<string>();
  for (const change of plan.changes) {
    const key = expandHome(change.path);
    if (seen.has(key)) {
      throw new Error(`Change plan contains duplicate writes to ${change.path}.`);
    }
    seen.add(key);
  }

  if (dryRun) return;

  for (const change of plan.changes) {
    if (change.kind === 'json') {
      writeJsonFile(change.path, change.after);
    } else if (change.kind === 'text') {
      atomicWriteText(change.path, change.after);
    } else if (change.kind === 'jsonc-set-many') {
      writeJsoncPaths(change.path, change.sets);
    } else {
      writeJsoncPaths(change.path, [{ setPath: change.setPath, value: change.value }]);
    }
  }
}
