import React, { useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import hljs from 'highlight.js';
import 'highlight.js/styles/github-dark.css';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { QRCode } from 'react-qr-code';
import { openUrl } from '@tauri-apps/plugin-opener';
import { bestEffort } from '../../platform/bestEffort';
import type { SlideElement, ListItem } from '../../engine/types';
import { progressBarInnerHtml } from '../../engine/progressBar';
import { youtubeThumb } from '../../engine/media/youtube';
import { fitMermaidViewBox } from '../../engine/export/mermaidViewBox';
import { diagrams, inlineSvg, type DiagramOutcome } from '../../engine/diagrams';
import type { Theme } from '../../engine/theme';
import { useDeck } from './DeckContext';
import { useT } from '../../i18n';
import { ErrorBoundary } from '../ErrorBoundary';
import { SlideCtx } from './slideContext';

// Parse an image title like "50%" or "300px" into an inline width style.
// Returning a style disables the default max-height cap on the wrapper.
function parseSizeHint(title?: string): React.CSSProperties | null {
  if (!title) return null;
  const t = title.trim();
  if (/^\d+(\.\d+)?(px|%|em|rem|cqi|vw)$/.test(t)) return { width: t, height: 'auto' };
  return null;
}

// ── Element renderer ──────────────────────────────────────────────────────────

function getElementStep(el: SlideElement): number | undefined {
  return el.type === 'column-break' ? undefined : el.step;
}

// Shared by StepGate and ListItemNode below so their pending/entering class
// names can't drift apart. Returns undefined for an unstepped element —
// callers use that to skip wrapping/gating entirely.
export function stepGateClassName(
  step: number | undefined,
  revealThreshold: number | undefined,
  enteringStep: number | undefined,
): string | undefined {
  if (step === undefined) return undefined;
  const pending = revealThreshold !== undefined && step > revealThreshold;
  const entering = step === enteringStep;
  return `sl-step-item${pending ? ' sl-step-item--pending' : ''}${entering ? ' sl-step-item--entering' : ''}`;
}

// Appends an optional gate class (from stepGateClassName) onto an existing
// className, for elements that self-gate directly rather than through a
// StepGate wrapper — see MathBlock/YoutubeEmbed/VideoEmbed/PollEmbed below.
function withClass(base: string, gateClass: string | undefined): string {
  return gateClass ? `${base} ${gateClass}` : base;
}

// Gates one element's visibility during a build/reveal presentation. Only
// wraps elements that actually carry a `.step` — everything else (the vast
// majority of a typical slide) renders completely unwrapped, so a deck with
// no step markers anywhere pays zero extra DOM/CSS cost.
//
// Hidden-but-reserves-space (opacity/visibility, not display:none): the
// wrapper stays in flow while pending because OverflowPane (layouts.tsx)
// measures the full, fully-built content height once — if a pending element
// were removed from flow instead, the computed shrink-to-fit scale would
// shift on every reveal click, visibly resizing already-revealed text.
export function StepGate({ step, children }: { step?: number; children: React.ReactNode }) {
  const { revealThreshold, enteringStep } = useContext(SlideCtx);
  const className = stepGateClassName(step, revealThreshold, enteringStep);
  if (!className) return <>{children}</>;
  return <div className={className} data-step={step}>{children}</div>;
}

export function Elements({ elements }: { elements: SlideElement[] }) {
  return (
    <>
      {elements.map((el, i) => (
        <StepGate key={i} step={getElementStep(el)}>
          <ElementNode el={el} />
        </StepGate>
      ))}
    </>
  );
}

// One inline SVG per canonical callout style (see resolveCalloutStyle in the
// parser) — no icon library is used elsewhere in the app, so these follow the
// same hand-drawn-inline convention as InfoBanner's dismiss icon.
const CALLOUT_ICONS: Record<string, React.ReactNode> = {
  note: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 4h13l3 3v13H4z" />
      <path d="M8 9h8M8 13h8M8 17h5" />
    </svg>
  ),
  info: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <line x1="12" y1="11" x2="12" y2="16" />
      <circle cx="12" cy="7.5" r="0.5" fill="currentColor" />
    </svg>
  ),
  tip: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 18h6M10 21h4" />
      <path d="M12 3a6 6 0 0 0-3.5 10.9c.5.4.8 1 .8 1.6v.5h5.4v-.5c0-.6.3-1.2.8-1.6A6 6 0 0 0 12 3Z" />
    </svg>
  ),
  warning: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3 2 20h20L12 3Z" />
      <line x1="12" y1="10" x2="12" y2="15" />
      <circle cx="12" cy="17.5" r="0.5" fill="currentColor" />
    </svg>
  ),
  danger: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 3h8l5 5v8l-5 5H8l-5-5V8l5-5Z" />
      <line x1="12" y1="8" x2="12" y2="13" />
      <circle cx="12" cy="16" r="0.5" fill="currentColor" />
    </svg>
  ),
};

function ElementNode({ el }: { el: SlideElement }) {
  switch (el.type) {
    case 'paragraph':
      // div, not p: el.html can be a block-level <h2>-<h4> (a secondary heading
      // on this slide, see markdownToSlides.ts) — nested inside a <p> the browser
      // would auto-close it and the heading would pop out as an unstyled sibling.
      return <div className="sl-para" dangerouslySetInnerHTML={{ __html: el.html }} />;

    case 'list':
      return el.ordered
        ? <ol className="sl-list">{el.items.map((item, i) => <ListItemNode key={i} item={item} />)}</ol>
        : <ul className="sl-list">{el.items.map((item, i) => <ListItemNode key={i} item={item} />)}</ul>;

    case 'image': {
      const size = parseSizeHint(el.title);
      return (
        <>
          <div className={`sl-img-wrap${size ? ' sl-img-wrap--user' : ''}`}>
            <img src={el.src} alt={el.alt} className="sl-img" style={size ?? undefined} />
          </div>
          {el.caption && <div className="sl-caption">{el.caption}</div>}
        </>
      );
    }

    case 'blockquote':
      if (el.calloutType) {
        return (
          <div className={`sl-callout sl-callout--${el.calloutType}`}>
            <div className="sl-callout__title">
              <span className="sl-callout__icon">{CALLOUT_ICONS[el.calloutType]}</span>
              {el.title}
            </div>
            {el.html && (
              <div className="sl-callout__body" dangerouslySetInnerHTML={{ __html: el.html }} />
            )}
          </div>
        );
      }
      return (
        <blockquote className="sl-blockquote">
          {el.html
            ? <div dangerouslySetInnerHTML={{ __html: el.html }} />
            : <p>{el.text}</p>}
          {el.attribution && <cite>— {el.attribution}</cite>}
        </blockquote>
      );

    case 'table':
      return (
        <>
          <table className="sl-table">
            <thead>
              <tr>{el.headers.map((h, i) => <th key={i} style={{ textAlign: el.align?.[i] || undefined }} dangerouslySetInnerHTML={{ __html: h }} />)}</tr>
            </thead>
            <tbody>
              {el.rows.map((row, i) => (
                <tr key={i}>{row.map((cell, j) => <td key={j} style={{ textAlign: el.align?.[j] || undefined }} dangerouslySetInnerHTML={{ __html: cell }} />)}</tr>
              ))}
            </tbody>
          </table>
          {el.caption && <div className="sl-caption">{el.caption}</div>}
        </>
      );

    case 'code':
      return (
        <div className="sl-code-inline">
          {el.lang && <span className="sl-code__lang">{el.lang}</span>}
          <CodeBlock lang={el.lang} value={el.value} />
        </div>
      );

    case 'youtube':
      return <YoutubeEmbed embed={el} />;

    case 'video':
      return <VideoEmbed embed={el} />;

    case 'poll':
      return <PollEmbed embed={el} />;

    case 'progress':
      return <ProgressBar el={el} />;

    case 'column-break':
      return null;

    case 'toc':
      return <TocElement el={el} />;

    case 'mermaid':
      return <MermaidDiagram value={el.value} caption={el.caption} />;

    case 'math':
      return <MathBlock value={el.value} display={el.display} caption={el.caption} />;

    default:
      return null;
  }
}

export function ListItemNode({ item }: { item: ListItem }) {
  // A list item is already its own `<li>` box, so the gating classes/attribute
  // apply directly to it instead of introducing an extra wrapper (unlike
  // StepGate above, which has to wrap because ElementNode's output varies).
  const { revealThreshold, enteringStep } = useContext(SlideCtx);
  const className = stepGateClassName(item.step, revealThreshold, enteringStep);
  return (
    <li className={className} data-step={item.step}>
      <span dangerouslySetInnerHTML={{ __html: item.html }} />
      {item.children.length > 0 && (
        <ul className="sl-list sl-list--nested">
          {item.children.map((child, i) => <ListItemNode key={i} item={child} />)}
        </ul>
      )}
    </li>
  );
}

// ── Table of contents ─────────────────────────────────────────────────────────

function TocElement({ el }: { el: Extract<SlideElement, { type: 'toc' }> }) {
  const t = useT();
  const { isThumbnail, onNavigateTo, tocNumbered } = useContext(SlideCtx);
  const interactive = !isThumbnail && !!onNavigateTo;

  if (el.entries.length === 0) {
    return <p className="sl-para" style={{ opacity: 0.5, fontStyle: 'italic' }}>{t('preview.noTitledSlidesFound')}</p>;
  }
  // Only top-level entries take a number. Every <li> in an <ol> advances the
  // counter even with its marker hidden, so top-level items set it explicitly.
  let n = el.numberStart ?? 0;
  const items = el.entries.map((entry, i) => {
    const depth = entry.depth ?? 0;
    const className = `sl-toc-entry${depth ? ' sl-toc-entry--sub' : el.nested ? ' sl-toc-entry--top' : ''}`;
    return (
      <li
        key={i}
        className={className}
        value={tocNumbered && !depth ? ++n : undefined}
        style={depth ? { '--toc-depth': depth } as React.CSSProperties : undefined}
      >
        {interactive ? (
          <button className="sl-toc-link" onClick={(e) => { e.stopPropagation(); onNavigateTo!(entry.index); }}>
            {entry.title}
          </button>
        ) : (
          <span>{entry.title}</span>
        )}
      </li>
    );
  });
  return tocNumbered ? (
    <ol className="sl-list sl-list--toc sl-list--toc-ordered">{items}</ol>
  ) : (
    <ul className="sl-list sl-list--toc">{items}</ul>
  );
}

// ── Media embeds ──────────────────────────────────────────────────────────────

export function YoutubeEmbed({ embed }: { embed: Extract<SlideElement, { type: 'youtube' }> }) {
  const t = useT();
  const { isThumbnail, revealThreshold, enteringStep } = useContext(SlideCtx);
  const thumb = youtubeThumb(embed.url);
  // MediaLayout (layouts.tsx) renders this directly, bypassing the StepGate
  // wrapper Elements() would otherwise provide — self-gate here instead of
  // introducing a wrapper div, since .sl-media__body sizes this element via
  // height:100%/flex against its *immediate* parent, which a wrapper with no
  // definite size of its own would break. (Redundant but harmless when this
  // *is* reached via Elements(), since embed.step is the same either way.)
  const gateClass = stepGateClassName(embed.step, revealThreshold, enteringStep);

  const handleClick = (e: React.MouseEvent) => {
    if (isThumbnail) return;
    e.stopPropagation(); // prevent click bubbling to PresentationOverlay navigation handler
    bestEffort(openUrl(embed.url), 'openUrl');
  };

  return (
    <div
      className={`sl-youtube${!isThumbnail ? ' sl-youtube--clickable' : ''}${gateClass ? ` ${gateClass}` : ''}`}
      data-step={embed.step}
      onClick={handleClick}
      title={!isThumbnail ? t('preview.openInBrowserTitle', { url: embed.url }) : undefined}
    >
      {thumb
        ? <img src={thumb} alt={embed.label} className="sl-youtube__thumb" />
        : <div className="sl-youtube__placeholder">{t('preview.youtubePlaceholder')}</div>
      }
      <div className="sl-youtube__label">{embed.label}</div>
      {!isThumbnail && <div className="sl-youtube__open-hint">{t('preview.clickToOpenInBrowser')}</div>}
    </div>
  );
}

export function VideoEmbed({ embed }: { embed: Extract<SlideElement, { type: 'video' }> }) {
  const { isThumbnail, revealThreshold, enteringStep } = useContext(SlideCtx);
  const t = useT();
  // See the matching comment in YoutubeEmbed above — same self-gating
  // rationale, same MediaLayout bypass.
  const gateClass = stepGateClassName(embed.step, revealThreshold, enteringStep);
  // The <video> is only mounted once the user clicks play (issue #253).
  // WebKitGTK builds its GStreamer pipeline, audio sink included, as soon as
  // a <video> with a src mounts, whatever preload says; on systems missing a
  // sink plugin (e.g. autoaudiosink) that crashes the whole WebKitWebProcess
  // just from rendering the slide. Keyed on src so editing the path drops
  // back to the placeholder rather than loading the new file unasked.
  // Exports swap the placeholder back for a real <video> via data-video-src
  // (see resolveVideoPlaceholders in exportPdfNative.ts).
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const loaded = !isThumbnail && loadedSrc === embed.src;
  return (
    // stopPropagation so the player's controls don't trigger slide navigation.
    <div className={`sl-video${gateClass ? ` ${gateClass}` : ''}`} data-step={embed.step} onClick={(e) => e.stopPropagation()}>
      {loaded
        ? <video className="sl-video__player" src={embed.src} controls autoPlay playsInline />
        : (
          <button
            type="button"
            className="sl-video__placeholder"
            data-video-src={embed.src}
            disabled={isThumbnail}
            aria-label={t('preview.playVideo')}
            title={!isThumbnail ? t('preview.playVideo') : undefined}
            onClick={() => setLoadedSrc(embed.src)}
          >
            <svg className="sl-video__play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
          </button>
        )}
      {embed.label && <div className="sl-video__label">{embed.label}</div>}
    </div>
  );
}

export function PollEmbed({ embed }: { embed: Extract<SlideElement, { type: 'poll' }> }) {
  const { isThumbnail, textColor, revealThreshold, enteringStep } = useContext(SlideCtx);
  const t = useT();
  // See the matching comment in YoutubeEmbed above — same self-gating
  // rationale, same MediaLayout bypass. (isThumbnail is always true here
  // when revealThreshold would be set at all, so this is a no-op in
  // practice for the branch below, but kept for correctness rather than
  // relying on that being true forever.)
  const gateClass = stepGateClassName(embed.step, revealThreshold, enteringStep);

  if (isThumbnail) {
    return (
      <div className={`sl-poll${gateClass ? ` ${gateClass}` : ''}`} data-step={embed.step}>
        <div className="sl-poll__icon">📊</div>
        <div className="sl-poll__label">{embed.label}</div>
      </div>
    );
  }

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation(); // prevent click bubbling to PresentationOverlay navigation handler
    bestEffort(openUrl(embed.url), 'openUrl');
  };

  return (
    <div
      className={`sl-poll sl-poll--clickable${gateClass ? ` ${gateClass}` : ''}`}
      data-step={embed.step}
      onClick={handleClick}
      title={t('preview.openInBrowserTitle', { url: embed.url })}
    >
      <div className="sl-poll__qr">
        <ErrorBoundary
          fallback={<div className="sl-poll__qr-error">{t('preview.pollQrUnavailable')}</div>}
          onError={(error) => console.error('Poll QR code failed to render:', error)}
        >
          <QRCode value={embed.url} size={160} bgColor="transparent" fgColor={textColor} />
        </ErrorBoundary>
      </div>
      <div className="sl-poll__label">{embed.label}</div>
      <div className="sl-poll__url">{embed.url}</div>
      <div className="sl-poll__open-hint">{t('preview.clickToOpenInBrowser')}</div>
    </div>
  );
}

// ── Syntax-highlighted code block ─────────────────────────────────────────────

export function CodeBlock({ lang, value }: { lang: string; value: string }) {
  const highlighted = useMemo(
    () => lang && hljs.getLanguage(lang)
      ? hljs.highlight(value, { language: lang }).value
      : hljs.highlightAuto(value).value,
    [lang, value],
  );

  return (
    <pre>
      <code
        className={lang ? `language-${lang}` : ''}
        dangerouslySetInnerHTML={{ __html: highlighted }}
      />
    </pre>
  );
}

// ── Progress bar ──────────────────────────────────────────────────────────────

function ProgressBar({ el }: { el: Extract<SlideElement, { type: 'progress' }> }) {
  return (
    <div
      className="sl-progress"
      dangerouslySetInnerHTML={{ __html: progressBarInnerHtml(el.label, el.value) }}
    />
  );
}

// ── Math block ────────────────────────────────────────────────────────────────

export function MathBlock({ value, display, caption, step }: { value: string; display: boolean; caption?: string; step?: number }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(value, { displayMode: display, throwOnError: false });
    } catch {
      return `<code>${value}</code>`;
    }
  }, [value, display]);
  // Only MathLayout (layouts.tsx) passes `step` — it renders this directly,
  // bypassing the StepGate wrapper Elements() would otherwise provide, and a
  // wrapper div here would break .sl-math's width:100% (needs its *immediate*
  // parent to have a definite width). Elements()'s own call site leaves this
  // undefined, since gating already happens one level up there.
  const { revealThreshold, enteringStep } = useContext(SlideCtx);
  const gateClass = stepGateClassName(step, revealThreshold, enteringStep);

  return (
    <>
      <div
        className={`sl-math${display ? ' sl-math--display' : ''}${gateClass ? ` ${gateClass}` : ''}`}
        data-step={step}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {caption && <div className={withClass('sl-caption', gateClass)} data-step={step}>{caption}</div>}
    </>
  );
}

// ── Mermaid diagram ───────────────────────────────────────────────────────────

/**
 * A diagram's rendered outcome for the deck's theme and the current Diagram
 * engine, from the Diagram renderer. A diagram already rendered (by another
 * view, or by an export's prepare step) is there on the very first render.
 * Otherwise it renders and re-renders this component when done; an outcome
 * for an older source or theme is never shown.
 */
function useDiagram(source: string, theme: Theme, id: string): DiagramOutcome | undefined {
  const engine = useSyncExternalStore(diagrams.engine.subscribe, diagrams.engine.current);
  const [late, setLate] = useState<{ source: string; theme: Theme; engine: string; outcome: DiagramOutcome } | null>(null);
  const cached = useMemo(
    () => diagrams.peek(source, theme, id),
    // `late` and `engine` change what the cache holds for these inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [source, theme, id, engine, late],
  );
  useEffect(() => {
    if (cached) return;
    let cancelled = false;
    void diagrams.render(source, theme, id).then((outcome) => {
      if (!cancelled) setLate({ source, theme, engine, outcome });
    });
    return () => { cancelled = true; };
  }, [cached, source, theme, id, engine]);
  if (cached) return cached;
  return late && late.source === source && late.theme === theme && late.engine === engine ? late.outcome : undefined;
}

export function MermaidDiagram({ value, caption }: { value: string; caption?: string }) {
  const { onDiagramReady } = useContext(SlideCtx);
  const { theme } = useDeck();
  const onDiagramReadyRef = useRef(onDiagramReady);
  useEffect(() => { onDiagramReadyRef.current = onDiagramReady; });
  const rawId = useId();
  const outcome = useDiagram(value, theme, `mermaid-${rawId.replace(/[^a-zA-Z0-9]/g, '')}`);
  const svg = outcome && 'svg' in outcome ? inlineSvg(outcome.svg) : '';
  const error = outcome && 'error' in outcome
    ? outcome.error.replace(/^.*?error:?\s*/i, '').slice(0, 120) || 'Diagram error'
    : '';
  const containerRef = useRef<HTMLDivElement>(null);

  // Once the diagram (or its error) is in the DOM, fit the viewBox to what was
  // actually drawn (see fitMermaidViewBox), then tell the slide it is ready, so
  // an export never captures a placeholder. Only an outcome for the current
  // source and theme ever gets here.
  // Once per mount: a slide counts its diagrams' signals, and StrictMode's
  // dev-only double effect run must not count one diagram twice (refs survive
  // that re-run).
  const signalledRef = useRef(false);
  useLayoutEffect(() => {
    if (!outcome) return;
    const svgEl = containerRef.current?.querySelector('svg');
    if (svgEl) fitMermaidViewBox(svgEl);
    if (signalledRef.current) return;
    signalledRef.current = true;
    onDiagramReadyRef.current?.();
  }, [outcome]);

  if (!svg) {
    return (
      <>
        <div
          data-mermaid-src={value}
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            flex: 1, minHeight: 0, fontSize: 'clamp(7px, 1.5cqi, 12px)',
            color: error ? 'var(--sl-text)' : 'var(--sl-accent)', opacity: 0.7,
          }}
        >
          {error ? `⚠ ${error}` : '◇ Diagram'}
        </div>
        {caption && <div className="sl-caption">{caption}</div>}
      </>
    );
  }

  return (
    <>
      <div
        ref={containerRef}
        data-mermaid-src={value}
        className="sl-mermaid"
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      {caption && <div className="sl-caption">{caption}</div>}
    </>
  );
}
