import { describe, expect, it } from 'vitest';
import { countWords, countWordsFallback } from '../wordCount';

describe.each([
  ['countWords', countWords],
  ['countWordsFallback', countWordsFallback],
])('%s', (_name, count) => {
  it('counts English words', () => {
    expect(count('Hello world, this is Kova.')).toBe(5);
  });

  it('keeps accented words whole', () => {
    expect(count('Präsentation über Diapozitiv čas')).toBe(4);
  });

  it('keeps contractions whole', () => {
    expect(count("doesn't won’t")).toBe(2);
  });

  it('counts Chinese text, which has no spaces', () => {
    const n = count('欢迎使用演示文稿');
    expect(n).toBeGreaterThanOrEqual(3);
    expect(n).toBeLessThanOrEqual(8);
  });

  it('ignores punctuation and Markdown syntax', () => {
    expect(count('# — * - |')).toBe(0);
  });
});
