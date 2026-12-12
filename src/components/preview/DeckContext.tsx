// Deck-wide render inputs shared by every SlideRenderer host: the Active
// theme, the deck's title/author/date (header and footer templates) and the
// aspect ratio. Provided once by App (and by AudienceApp for the audience
// window) instead of being threaded through ThumbnailPanel, the presentation
// overlays and OffscreenDeck as props.
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { Deck } from '../../engine/deck';
import { DEFAULT_THEME } from '../../engine/theme';
import { parseAspectRatio } from '../../engine/types';

/**
 * The deck-wide part of a Deck. The slides are left out on purpose: they
 * change on every edit, and every SlideRenderer reads this context, so
 * carrying them would re-render every thumbnail on every keystroke.
 */
export type DeckContextValue = Pick<Deck, 'theme' | 'meta' | 'aspect'>;

/** What a renderer sees with no provider: the default theme, 16:9, no meta. */
export const DEFAULT_DECK: DeckContextValue = {
  theme: DEFAULT_THEME,
  meta: { title: '', author: '', date: '' },
  aspect: parseAspectRatio(),
};

const DeckContext = createContext<DeckContextValue>(DEFAULT_DECK);

/**
 * Provides a Deck's theme, meta and aspect. The value changes identity only
 * when one of those does (the deck builder keeps them stable), not when only
 * the slides change.
 */
export function DeckProvider({ deck, children }: { deck: DeckContextValue; children: ReactNode }) {
  const { theme, meta, aspect } = deck;
  const value = useMemo(() => ({ theme, meta, aspect }), [theme, meta, aspect]);
  return <DeckContext.Provider value={value}>{children}</DeckContext.Provider>;
}

export function useDeck(): DeckContextValue {
  return useContext(DeckContext);
}
