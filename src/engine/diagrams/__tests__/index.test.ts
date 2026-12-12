// @vitest-environment jsdom
// The app's Diagram renderer wired to the real Pele and a mocked Mermaid,
// with the Diagram engine choice coming through the engine port.
import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import mermaid from 'mermaid';
import { enginePorts, installEnginePorts } from '../../ports';
import { DEFAULT_THEME } from '../../theme';
import { diagrams } from '..';

vi.mock('mermaid', () => ({
  default: { initialize: vi.fn(), render: vi.fn() },
}));

const MERMAID_SVG = '<svg><g class="mermaid-output"/></svg>';
let engine: 'pele' | 'mermaid' = 'mermaid';
const listeners = new Set<() => void>();
const before = enginePorts();
const use = (next: 'pele' | 'mermaid') => { engine = next; listeners.forEach((l) => l()); };

describe('diagrams (the app\'s Diagram renderer)', () => {
  beforeEach(() => {
    installEnginePorts({
      ...before,
      diagramEngine: { current: () => engine, subscribe: (l) => { listeners.add(l); return () => listeners.delete(l); } },
    });
    use('mermaid');
    vi.mocked(mermaid.render).mockReset();
    vi.mocked(mermaid.render).mockResolvedValue({ svg: MERMAID_SVG } as Awaited<ReturnType<typeof mermaid.render>>);
  });
  afterAll(() => installEnginePorts(before));

  it('renders with Pele, not Mermaid, when the port says Pele', async () => {
    use('pele');
    const out = await diagrams.render('flowchart LR\n  Pele --> One', DEFAULT_THEME);
    expect(out).toEqual({ svg: expect.stringContaining('class="pele pele-flowchart"') });
    expect(mermaid.render).not.toHaveBeenCalled();
  });

  it("skips Mermaid's queue, so a hung Mermaid render does not hold Pele up", async () => {
    let release!: () => void;
    vi.mocked(mermaid.render).mockReturnValue(new Promise((resolve) => {
      release = () => resolve({ svg: MERMAID_SVG } as Awaited<ReturnType<typeof mermaid.render>>);
    }));
    const stuck = diagrams.render('flowchart LR\n  Stuck --> Here', DEFAULT_THEME);
    await vi.waitFor(() => expect(mermaid.render).toHaveBeenCalled());

    use('pele');
    expect(await diagrams.render('flowchart LR\n  Pele --> Two', DEFAULT_THEME)).toEqual({ svg: expect.stringContaining('pele-flowchart') });

    // Free the shared queue so later tests aren't stuck behind it.
    release();
    await stuck;
  });

  it('falls back to Mermaid for a diagram type Pele does not know', async () => {
    use('pele');
    expect(await diagrams.render('notADiagram\n  x', DEFAULT_THEME)).toEqual({ svg: MERMAID_SVG });
    expect(mermaid.render).toHaveBeenCalledTimes(1);
  });

  it('reports a Pele syntax error rather than retrying with Mermaid', async () => {
    use('pele');
    const out = await diagrams.render('flowchart LR\n  A -->', DEFAULT_THEME);
    expect(out).toEqual({ error: expect.stringMatching(/parse error/i) });
    expect(mermaid.render).not.toHaveBeenCalled();
  });

  it('follows the port when the user switches engine', async () => {
    const src = 'flowchart LR\n  Switch --> Engine';
    expect(await diagrams.render(src, DEFAULT_THEME)).toEqual({ svg: MERMAID_SVG });
    use('pele');
    expect(diagrams.peek(src, DEFAULT_THEME)).toBeUndefined();
    expect(diagrams.engine.current()).toBe('pele');
  });
});
