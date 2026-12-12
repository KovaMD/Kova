import { describe, it, expect, vi } from 'vitest';
import { BUILT_IN_THEMES, DEFAULT_THEME } from '../../theme';
import type { Slide } from '../../types';
import { PeleUnsupportedError } from '../../export/peleRender';
import {
  createDiagramRenderer,
  DiagramTimeoutError,
  inlineSvg,
  retargetSvgIds,
  type DiagramEngine,
  type DiagramRendererAdapters,
} from '../renderer';

const DARK = BUILT_IN_THEMES.find((t) => t.id === 'dark')!;
const FLOW = 'flowchart LR\n  A --> B';

function setup(engine: DiagramEngine = 'mermaid') {
  const state = { engine };
  const listeners = new Set<() => void>();
  const adapters: DiagramRendererAdapters = {
    mermaid: vi.fn(async (id: string, src: string) => `<svg id="${id}"><desc>mermaid:${src}</desc></svg>`),
    pele: vi.fn((id: string, src: string) => `<svg id="${id}"><desc>pele:${src}</desc></svg>`),
    toPng: vi.fn(async (_svg: string, background: string) => ({ dataUrl: `data:image/png;bg=${background}`, aspectRatio: 2 })),
  };
  const renderer = createDiagramRenderer(adapters, {
    current: () => state.engine,
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  });
  const switchTo = (next: DiagramEngine) => { state.engine = next; listeners.forEach((l) => l()); };
  return { renderer, adapters, switchTo };
}

const mermaidSlide = (...values: string[]): Slide =>
  ({ index: 0, elements: values.map((value) => ({ type: 'mermaid', value })) } as unknown as Slide);

describe('Diagram renderer: rendering', () => {
  it('renders with the selected engine, prefixing the theme and sanitising the source', async () => {
    const { renderer, adapters } = setup('mermaid');
    const out = await renderer.render('%%{init: {"securityLevel": "loose"}}%%\n' + FLOW, DEFAULT_THEME);
    expect(out).toEqual({ svg: expect.stringContaining('mermaid:') });
    const src = vi.mocked(adapters.mermaid).mock.calls[0][1];
    expect(src).not.toContain('loose');
    expect(adapters.pele).not.toHaveBeenCalled();
  });

  it('adds the theme init when the diagram has no config of its own', async () => {
    const { renderer, adapters } = setup('pele');
    await renderer.render(FLOW, DARK);
    const src = vi.mocked(adapters.pele).mock.calls[0][1];
    expect(src).toMatch(/^%%\{init: /);
    expect(src).toContain(DARK.colors.accent.replace('#', ''));
  });

  it('falls back from Pele to Mermaid for a diagram type Pele does not know', async () => {
    const { renderer, adapters } = setup('pele');
    vi.mocked(adapters.pele).mockImplementation(() => { throw new PeleUnsupportedError('nope'); });
    expect(await renderer.render(FLOW, DEFAULT_THEME)).toEqual({ svg: expect.stringContaining('mermaid:') });
  });

  it('reports a Pele syntax error rather than retrying with Mermaid', async () => {
    const { renderer, adapters } = setup('pele');
    vi.mocked(adapters.pele).mockImplementation(() => { throw new Error('Parse error on line 2'); });
    expect(await renderer.render(FLOW, DEFAULT_THEME)).toEqual({ error: 'Parse error on line 2' });
    expect(adapters.mermaid).not.toHaveBeenCalled();
  });

  it('re-scopes a requested id onto the SVG', async () => {
    const { renderer } = setup();
    const out = await renderer.render(FLOW, DEFAULT_THEME, 'mermaid-mine');
    expect(out).toEqual({ svg: expect.stringContaining('id="mermaid-mine"') });
  });
});

describe('Diagram renderer: cache', () => {
  it('keys by theme: a theme change is a miss, switching back is a hit', async () => {
    const { renderer, adapters } = setup();
    await renderer.render(FLOW, DEFAULT_THEME);
    expect(renderer.peek(FLOW, DARK)).toBeUndefined();
    await renderer.render(FLOW, DARK);
    await renderer.render(FLOW, DEFAULT_THEME);
    expect(adapters.mermaid).toHaveBeenCalledTimes(2);
  });

  it('keys by engine: switching is a miss, switching back is a hit', async () => {
    const { renderer, adapters, switchTo } = setup('mermaid');
    await renderer.render(FLOW, DEFAULT_THEME);
    switchTo('pele');
    expect(renderer.peek(FLOW, DEFAULT_THEME)).toBeUndefined();
    await renderer.render(FLOW, DEFAULT_THEME);
    switchTo('mermaid');
    expect(renderer.peek(FLOW, DEFAULT_THEME)).toEqual({ svg: expect.stringContaining('mermaid:') });
    expect(adapters.mermaid).toHaveBeenCalledTimes(1);
  });

  it('shares one render between concurrent callers', async () => {
    const { renderer, adapters } = setup();
    const [a, b] = await Promise.all([renderer.render(FLOW, DEFAULT_THEME, 'one'), renderer.render(FLOW, DEFAULT_THEME, 'two')]);
    expect(adapters.mermaid).toHaveBeenCalledTimes(1);
    expect(a).toEqual({ svg: expect.stringContaining('id="one"') });
    expect(b).toEqual({ svg: expect.stringContaining('id="two"') });
  });

  it('remembers a failed diagram, so it is not rendered again', async () => {
    const { renderer, adapters } = setup();
    vi.mocked(adapters.mermaid).mockRejectedValue(new Error('Syntax error in text'));
    expect(await renderer.render(FLOW, DEFAULT_THEME)).toEqual({ error: 'Syntax error in text' });
    expect(renderer.peek(FLOW, DEFAULT_THEME)).toEqual({ error: 'Syntax error in text' });
    await renderer.render(FLOW, DEFAULT_THEME);
    expect(adapters.mermaid).toHaveBeenCalledTimes(1);
  });

  it('does not remember a timeout, so a slow machine can retry', async () => {
    const { renderer, adapters } = setup();
    vi.mocked(adapters.mermaid).mockRejectedValueOnce(new DiagramTimeoutError());
    expect(await renderer.render(FLOW, DEFAULT_THEME)).toEqual({ error: expect.stringMatching(/timed out/i) });
    expect(renderer.peek(FLOW, DEFAULT_THEME)).toBeUndefined();
    expect(await renderer.render(FLOW, DEFAULT_THEME)).toEqual({ svg: expect.any(String) });
  });
});

describe('Diagram renderer: prepare', () => {
  it('renders every diagram in the slides once, after which each one is cached', async () => {
    const { renderer, adapters } = setup();
    const slides = [mermaidSlide(FLOW, 'pie\n  "a": 1'), mermaidSlide(FLOW)];
    await renderer.prepare(slides, DARK);
    expect(adapters.mermaid).toHaveBeenCalledTimes(2);
    expect(renderer.peek(FLOW, DARK)).toEqual({ svg: expect.any(String) });
    expect(renderer.peek('pie\n  "a": 1', DARK)).toEqual({ svg: expect.any(String) });
  });

  it('settles even when a diagram fails', async () => {
    const { renderer, adapters } = setup();
    vi.mocked(adapters.mermaid).mockRejectedValue(new Error('bad'));
    await expect(renderer.prepare([mermaidSlide(FLOW)], DEFAULT_THEME)).resolves.toBeUndefined();
    expect(renderer.peek(FLOW, DEFAULT_THEME)).toEqual({ error: 'bad' });
  });
});

describe('Diagram renderer: toPng', () => {
  it('rasterises the themed SVG over the given background', async () => {
    const { renderer, adapters } = setup();
    expect(await renderer.toPng(FLOW, DARK, '#101010')).toEqual({ dataUrl: 'data:image/png;bg=#101010', aspectRatio: 2 });
    expect(vi.mocked(adapters.toPng).mock.calls[0][0]).toContain('mermaid:');
  });

  it('uses the SVG for the requested theme, never one cached for another', async () => {
    const { renderer, adapters } = setup();
    vi.mocked(adapters.mermaid).mockImplementation(async (id, src) => `<svg id="${id}">${src.includes(DARK.colors.accent.replace('#', '')) ? 'DARK' : 'OTHER'}</svg>`);
    await renderer.render(FLOW, DEFAULT_THEME);
    await renderer.toPng(FLOW, DARK, '#000');
    expect(vi.mocked(adapters.toPng).mock.calls[0][0]).toContain('DARK');
  });

  it('returns null when the diagram cannot be rendered or rasterised', async () => {
    const { renderer, adapters } = setup();
    vi.mocked(adapters.toPng).mockRejectedValueOnce(new Error('canvas'));
    expect(await renderer.toPng(FLOW, DEFAULT_THEME, '#fff')).toBeNull();
    vi.mocked(adapters.mermaid).mockRejectedValue(new Error('bad'));
    expect(await renderer.toPng('graph TD\n  X', DEFAULT_THEME, '#fff')).toBeNull();
  });
});

describe('inlineSvg', () => {
  it('makes the root <svg> fill its box, keeping inner elements untouched', () => {
    const out = inlineSvg('<svg width="300" height="200" style="max-width: 300px;"><rect width="10" height="5"/></svg>');
    expect(out).toBe('<svg width="100%" height="100%"  preserveAspectRatio="xMidYMid meet"><rect width="10" height="5"/></svg>');
  });

  it('keeps an existing preserveAspectRatio', () => {
    expect(inlineSvg('<svg preserveAspectRatio="none"></svg>')).toBe('<svg preserveAspectRatio="none"></svg>');
  });
});

describe('retargetSvgIds', () => {
  const svgFor = (id: string) =>
    `<svg id="${id}" width="10"><style>#${id} .node{fill:red}</style><marker id="${id}_arrow"/><path marker-end="url(#${id}_arrow)"/></svg>`;

  it('re-scopes the root id, style selectors and marker references', () => {
    expect(retargetSvgIds(svgFor('mermaid-r1-1'), 'mermaid-r2-5')).toBe(svgFor('mermaid-r2-5'));
  });

  it('does not touch a longer id that merely starts with the old one', () => {
    const svg = '<svg id="mermaid-r1-1"><g id="mermaid-r1-10"/></svg>';
    expect(retargetSvgIds(svg, 'x')).toBe('<svg id="x"><g id="mermaid-r1-10"/></svg>');
  });

  it('returns the input unchanged when there is no root id', () => {
    expect(retargetSvgIds('<svg width="1"/>', 'x')).toBe('<svg width="1"/>');
  });
});
