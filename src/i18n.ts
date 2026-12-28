export type Locale = 'en' | 'zh';

export function currentLocale(): Locale {
  const configured = process.env.OH_MY_CLI_LANG?.toLowerCase();
  if (configured === 'zh' || configured === 'en') return configured;
  const environment = process.env.LC_ALL ?? process.env.LC_MESSAGES ?? process.env.LANG ?? '';
  return environment.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

export function tr(english: string, chinese: string): string {
  return currentLocale() === 'zh' ? chinese : english;
}
