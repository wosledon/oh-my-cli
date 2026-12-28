import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse, modify, applyEdits, type ParseError } from 'jsonc-parser';
import { fail, OhMyCliError } from './errors.js';

export function expandHome(filePath: string): string {
  if (filePath === '~') return os.homedir();
  if (filePath.startsWith('~/') || filePath.startsWith('~\\')) {
    return path.join(os.homedir(), filePath.slice(2));
  }
  return filePath;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function readJsonFile(filePath: string, options: { createMissing?: boolean; jsonc?: boolean } = {}): Record<string, unknown> {
  const absolutePath = expandHome(filePath);
  let text: string;
  try {
    text = fs.readFileSync(absolutePath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT' && options.createMissing) {
      return {};
    }
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      fail('config_not_found', `Configuration file not found: ${absolutePath}`);
    }
    throw error;
  }

  if (options.jsonc) {
    const errors: ParseError[] = [];
    const value = parse(text, errors, { allowTrailingComma: false });
    if (errors.length > 0) {
      fail('invalid_json', `Invalid JSONC in ${absolutePath}: ${JSON.stringify(errors[0])}`);
    }
    if (!isRecord(value)) {
      fail('invalid_json', `Configuration root must be an object: ${absolutePath}`);
    }
    return value;
  }

  try {
    const value: unknown = JSON.parse(text);
    if (!isRecord(value)) {
      fail('invalid_json', `Configuration root must be an object: ${absolutePath}`);
    }
    return value;
  } catch (error) {
    if (error instanceof OhMyCliError) throw error;
    fail('invalid_json', `Invalid JSON in ${absolutePath}: ${(error as Error).message}`);
  }
}

export function atomicWriteBuffer(filePath: string, content: Buffer): void {
  const absolutePath = expandHome(filePath);
  const directory = path.dirname(absolutePath);
  fs.mkdirSync(directory, { recursive: true });
  const tempPath = path.join(directory, `.${path.basename(absolutePath)}.${process.pid}.${Math.random().toString(16).slice(2)}.tmp`);
  const mode = fs.existsSync(absolutePath) ? fs.statSync(absolutePath).mode & 0o777 : 0o600;
  try {
    fs.writeFileSync(tempPath, content, { mode });
    fs.renameSync(tempPath, absolutePath);
  } catch (error) {
    try {
      fs.rmSync(tempPath, { force: true });
    } catch {
      // Preserve the original write error.
    }
    throw error;
  }
}

export function atomicWriteText(filePath: string, text: string): void {
  atomicWriteBuffer(filePath, Buffer.from(text, 'utf8'));
}

export function writeJsonFile(filePath: string, value: Record<string, unknown>): void {
  atomicWriteText(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

export function writeJsoncPath(filePath: string, setPath: Array<string | number>, value: unknown): void {
  writeJsoncPaths(filePath, [{ setPath, value }]);
}

export function writeJsoncPaths(filePath: string, sets: Array<{ setPath: Array<string | number>; value: unknown }>): void {
  const absolutePath = expandHome(filePath);
  let text = '{}';
  try {
    text = fs.readFileSync(absolutePath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }

  const formattingOptions = { insertSpaces: true, tabSize: 2 };
  let next = text;
  for (const set of sets) {
    next = applyEdits(next, modify(next, set.setPath, set.value, { formattingOptions }));
  }
  atomicWriteText(absolutePath, next.endsWith('\n') ? next : `${next}\n`);
}

export function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!slug) throw new Error(`Cannot derive a valid identifier from "${value}".`);
  return slug;
}

export function parsePositiveInt(value: string | undefined, flag: string): number | undefined {
  if (value === undefined) return undefined;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    fail('invalid_number', `${flag} must be a positive integer.`);
  }
  return parsed;
}

export function parseBoolean(value: string | undefined, flag: string): boolean | undefined {
  if (value === undefined) return undefined;
  if (value === 'true') return true;
  if (value === 'false') return false;
  fail('invalid_boolean', `${flag} must be "true" or "false".`);
}

export function validateEnvName(value: string): string {
  if (!/^[A-Z_][A-Z0-9_]*$/.test(value)) {
    fail('invalid_env_name', 'Environment variable names must match [A-Z_][A-Z0-9_]*.');
  }
  return value;
}

export function validateHttpUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    fail('invalid_url', `Invalid URL: ${value}`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    fail('invalid_url', 'Base URL must use http:// or https://.');
  }
  return url.toString().replace(/\/$/, '');
}

export function defaultApiKeyEnvName(providerId: string): string {
  const suffix = slugify(providerId).replace(/-/g, '_').toUpperCase();
  return `OMC_${suffix || 'CUSTOM'}_API_KEY`;
}

export function envNameFromCommand(command: string): string | undefined {
  const match = command.match(/GetEnvironmentVariable\('([^']+)'\)/) ?? command.match(/printenv\s+([A-Za-z_][A-Za-z0-9_]*)/);
  return match?.[1];
}

export function credentialLabel(credential: { kind: 'inline' | 'env' | 'none'; envName?: string }): string {
  if (credential.kind === 'inline') return 'inline secret (stored in config)';
  if (credential.kind === 'env' && credential.envName) return `environment variable ${credential.envName}`;
  return 'none';
}

export function redactValue(value: unknown, key = ''): unknown {
  if (isSecretKey(key)) {
    if (typeof value === 'string') return value ? '<redacted>' : '';
    return '<redacted>';
  }
  if (Array.isArray(value)) return value.map((entry) => redactValue(entry));
  if (isRecord(value)) {
    return Object.fromEntries(Object.entries(value).map(([entryKey, entryValue]) => [entryKey, redactValue(entryValue, entryKey)]));
  }
  return value;
}

const SECRET_KEY_PATTERN = /api[-_]?key|bearer|secret|password|passphrase|authorization|credential|token/i;
const NON_SECRET_TOKEN_KEY = /^max([_-]?(input|output|prompt|contextwindow))?[_-]?tokens$/i;

function isSecretKey(key: string): boolean {
  return SECRET_KEY_PATTERN.test(key) && !NON_SECRET_TOKEN_KEY.test(key);
}

export function redactText(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => {
      const match = /^(\s*(?:"([^"]+)"|([A-Za-z0-9_.-]+))\s*=\s*)(.*)$/.exec(line);
      if (!match) return line;
      const key = match[2] ?? match[3] ?? '';
      if (!isSecretKey(key)) return line;
      const rest = match[4] ?? '';
      const comment = /\s+#.*$/.exec(rest)?.[0] ?? '';
      return `${match[1]}"<redacted>"${comment}`;
    })
    .join('\n');
}
