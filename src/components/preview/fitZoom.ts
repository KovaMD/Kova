/** Smallest zoom OverflowPane will apply. Safe this low because CSS zoom
 *  reflows properly at any size: small-but-complete text beats clipping the
 *  bottom of genuinely excessive content off entirely. */
export const FIT_ZOOM_FLOOR = 0.15;

/** Sub-pixel slack when comparing measured content to the available height.
 *  availH is rounded by the caller, but content containing a flex:1 child
 *  (the code layout's block, Mermaid, images) stretches to the unrounded box
 *  once it fits, so it measures a fraction over. Without slack every step
 *  of the search "fails" and the result collapses to the floor. */
const FIT_TOLERANCE_PX = 1;

/**
 * Binary searches for the largest zoom in [FIT_ZOOM_FLOOR, 1] at which
 * `measure(zoom)` (rendered content height at that zoom) fits in `availH`.
 *
 * A search rather than one linear guess (availH / contentH) because zoom
 * reflows: height isn't a linear function of it, since text reflowed smaller
 * packs tighter than a pure geometric scale predicts. A single guess
 * systematically under-shrinks and leaves unused space that reads as a gap.
 */
export function findFitZoom(measure: (zoom: number) => number, availH: number): number {
  let lo = FIT_ZOOM_FLOOR, hi = 1;
  for (let i = 0; i < 8; i++) {
    const mid = (lo + hi) / 2;
    if (measure(mid) > availH + FIT_TOLERANCE_PX) hi = mid; else lo = mid;
  }
  return lo;
}
