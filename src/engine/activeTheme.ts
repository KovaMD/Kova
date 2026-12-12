// The Active theme: what a deck actually renders with. One pure function
// decides it from the document's frontmatter, the Theme library and any
// CLI --theme, so the main window, the exporters and the tests share one
// answer instead of each merging overrides on their own. See GLOSSARY.md.
import { DEFAULT_THEME, sanitiseThemeOverrides, type Theme, type ThemeOverrides } from './theme';

/** Where the base theme came from. */
export type BaseThemeSource =
  /** A CLI --theme, which replaces the deck's own `theme:` for the session. */
  | 'cli'
  /** The theme the frontmatter's `theme:` names. */
  | 'document'
  /** The deck names no theme, so the built-in default applies. */
  | 'default'
  /** `theme:` names a theme the library doesn't have (yet): `fallbackId` stands in. */
  | 'fallback';

export interface ActiveThemeInput {
  /** The deck's frontmatter: only `theme:` and `theme_overrides:` are read, both raw. */
  frontmatter: { theme?: unknown; theme_overrides?: unknown };
  /** The Theme library: built-ins plus installed themes. */
  library: readonly Theme[];
  /**
   * False until the installed themes have been read from disk. Until then an
   * unknown `theme:` may just not be loaded yet, so it is never reported missing.
   */
  libraryLoaded: boolean;
  /** A CLI --theme. Wins over the frontmatter's `theme:`; overrides still apply. */
  cliTheme?: Theme | null;
  /**
   * The base theme to keep while `theme:` names an unknown id, typically the
   * last one that resolved, so a half-typed `theme: da` doesn't flash another
   * theme. Unknown or absent: the built-in default.
   */
  fallbackId?: string | null;
}

export interface ActiveTheme {
  /** The selected theme before the deck's own overrides. */
  baseTheme: Theme;
  /** The deck's sanitised `theme_overrides:`. */
  overrides: ThemeOverrides;
  /** baseTheme with the overrides merged in. `logo` is still a raw path or URL. */
  theme: Theme;
  source: BaseThemeSource;
  /** The unknown id `theme:` names, once the library has loaded; otherwise null. */
  missingThemeId: string | null;
}

export function resolveActiveTheme({
  frontmatter,
  library,
  libraryLoaded,
  cliTheme,
  fallbackId,
}: ActiveThemeInput): ActiveTheme {
  const overrides = sanitiseThemeOverrides(asRecord(frontmatter.theme_overrides));
  const { baseTheme, source, missingThemeId } = pickBase(frontmatter.theme, library, libraryLoaded, cliTheme, fallbackId);
  return { baseTheme, overrides, theme: applyOverrides(baseTheme, overrides), source, missingThemeId };
}

function pickBase(
  rawId: unknown,
  library: readonly Theme[],
  libraryLoaded: boolean,
  cliTheme: Theme | null | undefined,
  fallbackId: string | null | undefined,
): Pick<ActiveTheme, 'baseTheme' | 'source' | 'missingThemeId'> {
  if (cliTheme) return { baseTheme: cliTheme, source: 'cli', missingThemeId: null };
  if (typeof rawId !== 'string' || rawId === '') {
    return { baseTheme: DEFAULT_THEME, source: 'default', missingThemeId: null };
  }
  const found = library.find((t) => t.id === rawId);
  if (found) return { baseTheme: found, source: 'document', missingThemeId: null };
  const fallback = (fallbackId && library.find((t) => t.id === fallbackId)) || DEFAULT_THEME;
  return { baseTheme: fallback, source: 'fallback', missingThemeId: libraryLoaded ? rawId : null };
}

function applyOverrides(base: Theme, overrides: ThemeOverrides): Theme {
  if (Object.keys(overrides).length === 0) return base;
  return {
    ...base,
    ...overrides,
    // An explicit override wins, `null` hides the logo, absent keeps the base's.
    logo: 'logo' in overrides ? overrides.logo ?? undefined : base.logo,
    colors: {
      ...base.colors,
      ...(overrides.colors ?? {}),
      // Nested, so frontmatter can override one callout key and keep the
      // theme's others (issue #283).
      ...(overrides.colors?.callout_colors
        ? { callout_colors: { ...base.colors.callout_colors, ...overrides.colors.callout_colors } }
        : {}),
    },
    fonts: { ...base.fonts, ...(overrides.fonts ?? {}) },
    header: { ...base.header, ...(overrides.header ?? {}) },
    footer: { ...base.footer, ...(overrides.footer ?? {}) },
    toc: { ...base.toc, ...(overrides.toc ?? {}) },
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}
