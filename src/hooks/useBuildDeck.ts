import { useEffect, useMemo, useRef, useState } from 'react';
import { readFileB64 } from '../platform/ipc';
import { toAssetUrl } from '../platform/enginePorts';
import { collectLocalMediaPaths, createDeckBuilder, type Deck, type DeckBuilder, type DeckMedia } from '../engine/deck';
import { imageMime } from '../engine/export/imageMime';
import { videoMime } from '../engine/export/videoMime';
import { VIDEO_EXT_RE } from '../engine/resolveMediaPath';
import type { Theme } from '../engine/theme';
import type { ParsedDocument, Slide } from '../engine/types';

/**
 * The main window's Deck, rebuilt as the document changes (see engine/deck).
 * This hook adds only what a pure build can't do: reading local media files
 * over IPC (convertFileSrc / asset:// is unreliable on Windows/WebView2), and
 * holding one builder so unchanged slides keep their identity and memoised
 * thumbnails skip them. Until a file has been read its slides point at an
 * asset:// URL; the srcs swap once it arrives, without changing the slide
 * count.
 */
export function useBuildDeck(parsed: ParsedDocument, theme: Theme, locale: string, docDir: string): Deck {
  const urls = useLocalMediaUrls(parsed.slides, docDir);
  const media = useMemo<DeckMedia>(() => ({ docDir, urls, toAssetUrl }), [docDir, urls]);
  // The fallback date changes once a day, not on every render.
  const today = new Date().toDateString();
  const now = useMemo(() => new Date(today), [today]);
  const builderRef = useRef<DeckBuilder | null>(null);
  builderRef.current ??= createDeckBuilder();
  const build = builderRef.current;
  return useMemo(() => build({ parsed, theme, locale, media, now }), [build, parsed, theme, locale, media, now]);
}

/**
 * Local media referenced by the slides, read into data: URLs. Only paths not
 * read yet are fetched: this re-runs on every keystroke (the parser returns a
 * fresh array each time), and re-reading every file over IPC on every edit
 * was the real cost. A file edited in place on disk isn't picked up without a
 * reload; nothing watches media files, only the document. The Map keeps its
 * identity while its contents don't change, so the deck builder's per-slide
 * cache survives.
 */
export function useLocalMediaUrls(slides: Slide[], docDir: string): ReadonlyMap<string, string> {
  const [urls, setUrls] = useState<Map<string, string>>(() => new Map());
  const resolvedRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    const paths = collectLocalMediaPaths(slides, docDir);

    const setIfChanged = (next: Map<string, string>) => {
      const prev = resolvedRef.current;
      const unchanged = next.size === prev.size
        && Array.from(next).every(([k, v]) => prev.get(k) === v);
      if (unchanged) return;
      resolvedRef.current = next;
      setUrls(next);
    };

    if (paths.size === 0) { setIfChanged(new Map()); return; }

    const prev = resolvedRef.current;
    const toFetch = Array.from(paths).filter((p) => !prev.has(p));
    if (toFetch.length === 0) {
      setIfChanged(new Map(Array.from(paths, (p) => [p, prev.get(p)!])));
      return;
    }

    let cancelled = false;
    Promise.all(toFetch.map(async (path) => {
      try {
        const b64 = await readFileB64(path);
        const mime = VIDEO_EXT_RE.test(path) ? videoMime(path) : imageMime(path);
        return [path, `data:${mime};base64,${b64}`] as [string, string];
      } catch (e) { console.error('[Kova] read_file_b64 failed for', path, e); return null; }
    })).then((entries) => {
      if (cancelled) return;
      const next = new Map(prev);
      for (const e of entries) if (e) next.set(e[0], e[1]);
      // Drop paths no longer referenced, so the cache doesn't grow unbounded.
      for (const k of next.keys()) if (!paths.has(k)) next.delete(k);
      setIfChanged(next);
    });

    return () => { cancelled = true; };
  }, [slides, docDir]);

  return urls;
}
