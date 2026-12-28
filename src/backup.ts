import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { atomicWriteBuffer, atomicWriteText, expandHome } from './util.js';

const backupEntrySchema = z.object({
  path: z.string().min(1),
  stored: z.string().min(1),
  existed: z.boolean(),
});
const backupSchema = z.object({
  id: z.string().min(1),
  createdAt: z.string().min(1),
  files: z.array(backupEntrySchema),
});

export type BackupManifest = z.infer<typeof backupSchema>;

function backupRoot(): string {
  return process.env.OH_MY_CLI_BACKUP_DIR ? expandHome(process.env.OH_MY_CLI_BACKUP_DIR) : path.join(os.homedir(), '.oh-my-cli', 'backups');
}

function manifestPath(id: string): string {
  if (!/^[A-Za-z0-9-]+$/.test(id)) throw new Error(`Invalid backup ID: ${id}`);
  return path.join(backupRoot(), id, 'manifest.json');
}

function ensurePrivateDirectory(directory: string): void {
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  if (process.platform !== 'win32') fs.chmodSync(directory, 0o700);
}

function ensurePrivateFile(filePath: string): void {
  if (process.platform !== 'win32') fs.chmodSync(filePath, 0o600);
}

function retentionCount(): number {
  const configured = Number(process.env.OH_MY_CLI_BACKUP_KEEP ?? 20);
  if (!Number.isSafeInteger(configured) || configured < 0) throw new Error('OH_MY_CLI_BACKUP_KEEP must be a non-negative integer.');
  return configured;
}

function writeManifest(manifest: BackupManifest): void {
  ensurePrivateDirectory(path.dirname(manifestPath(manifest.id)));
  atomicWriteText(manifestPath(manifest.id), `${JSON.stringify(manifest, null, 2)}\n`);
  ensurePrivateFile(manifestPath(manifest.id));
}

export function addBackupFile(manifest: BackupManifest, filePath: string): void {
  const absolutePath = path.resolve(expandHome(filePath));
  if (manifest.files.some((entry) => entry.path === absolutePath)) return;
  const existed = fs.existsSync(absolutePath);
  const stored = path.join('files', `${String(manifest.files.length).padStart(4, '0')}-${path.basename(absolutePath)}`);
  if (existed) {
    const destination = path.join(backupRoot(), manifest.id, stored);
    ensurePrivateDirectory(path.dirname(destination));
    fs.copyFileSync(absolutePath, destination);
    ensurePrivateFile(destination);
  }
  manifest.files.push({ path: absolutePath, stored, existed });
  writeManifest(manifest);
  const keep = retentionCount();
  if (keep > 0) pruneBackups(keep);
}

export function createBackup(filePaths: string[] = []): BackupManifest {
  const id = `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID().slice(0, 8)}`;
  const manifest: BackupManifest = { id, createdAt: new Date().toISOString(), files: [] };
  ensurePrivateDirectory(backupRoot());
  ensurePrivateDirectory(path.join(backupRoot(), id));
  writeManifest(manifest);
  for (const filePath of filePaths) addBackupFile(manifest, filePath);
  return manifest;
}

export function listBackups(): BackupManifest[] {
  const root = backupRoot();
  if (!fs.existsSync(root)) return [];
  const manifests: BackupManifest[] = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    try {
      const manifest = backupSchema.parse(JSON.parse(fs.readFileSync(manifestPath(entry.name), 'utf8')));
      if (manifest.id === entry.name) manifests.push(manifest);
    } catch {
      // Ignore incomplete or invalid backup directories.
    }
  }
  return manifests.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

export function restoreBackup(id: string): BackupManifest {
  const manifest = backupSchema.parse(JSON.parse(fs.readFileSync(manifestPath(id), 'utf8')));
  if (manifest.id !== id) throw new Error(`Backup manifest ID does not match ${id}.`);
  if (process.env.OH_MY_CLI_BACKUP === '1') createBackup(manifest.files.map((entry) => entry.path));
  const directory = path.join(backupRoot(), id);
  for (const entry of manifest.files) {
    const target = path.resolve(entry.path);
    if (target !== entry.path || target === path.parse(target).root || (fs.existsSync(target) && fs.statSync(target).isDirectory())) {
      throw new Error(`Backup contains an unsafe restore target: ${entry.path}`);
    }
    if (entry.existed) {
      const storedPath = path.resolve(directory, entry.stored);
      if (!storedPath.startsWith(`${path.resolve(directory)}${path.sep}`) || !fs.statSync(storedPath).isFile()) {
        throw new Error(`Backup contains an unsafe stored path: ${entry.stored}`);
      }
    }
  }
  for (const entry of [...manifest.files].reverse()) {
    if (entry.existed) {
      const storedPath = path.resolve(directory, entry.stored);
      atomicWriteBuffer(entry.path, fs.readFileSync(storedPath));
    } else {
      fs.rmSync(entry.path, { force: true });
    }
  }
  return manifest;
}

export function pruneBackups(keep: number): BackupManifest[] {
  if (!Number.isSafeInteger(keep) || keep < 0) throw new Error('Backup retention must be a non-negative integer.');
  const removed = listBackups().slice(keep);
  for (const manifest of removed) fs.rmSync(path.dirname(manifestPath(manifest.id)), { recursive: true, force: true });
  return removed;
}
