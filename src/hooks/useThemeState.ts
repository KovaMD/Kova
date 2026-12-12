import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import * as ipc from '../platform/ipc';
import {
  BUILT_IN_THEMES,
  DEFAULT_THEME,
  resolveCustomThemeLibrary,
  type Theme,
  type ThemeOverrides,
  type ThemeParseResult,
} from '../engine/theme';
import { resolveActiveTheme } from '../engine/activeTheme';
import { imageMime } from '../engine/export/imageMime';
import { useThemeFonts } from './useThemeFonts';
import { bestEffort } from '../platform/bestEffort';

/**
 * How long `theme:` must name the same unknown theme before the
 * MissingThemeBanner appears, so typing `theme: dark` by hand doesn't flash
 * the banner (and fetch the theme registry) for `d`, `da` and `dar`.
 */
export const MISSING_THEME_DELAY_MS = 1500;

export interface UseThemeStateOptions {
  /** The document's frontmatter: `theme:` and `theme_overrides:` are read, both raw. */
  frontmatter: { theme?: unknown; theme_overrides?: unknown };
  /** Surfaces custom-theme parse errors and `extends:` warnings. */
  onWarn: (message: string) => void;
}

export interface UseThemeStateResult {
  /** The Theme library (built-ins, then installed themes), plus any --theme theme. */
  allThemes: Theme[];
  /** Ids of the installed (non-built-in) themes. */
  installedRemoteIds: Set<string>;
  /** Sanitised per-deck overrides from the frontmatter. */
  themeOverrides: ThemeOverrides;
  /** The selected theme before the deck's own overrides are applied. */
  baseTheme: Theme;
  /** The Active theme: baseTheme merged with themeOverrides, logo as a data URL. */
  activeTheme: Theme;
  /**
   * An unknown theme the deck has named for MISSING_THEME_DELAY_MS, unless the
   * banner for that id was dismissed. Installing it reloads the library and
   * the theme then applies by itself.
   */
  missingThemeId: string | null;
  dismissMissingTheme: () => void;
  /** Re-read the custom themes directory into the library. */
  reloadCustomThemes: () => void;
  /**
   * Apply a --theme override: it replaces the deck's *base* theme for the
   * whole session; the frontmatter theme_overrides still ride on top.
   */
  applyCliTheme: (theme: Theme) => void;
}

/**
 * The main window's theme state. The Active theme is *derived* from the
 * document (see engine/activeTheme): this hook only owns what the document
 * can't hold: the Theme library loaded from disk (and its watcher), a CLI
 * --theme, the last good base theme, the banner's timing, and loading the
 * logo file.
 */
export function useThemeState({ frontmatter, onWarn }: UseThemeStateOptions): UseThemeStateResult {
  const [library, setLibrary] = useState<Theme[]>(BUILT_IN_THEMES);
  const [libraryLoaded, setLibraryLoaded] = useState(false);
  const [cliTheme, setCliTheme] = useState<Theme | null>(null);
  const [lastGoodId, setLastGoodId] = useState<string>(DEFAULT_THEME.id);
  const onWarnRef = useRef(onWarn);
  onWarnRef.current = onWarn;

  // Re-resolve only when the theme keys' serialised form changes, so the
  // Active theme (and every slide thumbnail that depends on it) doesn't churn
  // on unrelated keystrokes.
  const themeKeysJson = JSON.stringify([frontmatter.theme ?? null, frontmatter.theme_overrides ?? null]);
  const resolved = useMemo(() => {
    const [theme, theme_overrides] = JSON.parse(themeKeysJson) as [unknown, unknown];
    return resolveActiveTheme({
      frontmatter: { theme, theme_overrides },
      library,
      libraryLoaded,
      cliTheme,
      fallbackId: lastGoodId,
    });
  }, [themeKeysJson, library, libraryLoaded, cliTheme, lastGoodId]);

  // Remember the last theme the deck resolved to, so naming an unknown one
  // keeps it on screen rather than flashing the default.
  const resolvedBaseId = resolved.source === 'document' || resolved.source === 'default' ? resolved.baseTheme.id : null;
  useEffect(() => {
    if (resolvedBaseId) setLastGoodId(resolvedBaseId);
  }, [resolvedBaseId]);

  const missingThemeId = useMissingThemeBanner(resolved.missingThemeId);

  const allThemes = useMemo(
    () => (cliTheme && !library.some((t) => t.id === cliTheme.id) ? [...library, cliTheme] : library),
    [library, cliTheme],
  );

  const installedRemoteIds = useMemo(
    () => new Set(library.filter((t) => !BUILT_IN_THEMES.some((b) => b.id === t.id)).map((t) => t.id)),
    [library],
  );

  const logoDataUrl = useLogoDataUrl(resolved.theme.logo);
  const activeTheme = useMemo<Theme>(
    () => (resolved.theme.logo === logoDataUrl ? resolved.theme : { ...resolved.theme, logo: logoDataUrl }),
    [resolved.theme, logoDataUrl],
  );

  useThemeFonts(activeTheme);

  const reloadCustomThemes = useCallback(() => {
    void bestEffort(ipc.loadCustomThemes()
      .then(([dir, entries]) => {
        // Resolved together (not entry-by-entry) so extends: can target
        // another installed theme, not just a built-in (issue #249).
        const { results, warnings } = resolveCustomThemeLibrary(entries, dir);
        const custom = results.filter((r): r is Extract<ThemeParseResult, { ok: true }> => r.ok).map((r) => r.theme);
        const errors = results.filter((r): r is Extract<ThemeParseResult, { ok: false }> => !r.ok).map((r) => r.error);
        setLibrary(custom.length > 0 ? [...BUILT_IN_THEMES, ...custom] : BUILT_IN_THEMES);
        const messages = [...errors, ...warnings];
        if (messages.length > 0) onWarnRef.current(`Theme issue:\n${messages.join('\n')}`);
      })
      .finally(() => setLibraryLoaded(true)), 'loadCustomThemes');
  }, []);

  // Load custom themes from the platform config dir on startup
  useEffect(() => { reloadCustomThemes(); }, [reloadCustomThemes]);

  // Watch the themes directory for external changes (issue #252) — e.g. a
  // theme .yaml edited in another app while Kova is open. Debounced since
  // saving in some editors fires several filesystem events in quick
  // succession; the watcher itself lives for the app's lifetime once started.
  useEffect(() => {
    void bestEffort(ipc.startWatchingThemes(), 'startWatchingThemes');
    let debounce: ReturnType<typeof setTimeout> | null = null;
    const unlisten = listen<void>('theme-files-changed', () => {
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(reloadCustomThemes, 300);
    });
    return () => {
      if (debounce) clearTimeout(debounce);
      unlisten.then((fn) => fn());
    };
  }, [reloadCustomThemes]);

  return {
    allThemes,
    installedRemoteIds,
    themeOverrides: resolved.overrides,
    baseTheme: resolved.baseTheme,
    activeTheme,
    missingThemeId: missingThemeId.id,
    dismissMissingTheme: missingThemeId.dismiss,
    reloadCustomThemes,
    applyCliTheme: setCliTheme,
  };
}

/**
 * The missing theme to show a banner for: one that has stayed the same for
 * MISSING_THEME_DELAY_MS and whose banner hasn't been dismissed. Clearing is
 * immediate.
 */
function useMissingThemeBanner(missingId: string | null): { id: string | null; dismiss: () => void } {
  const [stableId, setStableId] = useState<string | null>(null);
  const [dismissedId, setDismissedId] = useState<string | null>(null);
  useEffect(() => {
    if (!missingId) { setStableId(null); return; }
    const timer = setTimeout(() => setStableId(missingId), MISSING_THEME_DELAY_MS);
    return () => clearTimeout(timer);
  }, [missingId]);
  const id = stableId && stableId === missingId && stableId !== dismissedId ? stableId : null;
  const dismiss = useCallback(() => setDismissedId(id), [id]);
  return { id, dismiss };
}

/**
 * A logo path read into a data URL via IPC, so the image works in both
 * windows regardless of asset-protocol scope restrictions on Windows (absolute
 * paths outside the home directory). Web and data URLs pass straight through.
 */
function useLogoDataUrl(logo: string | undefined): string | undefined {
  const passThrough = !logo || /^(https?:|data:)/i.test(logo);
  const [loaded, setLoaded] = useState<{ path: string; url: string | undefined } | null>(null);
  useEffect(() => {
    if (!logo || passThrough) return;
    let cancelled = false;
    const mime = imageMime(logo);
    ipc.readFileB64(logo)
      .then((b64) => { if (!cancelled) setLoaded({ path: logo, url: `data:${mime};base64,${b64}` }); })
      .catch(() => { if (!cancelled) setLoaded({ path: logo, url: undefined }); });
    return () => { cancelled = true; };
  }, [logo, passThrough]);
  if (passThrough) return logo;
  return loaded?.path === logo ? loaded.url : undefined;
}
