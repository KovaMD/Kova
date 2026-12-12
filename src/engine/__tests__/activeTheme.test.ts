import { describe, it, expect } from 'vitest';
import { BUILT_IN_THEMES, DEFAULT_THEME, type Theme } from '../theme';
import { resolveActiveTheme, type ActiveThemeInput } from '../activeTheme';

const DARK = BUILT_IN_THEMES.find((t) => t.id === 'dark')!;
const SLATE = BUILT_IN_THEMES.find((t) => t.id === 'slate')!;
const MINE: Theme = {
  ...DEFAULT_THEME,
  id: 'mine',
  name: 'Mine',
  logo: '/themes/mine/logo.png',
  colors: { ...DEFAULT_THEME.colors, primary: '#123456', callout_colors: { note: '#111111', tip: '#222222' } },
};
const CLI: Theme = { ...DEFAULT_THEME, id: 'cli:brand', name: 'Brand', colors: { ...DEFAULT_THEME.colors, primary: '#ABCDEF' } };

function resolve(input: Partial<ActiveThemeInput> = {}) {
  return resolveActiveTheme({
    frontmatter: {},
    library: [...BUILT_IN_THEMES, MINE],
    libraryLoaded: true,
    ...input,
  });
}

describe('resolveActiveTheme: base theme', () => {
  it('uses the default theme when the deck names none', () => {
    const r = resolve();
    expect(r.baseTheme).toBe(DEFAULT_THEME);
    expect(r.source).toBe('default');
    expect(r.missingThemeId).toBeNull();
  });

  it.each([[''], [42], [null], [['dark']]])('treats a non-string or empty theme: %j as none', (theme) => {
    const r = resolve({ frontmatter: { theme } });
    expect(r.baseTheme).toBe(DEFAULT_THEME);
    expect(r.source).toBe('default');
  });

  it('picks the theme the frontmatter names, built-in or installed', () => {
    expect(resolve({ frontmatter: { theme: 'dark' } }).baseTheme).toBe(DARK);
    const r = resolve({ frontmatter: { theme: 'mine' } });
    expect(r.baseTheme).toBe(MINE);
    expect(r.source).toBe('document');
  });

  it('falls back to the last good theme and reports an unknown id as missing', () => {
    const r = resolve({ frontmatter: { theme: 'da' }, fallbackId: 'slate' });
    expect(r.baseTheme).toBe(SLATE);
    expect(r.source).toBe('fallback');
    expect(r.missingThemeId).toBe('da');
  });

  it('falls back to the default when the fallback id is unknown or absent', () => {
    expect(resolve({ frontmatter: { theme: 'nowhere' } }).baseTheme).toBe(DEFAULT_THEME);
    expect(resolve({ frontmatter: { theme: 'nowhere' }, fallbackId: 'gone' }).baseTheme).toBe(DEFAULT_THEME);
  });

  it('never reports a theme missing before the library has loaded', () => {
    const r = resolve({ frontmatter: { theme: 'mine' }, library: BUILT_IN_THEMES, libraryLoaded: false, fallbackId: 'dark' });
    expect(r.baseTheme).toBe(DARK);
    expect(r.source).toBe('fallback');
    expect(r.missingThemeId).toBeNull();
  });

  it('lets a CLI --theme replace the base theme, even an unknown one', () => {
    const r = resolve({ frontmatter: { theme: 'nowhere' }, cliTheme: CLI });
    expect(r.baseTheme).toBe(CLI);
    expect(r.source).toBe('cli');
    expect(r.missingThemeId).toBeNull();
  });
});

describe('resolveActiveTheme: theme_overrides', () => {
  it('returns the base theme unchanged when there are no overrides', () => {
    const r = resolve({ frontmatter: { theme: 'dark' } });
    expect(r.overrides).toEqual({});
    expect(r.theme).toEqual(DARK);
  });

  it('merges colours, fonts, header, footer and toc key by key', () => {
    const r = resolve({
      frontmatter: {
        theme: 'dark',
        theme_overrides: {
          colors: { accent: '#FF0000' },
          fonts: { title: 'Georgia' },
          header: { text: 'Hello' },
          footer: { show: true },
          toc: { numbered: false },
        },
      },
    });
    expect(r.theme.colors).toEqual({ ...DARK.colors, accent: '#FF0000' });
    expect(r.theme.fonts).toEqual({ ...DARK.fonts, title: 'Georgia' });
    expect(r.theme.header).toEqual({ ...DARK.header, text: 'Hello' });
    expect(r.theme.footer).toEqual({ ...DARK.footer, show: true });
    expect(r.theme.toc).toEqual({ ...DARK.toc, numbered: false });
    expect(r.baseTheme).toBe(DARK);
  });

  it('merges callout_colors one key at a time, keeping the theme\'s others (#283)', () => {
    const r = resolve({ frontmatter: { theme: 'mine', theme_overrides: { colors: { callout_colors: { tip: '#333333' } } } } });
    expect(r.theme.colors.callout_colors).toEqual({ note: '#111111', tip: '#333333' });
  });

  it('applies overrides on top of a CLI theme', () => {
    const r = resolve({ cliTheme: CLI, frontmatter: { theme_overrides: { colors: { accent: '#00FF00' } } } });
    expect(r.theme.colors.primary).toBe('#ABCDEF');
    expect(r.theme.colors.accent).toBe('#00FF00');
  });

  it('sanitises the overrides before merging', () => {
    const r = resolve({ frontmatter: { theme_overrides: { colors: { accent: 'red;}body{x:y' } } } });
    expect(r.theme.colors.accent).toBe(DEFAULT_THEME.colors.accent);
  });

  it('keeps the base theme\'s logo, lets an override replace it, and null hides it', () => {
    expect(resolve({ frontmatter: { theme: 'mine' } }).theme.logo).toBe('/themes/mine/logo.png');
    expect(resolve({ frontmatter: { theme: 'mine', theme_overrides: { logo: '/deck/logo.svg' } } }).theme.logo)
      .toBe('/deck/logo.svg');
    expect(resolve({ frontmatter: { theme: 'mine', theme_overrides: { logo: null } } }).theme.logo).toBeUndefined();
  });
});
