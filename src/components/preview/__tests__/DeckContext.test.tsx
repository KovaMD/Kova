// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { render, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { DEFAULT_THEME, BUILT_IN_THEMES } from '../../../engine/theme';
import { buildDeck, createDeckBuilder } from '../../../engine/deck';
import { parseDocument } from '../../../engine/parser/markdownToSlides';
import { DEFAULT_DECK, DeckProvider, useDeck, type DeckContextValue } from '../DeckContext';

describe('DeckContext', () => {
  it('falls back to the default theme, 16:9 and empty meta without a provider', () => {
    const { result } = renderHook(() => useDeck());
    expect(result.current).toBe(DEFAULT_DECK);
    expect(result.current.theme).toBe(DEFAULT_THEME);
    expect(result.current.aspect).toEqual({ w: 16, h: 9 });
    expect(result.current.meta.title).toBe('');
  });

  it('hands a Deck\'s theme, meta and aspect to consumers, and not its slides', () => {
    const deck = buildDeck({ parsed: parseDocument('---\ntitle: Deck\n---\n## A\n'), theme: BUILT_IN_THEMES[1], locale: 'en' });
    const wrapper = ({ children }: { children: ReactNode }) => <DeckProvider deck={deck}>{children}</DeckProvider>;
    const { result } = renderHook(() => useDeck(), { wrapper });
    expect(result.current).toEqual({ theme: deck.theme, meta: deck.meta, aspect: deck.aspect });
    expect(result.current).not.toHaveProperty('slides');
  });

  it('keeps the value when only the slides change, so thumbnails are not re-rendered', () => {
    const build = createDeckBuilder();
    const seen: DeckContextValue[] = [];
    function Probe() { seen.push(useDeck()); return null; }
    const deckOf = (md: string) => build({ parsed: parseDocument(md), theme: DEFAULT_THEME, locale: 'en' });
    const { rerender } = render(<DeckProvider deck={deckOf('## A\n')}><Probe /></DeckProvider>);
    rerender(<DeckProvider deck={deckOf('## A, edited\n')}><Probe /></DeckProvider>);
    expect(seen[1]).toBe(seen[0]);
    rerender(<DeckProvider deck={deckOf('---\ntitle: New\n---\n## A, edited\n')}><Probe /></DeckProvider>);
    expect(seen.at(-1)).not.toBe(seen[0]);
    expect(seen.at(-1)!.meta.title).toBe('New');
  });
});
