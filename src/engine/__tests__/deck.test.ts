import { describe, it, expect } from 'vitest';
import { parseDocument } from '../parser/markdownToSlides';
import { BUILT_IN_THEMES, DEFAULT_THEME } from '../theme';
import type { ParsedDocument, Slide } from '../types';
import { buildDeck, createDeckBuilder, collectLocalMediaPaths, type DeckInput, type DeckMedia } from '../deck';

const NOW = new Date('2026-03-04T12:00:00Z');
const DARK = BUILT_IN_THEMES.find((t) => t.id === 'dark')!;
const toAssetUrl = (p: string) => `asset://localhost/${p}`;

function input(md: string, extra: Partial<DeckInput> = {}): DeckInput {
  return { parsed: parseDocument(md), theme: DEFAULT_THEME, locale: 'en', now: NOW, ...extra };
}

/** Adds the HTML-embedded media the parser can't produce from plain Markdown: a paragraph and a nested list item. */
function withHtmlMedia(parsed: ParsedDocument, src: string): ParsedDocument {
  const [first, ...rest] = parsed.slides;
  const slide: Slide = {
    ...first,
    elements: [
      ...first.elements,
      { type: 'paragraph', text: '', html: `<video src="${src}"></video>` },
      { type: 'list', ordered: false, items: [{ text: '', html: 'outer', children: [{ text: '', html: `<img src="${src}">`, children: [] }] }] },
    ],
  };
  return { ...parsed, slides: [slide, ...rest] };
}

const DECK = `---
title: Quarterly review
author: Ada
aspect_ratio: "4:3"
---

# Cover

---

!toc

---

## Revenue

---

<!-- hidden -->
## Draft numbers

---

## Outlook

### Risks
`;

describe('buildDeck: deck-wide values', () => {
  it('takes meta and aspect from the frontmatter, and carries the theme through', () => {
    const deck = buildDeck(input(DECK, { theme: DARK }));
    expect(deck.meta).toEqual({ title: 'Quarterly review', author: 'Ada', date: expect.any(String) });
    expect(deck.aspect).toEqual({ w: 4, h: 3 });
    expect(deck.theme).toBe(DARK);
  });

  it('falls back to the first visible H1 for the title and to `now` for the date', () => {
    const deck = buildDeck(input('# Hello\n\n---\n\n## Two\n', { locale: 'en' }));
    expect(deck.meta.title).toBe('Hello');
    expect(deck.meta.author).toBe('');
    expect(deck.meta.date).toContain('2026');
    expect(deck.aspect).toEqual({ w: 16, h: 9 });
  });

  it('keeps hidden slides in `slides` but not in `visibleSlides`', () => {
    const deck = buildDeck(input(DECK));
    expect(deck.slides.map((s) => s.title)).toEqual(['Cover', '', 'Revenue', 'Draft numbers', 'Outlook']);
    expect(deck.visibleSlides.map((s) => s.title)).toEqual(['Cover', '', 'Revenue', 'Outlook']);
  });

  it('is plain data: it survives a JSON round trip unchanged', () => {
    const deck = buildDeck(input(DECK));
    expect(JSON.parse(JSON.stringify(deck))).toEqual(deck);
  });
});

describe('buildDeck: finishing slides', () => {
  it('fills the TOC from every visible slide, skipping the cover and hidden slides', () => {
    const toc = buildDeck(input(DECK)).slides[1].elements.find((e) => e.type === 'toc');
    expect(toc).toEqual({
      type: 'toc',
      entries: [
        { title: 'Revenue', index: 2, depth: 0 },
        { title: 'Outlook', index: 4, depth: 0 },
        { title: 'Risks', index: 4, depth: 1 },
      ],
      nested: true,
    });
  });

  it('re-detects a TOC slide\'s layout once entries exist, unless the layout is pinned', () => {
    const many = Array.from({ length: 14 }, (_, i) => `## Section ${i + 1}`).join('\n\n---\n\n');
    const auto = buildDeck(input(`# Cover\n\n---\n\n!toc\n\n---\n\n${many}\n`));
    const parsedLayout = parseDocument(`# Cover\n\n---\n\n!toc\n\n---\n\n${many}\n`).slides[1].layout;
    expect(auto.slides[1].layout).not.toBe(parsedLayout);

    const pinned = buildDeck(input(`# Cover\n\n---\n\n<!-- layout: title-content -->\n!toc\n\n---\n\n${many}\n`));
    expect(pinned.slides[1].layout).toBe('title-content');
  });

  it('leaves media srcs alone when no media is given', () => {
    const deck = buildDeck(input('## A\n\n![x](img/a.png)\n'));
    expect(deck.slides[0].elements[0]).toMatchObject({ type: 'image', src: 'img/a.png' });
  });

  it('swaps loaded local media for data URLs and the rest for asset URLs', () => {
    const media: DeckMedia = { docDir: '/docs', urls: new Map([['/docs/img/a.png', 'data:image/png;base64,AA']]), toAssetUrl };
    const parsed = withHtmlMedia(parseDocument('![bg](img/a.png)\n## A\n\n![x](img/a.png)\n\n![y](img/b.png)\n'), 'img/a.png');
    const slide = buildDeck({ parsed, theme: DEFAULT_THEME, locale: 'en', now: NOW, media }).slides[0];
    expect(slide.backgroundImage?.src).toBe('data:image/png;base64,AA');
    const srcs = slide.elements.flatMap((e) =>
      e.type === 'image' ? [e.src] : e.type === 'paragraph' ? [e.html] : e.type === 'list' ? [e.items[0].children[0].html] : []);
    expect(srcs).toEqual([
      'data:image/png;base64,AA',
      'asset://localhost//docs/img/b.png',
      '<video src="data:image/png;base64,AA"></video>',
      '<img src="data:image/png;base64,AA">',
    ]);
  });
});

describe('createDeckBuilder: identity across edits', () => {
  const v1 = '## One\n\n---\n\n## Two\n\n---\n\n!toc\n\n---\n\n## Three\n';
  const v2 = '## One\n\n---\n\n## Two, edited\n\n---\n\n!toc\n\n---\n\n## Three\n';

  it('reuses unchanged slides, rebuilds edited ones, and always rebuilds the TOC', () => {
    const build = createDeckBuilder();
    const a = build(input(v1));
    const b = build(input(v2));
    expect(b.slides[0]).toBe(a.slides[0]);
    expect(b.slides[3]).toBe(a.slides[3]);
    expect(b.slides[1]).not.toBe(a.slides[1]);
    expect(b.slides[2]).not.toBe(a.slides[2]);
    expect(b.slides[2].elements[0]).toMatchObject({ entries: expect.arrayContaining([expect.objectContaining({ title: 'Two, edited' })]) });
  });

  it('keeps meta and aspect identical while their values are unchanged', () => {
    const build = createDeckBuilder();
    const a = build(input(v1));
    const b = build(input(v2));
    expect(b.meta).toBe(a.meta);
    expect(b.aspect).toBe(a.aspect);
    const c = build(input(`---\ntitle: New\n---\n${v2}`));
    expect(c.meta).not.toBe(b.meta);
  });

  it('starts afresh when the loaded media changes', () => {
    const build = createDeckBuilder();
    const md = '## A\n\n![x](img/a.png)\n';
    const before = build(input(md, { media: { docDir: '/docs', urls: new Map(), toAssetUrl } }));
    const after = build(input(md, { media: { docDir: '/docs', urls: new Map([['/docs/img/a.png', 'data:x']]), toAssetUrl } }));
    expect(after.slides[0]).not.toBe(before.slides[0]);
    expect(after.slides[0].elements[0]).toMatchObject({ src: 'data:x' });
  });
});

describe('collectLocalMediaPaths', () => {
  it('finds local media in backgrounds, images, videos, paragraph and list HTML', () => {
    const md = '![bg](bg.jpg)\n## A\n\n![x](img/a.png)\n\n![v](clip.mp4)\n\n![web](https://example.com/w.png)\n';
    const parsed = withHtmlMedia(parseDocument(md), 'b.png');
    expect([...collectLocalMediaPaths(parsed.slides, '/d')].sort())
      .toEqual(['/d/b.png', '/d/bg.jpg', '/d/clip.mp4', '/d/img/a.png']);
  });
});
