import fs from 'node:fs';
import { addBackupFile, createBackup, type BackupManifest } from './backup.js';
import type { ChangePlan } from './types.js';
import { atomicWriteBuffer, atomicWriteText, expandHome, writeJsonFile, writeJsoncPaths } from './util.js';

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

interface FileSnapshot {
  path: string;
  content: Buffer | null;
}

export interface ApplyBatchResult {
  plans: ChangePlan[];
  backupId?: string;
}

export function applyChangePlansWithRollback(planFactories: Array<() => ChangePlan>): ApplyBatchResult {
  const snapshots = new Map<string, FileSnapshot>();
  const applied: ChangePlan[] = [];
  let backup: BackupManifest | undefined;
  try {
    for (const createPlan of planFactories) {
      const plan = createPlan();
      for (const change of plan.changes) {
        const filePath = expandHome(change.path);
        if (!snapshots.has(filePath)) {
          snapshots.set(filePath, {
            path: filePath,
            content: fs.existsSync(filePath) ? fs.readFileSync(filePath) : null,
          });
          if (process.env.OH_MY_CLI_BACKUP === '1') {
            backup ??= createBackup();
            addBackupFile(backup, filePath);
          }
        }
      }
      applyChangePlan(plan, false);
      applied.push(plan);
    }
    return { plans: applied, ...(backup ? { backupId: backup.id } : {}) };
  } catch (error) {
    rollbackSnapshots(snapshots, error);
  }
}

function rollbackSnapshots(snapshots: Map<string, FileSnapshot>, error: unknown): never {
  const rollbackErrors: string[] = [];
  for (const snapshot of Array.from(snapshots.values()).reverse()) {
    try {
      if (snapshot.content === null) fs.rmSync(snapshot.path, { force: true });
      else atomicWriteBuffer(snapshot.path, snapshot.content);
    } catch (rollbackError) {
      rollbackErrors.push(`${snapshot.path}: ${rollbackError instanceof Error ? rollbackError.message : String(rollbackError)}`);
    }
  }
  const message = error instanceof Error ? error.message : String(error);
  if (rollbackErrors.length > 0) {
    throw new Error(`${message} Rollback failed: ${rollbackErrors.join('; ')}`, { cause: error });
  }
  throw new Error(`${message} All changes from this batch were rolled back.`, { cause: error });
}

export async function applyChangePlansWithRollbackAsync(
  planFactories: Array<() => ChangePlan>,
  onProgress?: (completed: number, total: number) => void,
): Promise<ApplyBatchResult> {
  const snapshots = new Map<string, FileSnapshot>();
  const applied: ChangePlan[] = [];
  let backup: BackupManifest | undefined;
  try {
    for (const createPlan of planFactories) {
      const plan = createPlan();
      for (const change of plan.changes) {
        const filePath = expandHome(change.path);
        if (!snapshots.has(filePath)) {
          snapshots.set(filePath, {
            path: filePath,
            content: fs.existsSync(filePath) ? fs.readFileSync(filePath) : null,
          });
          if (process.env.OH_MY_CLI_BACKUP === '1') {
            backup ??= createBackup();
            addBackupFile(backup, filePath);
          }
        }
      }
      applyChangePlan(plan, false);
      applied.push(plan);
      onProgress?.(applied.length, planFactories.length);
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
    return { plans: applied, ...(backup ? { backupId: backup.id } : {}) };
  } catch (error) {
    rollbackSnapshots(snapshots, error);
  }
}
