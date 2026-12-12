// The app's Diagram engine choice (Pele or Mermaid), backed by settings. It
// reaches the engine as the `diagramEngine` port (see enginePorts.ts), so the
// engine never reads settings itself. Held at module level because the
// Diagram renderer runs outside React; MermaidDiagram subscribes so open
// diagrams re-render when it changes.
import { loadSettings, type DiagramRenderer } from '../store/settings';
import type { DiagramEnginePort } from '../engine/ports';

let current: DiagramRenderer = loadSettings().diagramRenderer;
const listeners = new Set<() => void>();

export function getDiagramEngine(): DiagramRenderer {
  return current;
}

/** Switch engine. The Diagram renderer's cache is keyed by engine, so nothing goes stale. */
export function setDiagramEngine(next: DiagramRenderer): void {
  if (next === current) return;
  current = next;
  listeners.forEach((l) => l());
}

export function subscribeDiagramEngine(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const diagramEnginePort: DiagramEnginePort = {
  current: getDiagramEngine,
  subscribe: subscribeDiagramEngine,
};

// Presenter and audience windows are separate webviews sharing localStorage;
// follow a change saved from the main window's settings.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === 'kova:settings') setDiagramEngine(loadSettings().diagramRenderer);
  });
}
