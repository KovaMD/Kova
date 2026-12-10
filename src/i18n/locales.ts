import type { DeepPartial, Messages } from './types';
import de from './locales/de';
import es from './locales/es';
import sl from './locales/sl';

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
];

export const UI_LOCALE_OPTIONS: { code: string; label: string }[] = [
  { code: 'auto', label: 'System default' },
  ...LOCALES.map(({ code, label }) => ({ code, label })),
];

const SUPPORTED_CODES = new Set(LOCALES.map((l) => l.code));

export function detectOsLocale(): string {
  const osLang = typeof navigator !== 'undefined' ? navigator.language : 'en-US';
  const primary = osLang.split('-')[0].toLowerCase();
  return SUPPORTED_CODES.has(primary) ? primary : 'en';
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
