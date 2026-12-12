import { buildDeck, type Deck } from '../engine/deck';
import type { Theme } from '../engine/theme';
import type { Frontmatter, Slide } from '../engine/types';

/** A Deck for exporter tests, from hand-made slides, exactly as the app builds one. */
export function deckFor(slides: Slide[], frontmatter: Frontmatter, theme: Theme, locale = 'en'): Deck {
  return buildDeck({ parsed: { slides, frontmatter }, theme, locale });
}
