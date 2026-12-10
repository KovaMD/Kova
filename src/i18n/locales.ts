import type { DeepPartial, Messages } from './types';
import de from './locales/de';
import es from './locales/es';
import sl from './locales/sl';
import zhCN from './locales/zh-CN';

export interface LocaleDef {
  code: string;
  label: string;
  messages: DeepPartial<Messages> | null; // null = English, no override tree needed
}

// Registering a community locale = add one entry here, importing its
// translation tree from './locales/<code>'. See .github/TRANSLATING.md.
export const LOCALES: LocaleDef[] = [
  { code: 'en', label: 'English', messages: null },
  { code: 'de', label: 'Deutsch', messages: de },
  { code: 'es', label: 'Español', messages: es },
  { code: 'sl', label: 'Slovenščina', messages: sl },
  { code: 'zh-CN', label: '简体中文', messages: zhCN },
];

export const UI_LOCALE_OPTIONS: { code: string; label: string }[] = [
  { code: 'auto', label: 'System default' },
  ...LOCALES.map(({ code, label }) => ({ code, label })),
];

const SUPPORTED_CODES = new Set(LOCALES.map((l) => l.code));

// Chinese can't be resolved by primary subtag alone: "zh" covers both
// Simplified (mainland China, Singapore) and Traditional (Taiwan, Hong Kong,
// Macau) script, and a Traditional reader shouldn't be handed Simplified text
// just because both start with "zh". Until a Traditional locale exists, those
// systems stay on English.
function resolveChinese(tag: string): string | null {
  const parts = tag.toLowerCase().split(/[-_]/);
  if (parts.includes('hant') || ['tw', 'hk', 'mo'].some((r) => parts.includes(r))) {
    return SUPPORTED_CODES.has('zh-TW') ? 'zh-TW' : null;
  }
  return SUPPORTED_CODES.has('zh-CN') ? 'zh-CN' : null;
}

export function matchLocale(tag: string): string {
  const lower = tag.toLowerCase();
  const exact = LOCALES.find((l) => l.code.toLowerCase() === lower);
  if (exact) return exact.code;
  const primary = lower.split(/[-_]/)[0];
  if (primary === 'zh') return resolveChinese(lower) ?? 'en';
  return SUPPORTED_CODES.has(primary) ? primary : 'en';
}

export function detectOsLocale(): string {
  return matchLocale(typeof navigator !== 'undefined' ? navigator.language : 'en-US');
}

// Resolves the app's locale setting to a BCP-47 tag for Intl APIs (date/number
// formatting), as opposed to detectOsLocale() which resolves to one of our
// translated UI languages. This one keeps the OS's region subtag (e.g.
// "en-GB" vs "en-US") since that's what determines date order/separators —
// info detectOsLocale() throws away.
export function resolveIntlLocale(locale: string): string {
  if (locale === 'auto') {
    return typeof navigator !== 'undefined' ? navigator.language : 'en-US';
  }
  return locale;
}

export function getLocaleMessages(code: string): DeepPartial<Messages> | null {
  return LOCALES.find((l) => l.code === code)?.messages ?? null;
}
