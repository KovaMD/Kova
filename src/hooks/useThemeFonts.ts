import { useEffect } from 'react';
import { registerBundledFonts } from '../engine/bundledFonts';
import type { Theme } from '../engine/theme';
import { useRemoteFonts } from './useRemoteFonts';

/**
 * Register a theme's bundled and remote fonts in this window's document. The
 * main window and the audience window each need their own call: their
 * documents are separate, so fonts registered in one are invisible to the
 * other. Remote fonts re-download only when the theme id changes, not when a
 * frontmatter override rebuilds the merged theme.
 */
export function useThemeFonts(theme: Theme | null | undefined): void {
  const bundledFonts = theme?.bundledFonts;
  useEffect(() => {
    if (bundledFonts?.length) registerBundledFonts(bundledFonts);
  }, [bundledFonts]);
  useRemoteFonts(theme?.remoteFonts, { rerunKey: theme?.id });
}
