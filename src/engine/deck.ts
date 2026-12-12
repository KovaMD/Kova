// The Deck: everything a renderer, presenter or exporter needs about a
// presentation, built once from the parsed document. Plain data, so it can
// cross to the audience window as JSON. See GLOSSARY.md.
import { detectLayout } from './layout/autoLayout';
import { resolveDeckMeta, type DeckMeta } from './render/slideModel';
import { localPathFromMediaSrc, resolveHtmlSrcs, resolveImageSrc, type ToAssetUrl } from './resolveMediaPath';
import type { Theme } from './theme';
import { buildTocEntries } from './toc';
import { parseAspectRatio, type AspectRatio, type ListItem, type ParsedDocument, type Slide } from './types';

export interface Deck {
  /** Every slide, hidden ones included, finished: TOC filled, media srcs resolved. */
  slides: Slide[];
  /** The slides that are presented and exported. */
  visibleSlides: Slide[];
  /** The Active theme. */
  theme: Theme;
  meta: DeckMeta;
  aspect: AspectRatio;
}

/** Local media already read from disk, and how to reach the rest meanwhile. */
export interface DeckMedia {
  /** The document's folder, which relative media paths resolve against. */
  docDir: string;
  /** Absolute local path → data: URL, for files read so far. */
  urls: ReadonlyMap<string, string>;
  /** Fallback for a local file not read yet. */
  toAssetUrl: ToAssetUrl;
}

export interface DeckInput {
  parsed: ParsedDocument;
  theme: Theme;
  /** For the fallback date when the frontmatter has none. */
  locale: string;
  /** Omit to leave media srcs exactly as written (exporters resolve their own). */
  media?: DeckMedia;
  /** Today, for the fallback date. Defaults to now. */
  now?: Date;
}

export type DeckBuilder = (input: DeckInput) => Deck;

/** Build a Deck once. For repeated builds of an edited document use createDeckBuilder. */
export function buildDeck(input: DeckInput): Deck {
  return createDeckBuilder()(input);
}

/**
 * A builder that remembers its last build. A slide the parser reused (its
 * text is unchanged) comes back as the same finished object, so memoised
 * thumbnails skip it; `meta` and `aspect` stay the same objects while their
 * values do. TOC slides are always rebuilt, as they depend on other slides.
 */
export function createDeckBuilder(): DeckBuilder {
  let cache = new WeakMap<Slide, Slide>();
  let cachedMedia: DeckMedia | undefined;
  let lastMeta: DeckMeta | undefined;
  let lastAspect: AspectRatio | undefined;

  return ({ parsed, theme, locale, media, now = new Date() }) => {
    if (!sameMedia(media, cachedMedia)) {
      cache = new WeakMap();
      cachedMedia = media;
    }
    const raw = parsed.slides;
    const slides = raw.map((slide) => {
      const hasToc = slide.elements.some((e) => e.type === 'toc');
      if (!hasToc) {
        const cached = cache.get(slide);
        if (cached) return cached;
      }
      const finished = finishSlide(slide, raw, hasToc, media);
      if (!hasToc) cache.set(slide, finished);
      return finished;
    });

    const meta = resolveDeckMeta(parsed.frontmatter, raw, locale, now);
    if (!lastMeta || !sameMeta(meta, lastMeta)) lastMeta = meta;
    const aspect = parseAspectRatio(parsed.frontmatter.aspect_ratio as string | undefined);
    if (!lastAspect || aspect.w !== lastAspect.w || aspect.h !== lastAspect.h) lastAspect = aspect;

    return {
      slides,
      visibleSlides: slides.filter((s) => !s.hidden),
      theme,
      meta: lastMeta,
      aspect: lastAspect,
    };
  };
}

function finishSlide(slide: Slide, allSlides: Slide[], hasToc: boolean, media: DeckMedia | undefined): Slide {
  const src = (s: string) => (media ? resolveImageSrc(s, media.docDir, asMap(media.urls), media.toAssetUrl) : s);
  const html = (h: string) => (media ? resolveHtmlSrcs(h, media.docDir, asMap(media.urls), media.toAssetUrl) : h);
  const item = (i: ListItem): ListItem => ({ ...i, html: html(i.html), children: i.children.map(item) });

  const elements = slide.elements.map((el) => {
    if (el.type === 'image' || el.type === 'video') return media ? { ...el, src: src(el.src) } : el;
    if (el.type === 'paragraph') return media ? { ...el, html: html(el.html) } : el;
    if (el.type === 'list') return media ? { ...el, items: el.items.map(item) } : el;
    if (el.type === 'toc') {
      // From all slides: buildTocEntries skips hidden ones itself.
      const entries = buildTocEntries(allSlides, slide.index);
      return { ...el, entries, nested: entries.some((e) => e.depth) };
    }
    return el;
  });
  // The parser detected the layout against an empty placeholder TOC; now the
  // entries are known a long TOC can trip the two-column guard.
  const layout = hasToc && !slide.layoutOverride
    ? detectLayout(elements, slide.titleLevel, !!slide.title)
    : slide.layout;
  return {
    ...slide,
    elements,
    layout,
    backgroundImage: slide.backgroundImage && media
      ? { ...slide.backgroundImage, src: src(slide.backgroundImage.src) }
      : slide.backgroundImage,
  };
}

/** Every local media file the slides reference, as absolute paths. */
export function collectLocalMediaPaths(slides: readonly Slide[], docDir: string): Set<string> {
  const paths = new Set<string>();
  const add = (src: string) => {
    const p = localPathFromMediaSrc(src, docDir);
    if (p) paths.add(p);
  };
  const addHtml = (html: string) => {
    for (const match of html.matchAll(/src="([^"]*)"/g)) add(match[1]);
  };
  const addItem = (item: ListItem) => {
    addHtml(item.html);
    item.children.forEach(addItem);
  };
  for (const slide of slides) {
    if (slide.backgroundImage) add(slide.backgroundImage.src);
    for (const el of slide.elements) {
      if (el.type === 'image' || el.type === 'video') add(el.src);
      else if (el.type === 'paragraph') addHtml(el.html);
      else if (el.type === 'list') el.items.forEach(addItem);
    }
  }
  return paths;
}

function sameMedia(a: DeckMedia | undefined, b: DeckMedia | undefined): boolean {
  return a === b || (!!a && !!b && a.docDir === b.docDir && a.urls === b.urls && a.toAssetUrl === b.toAssetUrl);
}

function sameMeta(a: DeckMeta, b: DeckMeta): boolean {
  return a.title === b.title && a.author === b.author && a.date === b.date;
}

function asMap(urls: ReadonlyMap<string, string>): Map<string, string> {
  return urls as Map<string, string>;
}
