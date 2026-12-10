import { vi } from 'vitest';

/**
 * jsdom does no layout, so OverflowPane always measures 0 and never zooms.
 * This fakes geometry so every pane overflows: content (OverflowPane measures
 * it via a Range) reports 1000px, every element's box 400px. OverflowPane
 * then shrinks for real, which is what decides whether the
 * "Rescaled to fit" badge renders. Returns a restore function.
 */
export function forceOverflow(): () => void {
  const rect = (height: number) => ({
    x: 0, y: 0, top: 0, left: 0, right: 800, bottom: height, width: 800, height,
    toJSON: () => ({}),
  }) as DOMRect;
  const rangeSpy = 'getBoundingClientRect' in Range.prototype
    ? vi.spyOn(Range.prototype, 'getBoundingClientRect').mockImplementation(() => rect(1000))
    : null;
  if (!rangeSpy) {
    Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
      configurable: true, value: () => rect(1000),
    });
  }
  const elSpy = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => rect(400));
  return () => {
    elSpy.mockRestore();
    if (rangeSpy) rangeSpy.mockRestore();
    else delete (Range.prototype as { getBoundingClientRect?: unknown }).getBoundingClientRect;
  };
}

/** Markdown for a deck whose slides all lay out through OverflowPane
 *  (title-content), so forceOverflow() makes each one zoom. */
export const OVERFLOWING_DECK =
  '## Roadmap\n\n- One\n- Two\n- Three\n\n---\n\n## Risks\n\n- Four\n- Five';
