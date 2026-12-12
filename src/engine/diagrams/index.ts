// The app's Diagram renderer, wired to the real engines. The Diagram engine
// choice comes through the engine ports (installed by the composition root),
// so this module never reads settings itself.
import { enginePorts } from '../ports';
import { renderWithPele } from '../export/peleRender';
import { svgToPngDataUrl } from '../export/svgToPng';
import { renderWithMermaid } from './mermaid';
import { createDiagramRenderer, type DiagramEngineChoice } from './renderer';

export * from './renderer';

// Read through to the installed port at call time, as ports are installed
// after this module loads.
const engineChoice: DiagramEngineChoice = {
  current: () => enginePorts().diagramEngine.current(),
  subscribe: (listener) => enginePorts().diagramEngine.subscribe(listener),
};

export const diagrams = createDiagramRenderer({
  mermaid: (id, src) => renderWithMermaid(id, src),
  pele: (id, src) => renderWithPele(id, src).svg,
  toPng: (svg, background) => svgToPngDataUrl(svg, background),
}, engineChoice);
