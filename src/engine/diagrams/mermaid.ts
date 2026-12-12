// The Mermaid adapter for the Diagram renderer (./renderer.ts): the only
// module that touches the mermaid library.
import mermaid from 'mermaid';
import { SLIDE_W, SLIDE_H_16_9 } from '../constants';
import { DiagramTimeoutError } from './renderer';

// The one Mermaid configuration for every window and export. Mermaid's
// initialize replaces its whole config, so a second call elsewhere would
// silently win; keep this the only one. `antiscript` keeps HTML labels but
// strips scripts; diagram sources can't loosen it (mermaidSource strips
// securityLevel from init directives and frontmatter).
export const MERMAID_CONFIG = { startOnLoad: false, theme: 'base', securityLevel: 'antiscript' } as const;
mermaid.initialize(MERMAID_CONFIG);

/**
 * Mermaid keeps internal global state and cannot handle concurrent render()
 * calls — calling it again while one is already in flight either hangs or
 * rejects. Several places in the app ask for many diagrams at once — the
 * thumbnail panel on file load, and an export preparing the whole deck.
 *
 * Every render() call in the app funnels through this queue so they run one
 * at a time instead of racing. A per-call timeout keeps one hung/invalid
 * diagram from wedging every other diagram in the app for the rest of the
 * session — the queue moves on after the timeout regardless of whether the
 * stuck call ever settles.
 */
const DEFAULT_TIMEOUT_MS = 15_000;

// Some diagram types (Gantt, notably) measure their host element's
// offsetWidth *at render time* to decide their internal coordinate scale
// (mermaid's ganttRenderer does `w = elem.parentElement.offsetWidth`).
// mermaid.render() with no explicit container renders into a scratch div it
// appends straight to `document.body`, so that measurement ends up being
// whatever the *current window's* body happens to be at that instant —
// which differs between the main editor window, a freshly-opened
// presenter/audience WebviewWindow (issue #195), and even between
// keystrokes while editing, since every edit re-renders. Rendering into a
// persistent, fixed-width, off-screen host instead makes that measurement
// deterministic everywhere the app renders Mermaid diagrams (preview,
// thumbnails, presenter/audience windows, PDF/PPTX export). The width
// matches the virtual slide canvas used elsewhere (SLIDE_W in
// engine/constants.ts) so diagrams size themselves
// the same way they're actually displayed.
const RENDER_HOST_ID = 'mermaid-render-host';
const RENDER_HOST_WIDTH = SLIDE_W;
const RENDER_HOST_HEIGHT = SLIDE_H_16_9;

function getRenderHost(): HTMLDivElement {
  let host = document.getElementById(RENDER_HOST_ID) as HTMLDivElement | null;
  if (!host) {
    host = document.createElement('div');
    host.id = RENDER_HOST_ID;
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText = `position: fixed; top: 0; left: -99999px; width: ${RENDER_HOST_WIDTH}px; height: ${RENDER_HOST_HEIGHT}px; overflow: hidden; pointer-events: none;`;
    document.body.appendChild(host);
  }
  return host;
}

let tail: Promise<unknown> = Promise.resolve();

// A macrotask hop before each queued render. Chaining renders purely through
// promise callbacks runs them back to back as microtasks, which never give
// WebKit a chance to paint or handle input in between — a deck with dozens of
// diagrams then freezes the whole window until the queue drains.
const yieldToEventLoop = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Render with Mermaid, one call at a time; rejects with DiagramTimeoutError after `timeoutMs`. */
export function renderWithMermaid(id: string, src: string, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<string> {
  const run = tail.then(yieldToEventLoop).then(() => Promise.race([
    mermaid.render(id, src, getRenderHost()).then(({ svg }) => svg),
    new Promise<never>((_, reject) => setTimeout(() => reject(new DiagramTimeoutError()), timeoutMs)),
  ]));
  // Chain `tail` through a rejection-swallowing branch so a failed/timed-out
  // render still releases the queue for the next caller — the real rejection
  // is preserved and still propagates to whoever awaits `run` below.
  tail = run.catch(() => {});
  return run;
}
