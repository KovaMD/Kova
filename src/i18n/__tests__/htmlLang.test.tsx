// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { I18nProvider } from '../context';

describe('I18nProvider', () => {
  it('sets <html lang> to the UI locale so CJK text gets the right glyphs', () => {
    const { rerender } = render(<I18nProvider locale="zh-CN"><span /></I18nProvider>);
    expect(document.documentElement.lang).toBe('zh-CN');
    rerender(<I18nProvider locale="de"><span /></I18nProvider>);
    expect(document.documentElement.lang).toBe('de');
  });
});
