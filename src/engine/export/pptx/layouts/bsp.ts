import { bspPanes } from '../../../layout/elementGrouping';
import { estimateElementLines } from '../../../layout/autoLayout';
import type { SlideElement } from '../../../types';
import type { SlideRenderContext } from '../context';
import { hex } from '../colour';
import { firstFont } from '../fonts';
import { M, W } from '../geometry';
import { addElements } from '../elements';

const STACK_GAP = 0.2;

/** Rough rendered height of a group, in lines. estimateElementLines counts a
 *  code block as 2 whatever its length, so count its source lines here (plus
 *  one for the language badge/padding). */
function groupWeight(group: SlideElement[]): number {
  const lines = group.reduce(
    (n, el) => n + (el.type === 'code' ? el.value.split('\n').length + 1 : estimateElementLines(el)),
    0,
  );
  return Math.max(2, lines);
}

/** Heights for groups stacked down bsp's right column: proportional to
 *  their estimated content rather than an even split, so a long code block
 *  isn't crushed into half the column beside a two-line list. */
export function bspStackHeights(groups: SlideElement[][], totalH: number, gap: number): number[] {
  const weights = groups.map(groupWeight);
  const sum = weights.reduce((a, b) => a + b, 0);
  const avail = totalH - gap * (groups.length - 1);
  return weights.map((w) => (avail * w) / sum);
}

export function addBspSlide(ctx: SlideRenderContext) {
  const { s, slide, theme: t } = ctx;
  const { y: cy, h: ch } = ctx.area;
  s.background = { fill: hex(t.colors.background) };
  const hh = slide.title ? 0.65 : 0;
  if (slide.title) {
    s.addText(slide.title, {
      x: M, y: cy, w: W - M * 2, h: hh,
      fontSize: 24, bold: true,
      color: ctx.colours.heading,
      fontFace: firstFont(t.fonts.title),
      align: t.layout.heading_align, wrap: true, shrinkText: true,
    });
  }
  const bodyY = cy + hh + 0.1;
  const bodyH = ch - hh - 0.1;
  const GAP   = 0.3;
  const colW  = (W - M * 2 - GAP) / 2;

  // Same placement as the preview (bspPanes).
  const panes = bspPanes(slide.elements);
  if (!panes) {
    addElements(ctx, slide.elements, { x: M, y: bodyY, w: W - M * 2, h: bodyH });
    return;
  }

  addElements(ctx, panes.left, { x: M, y: bodyY, w: colW, h: bodyH });

  // Each right-hand group gets its own box (addElements only draws code and
  // callouts richly when they're alone in one), sized to its content. Every
  // group is placed: the old even split silently dropped the third onwards.
  const heights = bspStackHeights(panes.right, bodyH, STACK_GAP);
  let y = bodyY;
  panes.right.forEach((group, i) => {
    addElements(ctx, group, { x: M + colW + GAP, y, w: colW, h: heights[i] });
    y += heights[i] + STACK_GAP;
  });
}
