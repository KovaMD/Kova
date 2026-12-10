import { describe, expect, it } from 'vitest';
import en from '../en';
import { LOCALES } from '../locales';

type Leaf = string | Record<string, string>;

function isPlural(v: unknown): v is Record<string, string> {
  return typeof v === 'object' && v !== null && 'other' in v;
}

function flatten(tree: unknown, prefix = ''): Record<string, Leaf> {
  const out: Record<string, Leaf> = {};
  for (const [k, v] of Object.entries(tree as Record<string, unknown>)) {
    if (typeof v === 'string' || isPlural(v)) out[prefix + k] = v as Leaf;
    else Object.assign(out, flatten(v, `${prefix}${k}.`));
  }
  return out;
}

const tokens = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
const tokensOf = (v: Leaf) => (typeof v === 'string' ? tokens(v) : tokens(v.other));

const enFlat = flatten(en);

describe.each(LOCALES.filter((l) => l.messages).map((l) => [l.code, l.messages] as const))(
  'locale %s',
  (_code, messages) => {
    const flat = flatten(messages);

    it('only uses keys that exist in en.ts', () => {
      expect(Object.keys(flat).filter((k) => !(k in enFlat))).toEqual([]);
    });

    it('keeps every {{placeholder}} token from en.ts', () => {
      const broken = Object.entries(flat)
        .filter(([k]) => k in enFlat)
        .filter(([k, v]) => {
          const want = tokensOf(enFlat[k]).join(',');
          const forms = typeof v === 'string' ? [v] : Object.values(v);
          return forms.some((f) => tokens(f).join(',') !== want);
        })
        .map(([k]) => k);
      expect(broken).toEqual([]);
    });

    it('gives every plural message an `other` form', () => {
      const missing = Object.entries(flat)
        .filter(([k, v]) => isPlural(enFlat[k]) && (typeof v === 'string' || !v.other))
        .map(([k]) => k);
      expect(missing).toEqual([]);
    });
  },
);
