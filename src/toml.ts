import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parse } from 'smol-toml';

export interface TomlDocument {
  raw: string;
  data: Record<string, unknown>;
}

export function readTomlFile(filePath: string, createMissing = false): TomlDocument {
  if (!existsSync(filePath)) {
    if (!createMissing) throw new Error(`TOML file not found: ${filePath}`);
    return { raw: '', data: {} };
  }
  const raw = readFileSync(filePath, 'utf8');
  return { raw, data: parse(raw) as Record<string, unknown> };
}

export function quoteTomlKey(key: string): string {
  return /^[A-Za-z0-9_-]+$/.test(key) ? key : JSON.stringify(key);
}

export function formatTomlValue(value: unknown): string {
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'boolean' || typeof value === 'number') return String(value);
  if (Array.isArray(value)) return `[${value.map(formatTomlValue).join(', ')}]`;
  throw new Error(`Unsupported TOML value: ${JSON.stringify(value)}`);
}

function sectionRange(raw: string, table: string): { start: number; end: number; header: number } | undefined {
  const lines = raw.split('\n');
  const headerIndex = lines.findIndex((line) => line.trim() === `[${table}]`);
  if (headerIndex < 0) return undefined;
  let end = lines.length;
  for (let index = headerIndex + 1; index < lines.length; index += 1) {
    if (/^\s*\[/.test(lines[index]!)) {
      end = index;
      break;
    }
  }
  return { start: headerIndex, end, header: headerIndex };
}

export function setTopLevelToml(raw: string, key: string, value: unknown): string {
  const line = `${key} = ${formatTomlValue(value)}`;
  const pattern = new RegExp(`^\\s*${key}\\s*=.*$`, 'm');
  if (pattern.test(raw)) {
    return raw.replace(pattern, line);
  }
  return raw.length > 0 ? `${line}\n${raw}` : line;
}

export function removeTopLevelToml(raw: string, key: string): string {
  return raw.replace(new RegExp(`^\\s*${key}\\s*=.*\\n?`, 'm'), '');
}

export function setTableToml(raw: string, table: string, key: string, value: unknown): string {
  const range = sectionRange(raw, table);
  const line = `${key} = ${formatTomlValue(value)}`;
  if (!range) {
    const suffix = raw.length > 0 && !raw.endsWith('\n') ? '\n' : raw;
    return `${suffix}\n[${table}]\n${line}\n`;
  }
  const lines = raw.split('\n');
  const pattern = new RegExp(`^\\s*${key}\\s*=.*$`);
  const keyIndex = lines.findIndex((line, index) => index > range.header && index < range.end && pattern.test(line));
  if (keyIndex >= 0) {
    lines[keyIndex] = line;
  } else {
    lines.splice(range.header + 1, 0, line);
  }
  return lines.join('\n');
}

export function removeTableTomlKey(raw: string, table: string, key: string): string {
  const range = sectionRange(raw, table);
  if (!range) return raw;
  const lines = raw.split('\n');
  const pattern = new RegExp(`^\\s*${key}\\s*=.*$`);
  for (let index = range.header + 1; index < range.end; index += 1) {
    if (pattern.test(lines[index]!)) {
      lines.splice(index, 1);
      return lines.join('\n');
    }
  }
  return raw;
}

export function removeTableToml(raw: string, table: string): string {
  const range = sectionRange(raw, table);
  if (!range) return raw;
  const lines = raw.split('\n');
  lines.splice(range.start, range.end - range.start);
  return lines.join('\n').replace(/\n{3,}/g, '\n\n');
}

export function writeTomlFile(filePath: string, raw: string): void {
  mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileSync(filePath, raw, 'utf8');
}
