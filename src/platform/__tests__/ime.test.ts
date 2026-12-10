// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { isImeComposing } from '../ime';

describe('isImeComposing', () => {
  it('is false for a plain Enter', () => {
    expect(isImeComposing(new KeyboardEvent('keydown', { key: 'Enter' }))).toBe(false);
  });

  it('is true while composing', () => {
    expect(isImeComposing(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true }))).toBe(true);
  });

  it('is true for the WebKit commit keydown (keyCode 229, isComposing false)', () => {
    expect(isImeComposing(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229 }))).toBe(true);
  });

  it('reads the native event of a React synthetic event', () => {
    const nativeEvent = new KeyboardEvent('keydown', { key: 'Enter', isComposing: true });
    expect(isImeComposing({ nativeEvent })).toBe(true);
  });
});
