import { describe, expect, it } from 'vitest';
import { matchLocale } from '../locales';

describe('matchLocale', () => {
  it('maps primary subtags to a translated locale', () => {
    expect(matchLocale('de-AT')).toBe('de');
    expect(matchLocale('es-MX')).toBe('es');
    expect(matchLocale('sl')).toBe('sl');
  });

  it('falls back to English for untranslated languages', () => {
    expect(matchLocale('fr-FR')).toBe('en');
    expect(matchLocale('ja-JP')).toBe('en');
  });

  it('sends Simplified Chinese systems to zh-CN', () => {
    for (const tag of ['zh', 'zh-CN', 'zh-cn', 'zh_CN', 'zh-SG', 'zh-Hans', 'zh-Hans-CN']) {
      expect(matchLocale(tag)).toBe('zh-CN');
    }
  });

  it('keeps Traditional Chinese systems on English, not Simplified', () => {
    for (const tag of ['zh-TW', 'zh-HK', 'zh-MO', 'zh-Hant', 'zh-Hant-TW', 'zh-Hant-HK']) {
      expect(matchLocale(tag)).toBe('en');
    }
  });
});
