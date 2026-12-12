// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { exportToPptx } from '../pptx';
import { DEFAULT_THEME } from '../../theme';
import type { Slide, SlideElement } from '../../types';
import { deckFor } from '../../../test/deckFor';

function para(html: string, text = html.replace(/<[^>]+>/g, '')): SlideElement {
  return { type: 'paragraph', text, html };
}

function makeSlide(elements: SlideElement[]): Slide {
  return {
    index: 0, raw: '', title: 'Title', titleLevel: 2,
    elements, speakerNotes: '', references: [], layout: 'title-content', hidden: false,
  };
}

async function slideXml(slide: Slide): Promise<string> {
  const res = await exportToPptx(deckFor([slide], {}, DEFAULT_THEME));
  const zip = await JSZip.loadAsync(res.base64, { base64: true });
  return zip.file('ppt/slides/slide1.xml')!.async('string');
}

describe('exportPptx icon shortcodes (issue #263)', () => {
  it('gives an icon span its own fontFace, not the body/code font', async () => {
    const xml = await slideXml(makeSlide([para('Ship it <span class="sl-icon">&#xf135;</span>!')]));
    expect(xml).toContain('');
    // The bundled font's public family name, which a recipient can install;
    // "Kova Icons" only exists inside the app.
    expect(xml).toMatch(/typeface="Symbols Nerd Font"/);
    expect(xml).not.toMatch(/typeface="Kova Icons"/);
  });
});
