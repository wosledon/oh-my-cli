import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, test } from 'node:test';
import { createBackup, listBackups, pruneBackups, restoreBackup } from '../src/backup.js';
import { applyChangePlansWithRollback } from '../src/change.js';
import type { ChangePlan } from '../src/types.js';

const directories: string[] = [];
const previousBackupDir = process.env.OH_MY_CLI_BACKUP_DIR;
const previousBackup = process.env.OH_MY_CLI_BACKUP;
const previousBackupKeep = process.env.OH_MY_CLI_BACKUP_KEEP;

function tempDir(): string {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'oh-my-cli-backup-'));
  directories.push(directory);
  process.env.OH_MY_CLI_BACKUP_DIR = path.join(directory, 'backups');
  delete process.env.OH_MY_CLI_BACKUP_KEEP;
  return directory;
}

afterEach(() => {
  for (const directory of directories.splice(0)) fs.rmSync(directory, { recursive: true, force: true });
  if (previousBackupDir === undefined) delete process.env.OH_MY_CLI_BACKUP_DIR;
  else process.env.OH_MY_CLI_BACKUP_DIR = previousBackupDir;
  if (previousBackup === undefined) delete process.env.OH_MY_CLI_BACKUP;
  else process.env.OH_MY_CLI_BACKUP = previousBackup;
  if (previousBackupKeep === undefined) delete process.env.OH_MY_CLI_BACKUP_KEEP;
  else process.env.OH_MY_CLI_BACKUP_KEEP = previousBackupKeep;
});

test('backup restores existing files and removes files created later', () => {
  const directory = tempDir();
  const existing = path.join(directory, 'existing.json');
  const missing = path.join(directory, 'missing.json');
  fs.writeFileSync(existing, 'original\n', 'utf8');
  const manifest = createBackup([existing, missing]);
  fs.writeFileSync(existing, 'changed\n', 'utf8');
  fs.writeFileSync(missing, 'created\n', 'utf8');

  assert.equal(listBackups().length, 1);
  restoreBackup(manifest.id);
  assert.equal(fs.readFileSync(existing, 'utf8'), 'original\n');
  assert.equal(fs.existsSync(missing), false);
});

test('backup files are private and old backups can be pruned', () => {
  const directory = tempDir();
  const file = path.join(directory, 'config.json');
  fs.writeFileSync(file, 'secret\n', 'utf8');
  const first = createBackup([file]);
  createBackup([file]);
  assert.equal(listBackups().length, 2);
  if (process.platform !== 'win32') {
    assert.equal(fs.statSync(path.join(directory, 'backups', first.id)).mode & 0o777, 0o700);
    assert.equal(fs.statSync(path.join(directory, 'backups', first.id, first.files[0]!.stored)).mode & 0o777, 0o600);
    assert.equal(fs.statSync(path.join(directory, 'backups', first.id, 'manifest.json')).mode & 0o777, 0o600);
  }
  assert.equal(pruneBackups(1).length, 1);
  assert.equal(listBackups().length, 1);
});

test('restore rejects unsafe manifest targets before writing', () => {
  const directory = tempDir();
  const file = path.join(directory, 'config.json');
  fs.writeFileSync(file, 'original\n', 'utf8');
  const manifest = createBackup([file]);
  const manifestPath = path.join(directory, 'backups', manifest.id, 'manifest.json');
  const tampered = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as typeof manifest;
  tampered.files[0]!.path = path.parse(directory).root;
  fs.writeFileSync(manifestPath, JSON.stringify(tampered), 'utf8');
  assert.throws(() => restoreBackup(manifest.id), /unsafe restore target/);
  assert.equal(fs.readFileSync(file, 'utf8'), 'original\n');
});

test('write operations create an automatic backup when enabled', () => {
  const directory = tempDir();
  process.env.OH_MY_CLI_BACKUP = '1';
  const file = path.join(directory, 'config.json');
  fs.writeFileSync(file, 'original\n', 'utf8');
  const plan: ChangePlan = {
    target: 'copilot',
    action: 'add',
    warnings: [],
    changes: [{ kind: 'json', path: file, after: { changed: true } }],
  };
  const result = applyChangePlansWithRollback([() => plan]);
  assert.ok(result.backupId);
  const backups = listBackups();
  assert.equal(backups.length, 1);
  restoreBackup(backups[0]!.id);
  assert.equal(fs.readFileSync(file, 'utf8'), 'original\n');
});
