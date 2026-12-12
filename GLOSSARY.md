# Kova

Kova turns a Markdown document into a slide deck that can be presented, or exported to PowerPoint, PDF and HTML.

## Decks

**Deck**:
A presentation ready to show or export: its slides, the Active theme, its meta and its aspect ratio, built from one document.
_Avoid_: resolved slides, deck context

**Visible slides**:
The slides of a Deck that are presented and exported: all of them except those marked hidden.
_Avoid_: presented slides, filtered slides

**Deck meta**:
A Deck's title, author and date, as used in header and footer text. The title falls back to the cover slide's heading, the date to today.
_Avoid_: doc title, document info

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

## Diagrams

**Diagram**:
A Mermaid code block in a deck, drawn as a picture on its slide.
_Avoid_: chart, Mermaid element

**Diagram engine**:
The user's setting for what draws Diagrams: Pele, or Mermaid itself. Pele hands any diagram type it does not know to Mermaid.
_Avoid_: diagram renderer setting, renderer

**Diagram renderer**:
The one place a Diagram becomes a picture in a given Active theme, for the preview and every export alike. It remembers each Diagram it has drawn, or failed to draw, for each theme and Diagram engine.
_Avoid_: Mermaid queue, SVG cache, diagram service
