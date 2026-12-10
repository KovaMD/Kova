import { describe, expect, it } from 'vitest';
import { findFitZoom, FIT_ZOOM_FLOOR } from '../fitZoom';

describe('findFitZoom', () => {
  it('finds the largest zoom whose content fits (linear content)', () => {
    // 500px of content into 400px: fits at 0.8.
    const z = findFitZoom((zoom) => 500 * zoom, 400);
    expect(z).toBeLessThanOrEqual(401 / 500); // within the 1px slack
    expect(z).toBeGreaterThan(0.79);
  });

  it('treats stretched content measuring a fraction over the rounded available height as fitting', () => {
    // A flex:1 child (code layout block, Mermaid, image) fills the pane once
    // the content fits, so it measures the unrounded box (439.23) while the
    // caller's availH is rounded (439). This used to fail every step and
    // drop to the floor.
    const measure = (zoom: number) => Math.max(439.23, 578 * zoom);
    const z = findFitZoom(measure, 439);
    expect(z).toBeGreaterThan(0.75);
    expect(z).toBeLessThanOrEqual(440 / 578); // within the 1px slack
  });

  it('bottoms out at the floor for content that never fits', () => {
    expect(findFitZoom(() => 10_000, 400)).toBe(FIT_ZOOM_FLOOR);
  });
});
