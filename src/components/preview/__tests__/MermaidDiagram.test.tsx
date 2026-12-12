// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { StrictMode, type ReactNode } from 'react';
import { BUILT_IN_THEMES, DEFAULT_THEME, type Theme } from '../../../engine/theme';
import { diagrams, type DiagramOutcome } from '../../../engine/diagrams';
import { DEFAULT_DECK, DeckProvider } from '../DeckContext';
import { SlideCtx } from '../slideContext';
import { MermaidDiagram } from '../elements';

vi.mock('mermaid', () => ({ default: { initialize: vi.fn(), render: vi.fn() } }));

const DARK = BUILT_IN_THEMES.find((t) => t.id === 'dark')!;
const SRC = 'flowchart LR\n  A --> B';

// A Diagram renderer whose renders finish only when the test says so.
const cache = new Map<string, DiagramOutcome>();
const pending = new Map<string, (o: DiagramOutcome) => void>();
const keyOf = (source: string, theme: Theme) => `${theme.id}|${source}`;
async function finish(theme: Theme, outcome: DiagramOutcome) {
  const key = keyOf(SRC, theme);
  cache.set(key, outcome);
  await act(async () => pending.get(key)?.(outcome));
}

beforeEach(() => {
  cache.clear();
  pending.clear();
  vi.spyOn(diagrams, 'peek').mockImplementation((source, theme) => cache.get(keyOf(source, theme)));
  vi.spyOn(diagrams, 'render').mockImplementation((source, theme) =>
    new Promise((resolve) => pending.set(keyOf(source, theme), resolve)));
});
afterEach(() => vi.restoreAllMocks());

function Harness({ theme, onReady, children }: { theme: Theme; onReady: () => void; children: ReactNode }) {
  return (
    <DeckProvider deck={{ ...DEFAULT_DECK, theme }}>
      <SlideCtx.Provider value={{ isThumbnail: false, hideOverflowBadge: true, textColor: '#000', tocNumbered: true, onDiagramReady: onReady }}>
        {children}
      </SlideCtx.Provider>
    </DeckProvider>
  );
}
const view = (theme: Theme, onReady: () => void) => (
  <StrictMode><Harness theme={theme} onReady={onReady}><MermaidDiagram value={SRC} /></Harness></StrictMode>
);

describe('MermaidDiagram', async () => {
  it('shows a placeholder, then the diagram, and signals ready once it is in the DOM', async () => {
    const onReady = vi.fn();
    const { container } = render(view(DEFAULT_THEME, onReady));
    expect(screen.getByText('◇ Diagram')).toBeTruthy();
    expect(onReady).not.toHaveBeenCalled();

    await finish(DEFAULT_THEME, { svg: '<svg width="9" height="9"><g id="light"/></svg>' });
    const svg = container.querySelector('.sl-mermaid svg')!;
    expect(svg.getAttribute('width')).toBe('100%');
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('draws an already-rendered diagram on its first paint', async () => {
    cache.set(keyOf(SRC, DARK), { svg: '<svg><g id="dark"/></svg>' });
    const onReady = vi.fn();
    const { container } = render(view(DARK, onReady));
    expect(container.querySelector('#dark')).toBeTruthy();
    expect(diagrams.render).not.toHaveBeenCalled();
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('never shows or signals a render for a theme that has since changed', async () => {
    const onReady = vi.fn();
    const { container, rerender } = render(view(DEFAULT_THEME, onReady));
    rerender(view(DARK, onReady));

    await finish(DEFAULT_THEME, { svg: '<svg><g id="light"/></svg>' });
    expect(container.querySelector('#light')).toBeNull();
    expect(onReady).not.toHaveBeenCalled();

    await finish(DARK, { svg: '<svg><g id="dark"/></svg>' });
    expect(container.querySelector('#dark')).toBeTruthy();
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('shows the error and still signals ready, so an export is not held up', async () => {
    const onReady = vi.fn();
    render(view(DEFAULT_THEME, onReady));
    await finish(DEFAULT_THEME, { error: 'Parse error on line 2: Expecting NODE' });
    expect(screen.getByText(/⚠/).textContent).toContain('Expecting NODE');
    expect(onReady).toHaveBeenCalledTimes(1);
  });
});
