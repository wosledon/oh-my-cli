export interface MouseAreaMetrics {
  x: number;
  y: number;
  width: number;
  height: number;
  onSelect: () => void;
}

import { readPreferences } from './preferences.js';

export type ThemeName = 'dark' | 'light' | 'high-contrast' | 'none';
export type Theme = Record<
  | 'bg'
  | 'surface'
  | 'surfaceRaised'
  | 'border'
  | 'text'
  | 'muted'
  | 'faint'
  | 'accent'
  | 'accentSoft'
  | 'blue'
  | 'yellow'
  | 'red'
  | 'green',
  string | undefined
>;

const dark: Theme = {
  bg: '#0b0f14',
  surface: '#111821',
  surfaceRaised: '#151e29',
  border: '#263241',
  text: '#e6edf3',
  muted: '#8b98a9',
  faint: '#556273',
  accent: '#5eead4',
  accentSoft: '#10302b',
  blue: '#79c0ff',
  yellow: '#d29922',
  red: '#f85149',
  green: '#56d364',
};

const light: Theme = {
  bg: '#f6f8fa',
  surface: '#ffffff',
  surfaceRaised: '#eef2f6',
  border: '#d0d7de',
  text: '#1f2328',
  muted: '#57606a',
  faint: '#6e7781',
  accent: '#0969da',
  accentSoft: '#ddf4ff',
  blue: '#0969da',
  yellow: '#9a6700',
  red: '#cf222e',
  green: '#1a7f37',
};

const highContrast: Theme = {
  bg: '#000000',
  surface: '#000000',
  surfaceRaised: '#111111',
  border: '#ffffff',
  text: '#ffffff',
  muted: '#ffffff',
  faint: '#ffff00',
  accent: '#00ffff',
  accentSoft: '#003333',
  blue: '#00ffff',
  yellow: '#ffff00',
  red: '#ff6666',
  green: '#00ff00',
};

const noColor: Theme = {
  bg: undefined,
  surface: undefined,
  surfaceRaised: undefined,
  border: undefined,
  text: undefined,
  muted: undefined,
  faint: undefined,
  accent: undefined,
  accentSoft: undefined,
  blue: undefined,
  yellow: undefined,
  red: undefined,
  green: undefined,
};

export function resolveThemeName(): ThemeName {
  if (process.env.NO_COLOR !== undefined) return 'none';
  const configured = process.env.OH_MY_CLI_THEME;
  if (configured === 'dark' || configured === 'light' || configured === 'high-contrast' || configured === 'none') return configured;
  const preferred = readPreferences().theme;
  return preferred === 'dark' || preferred === 'light' || preferred === 'high-contrast' || preferred === 'none' ? preferred : 'dark';
}

export function createTheme(name = resolveThemeName()): Theme {
  if (name === 'light') return light;
  if (name === 'high-contrast') return highContrast;
  if (name === 'none') return noColor;
  return dark;
}

export const theme = dark;
