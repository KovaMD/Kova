// The Diagram renderer: one module owning a ```mermaid block's whole life,
// from source and theme to SVG (for the preview and the HTML/PDF clones) or
// PNG (for PPTX and the raster PDF). See GLOSSARY.md.
//
// Behind the small interface: applying the theme as a Mermaid init line,
// sanitising the source, picking the Diagram engine (Pele, falling back to
// Mermaid for diagram types it doesn't know), one cache keyed by engine,
// theme and source that also remembers failures, de-duplicating concurrent
// renders, and re-scoping SVG ids so a cached SVG can appear twice in a page.
import { buildExportMermaidInit } from '../export/mermaidExportTheme';
import { buildMermaidRenderSource } from '../export/mermaidSource';
import { PeleUnsupportedError } from '../export/peleRender';
import type { Theme } from '../theme';
import type { Slide } from '../types';

/** Which engine draws diagrams. */
export type DiagramEngine = 'pele' | 'mermaid';

/** The user's current Diagram engine, and a way to hear when it changes. */
export interface DiagramEngineChoice {
  current(): DiagramEngine;
  subscribe(listener: () => void): () => void;
}

/** A rendered diagram, or why it could not be rendered. */
export type DiagramOutcome = { svg: string } | { error: string };

export interface DiagramPng {
  dataUrl: string;
  aspectRatio: number;
}

/** A Mermaid render that ran out of time. Not remembered: the next attempt may succeed. */
export class DiagramTimeoutError extends Error {
  constructor() { super('Diagram render timed out'); }
}

/** The engines and rasteriser the renderer drives. Real ones in ./index; fakes in tests. */
export interface DiagramRendererAdapters {
  /** Mermaid itself. Serialised and time-limited by the adapter. Rejects on failure. */
  mermaid(id: string, src: string): Promise<string>;
  /** Pele: synchronous. Throws PeleUnsupportedError for a type it doesn't know. */
  pele(id: string, src: string): string;
  /** Draw an SVG to a PNG over a background colour. */
  toPng(svg: string, background: string): Promise<DiagramPng>;
}

export interface DiagramRenderer {
  /** A cached outcome for this source and theme, re-scoped to `id`; undefined if not rendered yet. */
  peek(source: string, theme: Theme, id?: string): DiagramOutcome | undefined;
  /** Render (or reuse) this source in this theme. Never rejects. */
  render(source: string, theme: Theme, id?: string): Promise<DiagramOutcome>;
  /** Render every diagram on these slides, so a later peek finds each one. */
  prepare(slides: readonly Slide[], theme: Theme): Promise<void>;
  /** The diagram as a PNG over `background`, or null if it can't be drawn. */
  toPng(source: string, theme: Theme, background: string): Promise<DiagramPng | null>;
  /** The engine in use; changes when the user switches it. */
  engine: DiagramEngineChoice;
}

const CACHE_LIMIT = 200;

export function createDiagramRenderer(adapters: DiagramRendererAdapters, engine: DiagramEngineChoice): DiagramRenderer {
  const cache = new Map<string, DiagramOutcome>();
  const inFlight = new Map<string, Promise<DiagramOutcome>>();
  const inits = new WeakMap<Theme, string>();
  let nextId = 0;

  const initFor = (theme: Theme) => {
    let init = inits.get(theme);
    if (init === undefined) { init = buildExportMermaidInit(theme); inits.set(theme, init); }
    return init;
  };
  const keyFor = (source: string, theme: Theme) => {
    const src = buildMermaidRenderSource(source, initFor(theme));
    return { src, key: `${engine.current()}\0${src}` };
  };
  const remember = (key: string, outcome: DiagramOutcome) => {
    cache.delete(key);
    cache.set(key, outcome);
    if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  };
  const scoped = (outcome: DiagramOutcome, id: string | undefined): DiagramOutcome =>
    id && 'svg' in outcome ? { svg: retargetSvgIds(outcome.svg, id) } : outcome;

  const draw = async (src: string): Promise<string> => {
    const id = `kova-diagram-${++nextId}`;
    if (engine.current() === 'pele') {
      // A macrotask hop spreads a diagram-heavy deck's renders across frames.
      await new Promise((resolve) => setTimeout(resolve, 0));
      try {
        return adapters.pele(id, src);
      } catch (err) {
        if (!(err instanceof PeleUnsupportedError)) throw err;
      }
    }
    return adapters.mermaid(id, src);
  };

  const renderKeyed = (src: string, key: string): Promise<DiagramOutcome> => {
    const hit = cache.get(key);
    if (hit) return Promise.resolve(hit);
    let pending = inFlight.get(key);
    if (!pending) {
      pending = draw(src).then(
        (svg) => { const out = { svg }; remember(key, out); return out; },
        (err: unknown) => {
          const out = { error: err instanceof Error ? err.message : String(err) };
          if (!(err instanceof DiagramTimeoutError)) remember(key, out);
          return out;
        },
      ).finally(() => inFlight.delete(key));
      inFlight.set(key, pending);
    }
    return pending;
  };

  const renderer: DiagramRenderer = {
    engine,
    peek(source, theme, id) {
      const hit = cache.get(keyFor(source, theme).key);
      return hit && scoped(hit, id);
    },
    async render(source, theme, id) {
      const { src, key } = keyFor(source, theme);
      return scoped(await renderKeyed(src, key), id);
    },
    async prepare(slides, theme) {
      const sources = new Set<string>();
      for (const slide of slides) {
        for (const el of slide.elements) if (el.type === 'mermaid') sources.add(el.value);
      }
      await Promise.all([...sources].map((source) => renderer.render(source, theme)));
    },
    async toPng(source, theme, background) {
      const outcome = await renderer.render(source, theme);
      if (!('svg' in outcome)) return null;
      try {
        return await adapters.toPng(outcome.svg, background);
      } catch {
        return null;
      }
    },
  };
  return renderer;
}

/**
 * The root <svg> made to fill its container (width/height 100%, no max-width,
 * aspect kept), for placing a rendered diagram in a slide. Inner elements are
 * left alone: only the opening tag is rewritten.
 */
export function inlineSvg(svg: string): string {
  return svg.replace(/<svg\b([^>]*)>/i, (_m, attrs: string) => {
    let a = attrs
      .replace(/\bwidth="[^"]*"/, 'width="100%"')
      .replace(/\bheight="[^"]*"/, 'height="100%"')
      .replace(/\bstyle="[^"]*max-width[^"]*"/, '');
    if (!/preserveAspectRatio/.test(a)) a += ' preserveAspectRatio="xMidYMid meet"';
    return `<svg${a}>`;
  });
}

/**
 * Mermaid scopes everything in its output SVG (the root <svg> id, its <style>
 * selectors, marker/gradient ids and their url(#…) references) under the id
 * it was rendered with. A cached SVG reused in a second place in the DOM has
 * to be re-scoped to a fresh id, otherwise two copies share ids and a marker
 * reference can resolve into the other copy (which may later unmount).
 */
export function retargetSvgIds(svg: string, newId: string): string {
  const oldId = svg.match(/<svg\b[^>]*\bid="([^"]+)"/i)?.[1];
  if (!oldId || oldId === newId) return svg;
  // The lookahead stops "mermaid-r1-1" also matching inside "mermaid-r1-10".
  const escaped = oldId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return svg.replace(new RegExp(`${escaped}(?![0-9])`, 'g'), newId);
}
