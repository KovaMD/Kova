// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import mermaid from 'mermaid';
import { renderWithMermaid, MERMAID_CONFIG } from '../mermaid';
import { DiagramTimeoutError } from '../renderer';

vi.mock('mermaid', () => ({
  default: { initialize: vi.fn(), render: vi.fn().mockResolvedValue({ svg: '<svg></svg>' }) },
}));

// The only mermaid.initialize in the app: a second call anywhere would
// silently replace this config, so it is pinned here.
describe('Mermaid configuration', () => {
  it('is initialised once, with scripts stripped from labels', () => {
    expect(mermaid.initialize).toHaveBeenCalledTimes(1);
    expect(mermaid.initialize).toHaveBeenCalledWith(MERMAID_CONFIG);
    expect(MERMAID_CONFIG).toEqual({ startOnLoad: false, theme: 'base', securityLevel: 'antiscript' });
  });
});

describe('renderWithMermaid', () => {
  beforeEach(() => vi.mocked(mermaid.render).mockReset());

  it('runs one render at a time', async () => {
    let release!: () => void;
    vi.mocked(mermaid.render).mockReturnValueOnce(new Promise((resolve) => {
      release = () => resolve({ svg: '<svg>1</svg>' } as Awaited<ReturnType<typeof mermaid.render>>);
    }));
    vi.mocked(mermaid.render).mockResolvedValueOnce({ svg: '<svg>2</svg>' } as Awaited<ReturnType<typeof mermaid.render>>);
    const first = renderWithMermaid('a', 'graph TD\nA');
    const second = renderWithMermaid('b', 'graph TD\nB');
    await vi.waitFor(() => expect(mermaid.render).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 5));
    expect(mermaid.render).toHaveBeenCalledTimes(1);
    release();
    expect(await first).toBe('<svg>1</svg>');
    expect(await second).toBe('<svg>2</svg>');
  });

  it('gives up with a DiagramTimeoutError and frees the queue', async () => {
    vi.mocked(mermaid.render).mockReturnValueOnce(new Promise(() => {}));
    await expect(renderWithMermaid('hang', 'graph TD\nA', 10)).rejects.toBeInstanceOf(DiagramTimeoutError);
    vi.mocked(mermaid.render).mockResolvedValueOnce({ svg: '<svg/>' } as Awaited<ReturnType<typeof mermaid.render>>);
    expect(await renderWithMermaid('next', 'graph TD\nB')).toBe('<svg/>');
  });
});

// Regression tests for issue #195: Mermaid's Gantt renderer measures its host
// element's offsetWidth at render time to pick its internal scale. Without an
// explicit container, mermaid.render() falls through to document.body, so
// that measurement (and therefore the diagram's scale) depended on whichever
// window happened to be rendering it and how it was sized at that instant —
// these tests pin down the fixed-size container that replaces that reliance.
describe('renderWithMermaid render host', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    document.body.style.width = '';
    vi.mocked(mermaid.render).mockReset();
    vi.mocked(mermaid.render).mockResolvedValue({ svg: '<svg></svg>' } as Awaited<ReturnType<typeof mermaid.render>>);
  });

  it('passes a fixed-size, off-screen container as the 3rd argument instead of leaving it undefined', async () => {
    await renderWithMermaid('test-id', 'graph TD\nA-->B');

    expect(mermaid.render).toHaveBeenCalledTimes(1);
    const container = vi.mocked(mermaid.render).mock.calls[0][2] as HTMLElement;
    expect(container).toBeInstanceOf(HTMLElement);
    expect(container.style.width).toBe('960px');
    expect(container.style.height).toBe('540px');
    // Off-screen and out of normal flow, so it never affects real layout.
    expect(container.style.position).toBe('fixed');
    expect(container.style.left).toBe('-99999px');
    expect(document.body.contains(container)).toBe(true);
  });

  it('reuses the same host element across renders instead of creating one per call', async () => {
    await renderWithMermaid('id-1', 'graph TD\nA-->B');
    await renderWithMermaid('id-2', 'graph TD\nC-->D');

    const calls = vi.mocked(mermaid.render).mock.calls;
    expect(calls[1][2]).toBe(calls[0][2]);
    expect(document.querySelectorAll('#mermaid-render-host').length).toBe(1);
  });

  it('gives the container the same fixed dimensions no matter how document.body is sized at render time', async () => {
    document.body.style.width = '1400px';
    await renderWithMermaid('wide', 'graph TD\nA-->B');
    const wideContainer = vi.mocked(mermaid.render).mock.calls[0][2] as HTMLElement;

    document.body.style.width = '80px';
    await renderWithMermaid('narrow', 'graph TD\nA-->B');
    const narrowContainer = vi.mocked(mermaid.render).mock.calls[1][2] as HTMLElement;

    // Same element, so trivially the same style — the point is that neither
    // render picked up document.body's width (1400px / 80px) at all.
    expect(narrowContainer).toBe(wideContainer);
    expect(narrowContainer.style.width).toBe('960px');
  });
});
