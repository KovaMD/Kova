# Kova

Kova turns a Markdown document into a slide deck that can be presented, or exported to PowerPoint, PDF and HTML.

## Themes

**Theme library**:
Every theme available on this machine: the built-in themes plus the installed community themes.
_Avoid_: theme list, all themes

**Base theme**:
The theme a deck is built on, named by its frontmatter `theme:` key, or replaced for a session by a CLI `--theme`. A deck that names none uses the built-in light theme.
_Avoid_: selected theme, active theme id

**Theme overrides**:
The per-deck adjustments in the frontmatter's `theme_overrides:` key, layered on top of the Base theme.
_Avoid_: custom theme, deck theme

**Active theme**:
What a deck actually renders with: its Base theme with its Theme overrides applied. It is always derived from the document, never chosen separately.
_Avoid_: current theme, resolved theme

**Default theme**:
The user's setting naming the Base theme written into each new deck. It does not affect decks that already exist.
_Avoid_: fallback theme

**Missing theme**:
A Base theme the deck names that is not in the Theme library.
_Avoid_: unknown theme
