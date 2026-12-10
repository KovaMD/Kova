import { describe, expect, it } from 'vitest';
import type { SlideElement } from '../../../types';
import { bspStackHeights } from '../layouts/bsp';

const list: SlideElement = {
  type: 'list', ordered: false,
  items: [{ text: 'a', html: '<p>a</p>', children: [] }, { text: 'b', html: '<p>b</p>', children: [] }],
};
const code = (lines: number): SlideElement => ({
  type: 'code', lang: 'py', value: Array.from({ length: lines }, (_, i) => `x${i} = ${i}`).join('\n'),
});

describe('bspStackHeights', () => {
  it('fills the column exactly, net of the gaps between boxes', () => {
    const hs = bspStackHeights([[list], [code(22)], [list]], 4, 0.2);
    expect(hs).toHaveLength(3);
    expect(hs.reduce((a, b) => a + b, 0)).toBeCloseTo(4 - 0.2 * 2);
  });

  it('gives a long code block far more height than a short list (not 50/50)', () => {
    const [listH, codeH] = bspStackHeights([[list], [code(22)]], 4, 0.2);
    expect(codeH).toBeGreaterThan(listH * 4);
  });

  it('splits evenly between groups of equal weight', () => {
    const [a, b] = bspStackHeights([[list], [list]], 4, 0.2);
    expect(a).toBeCloseTo(b);
  });
});
