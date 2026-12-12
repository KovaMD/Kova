// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { diagramEnginePort, getDiagramEngine, setDiagramEngine } from '../diagramEngine';

describe('the Diagram engine choice', () => {
  beforeEach(() => setDiagramEngine('mermaid'));

  it('notifies subscribers when the user switches engine', () => {
    const listener = vi.fn();
    const unsubscribe = diagramEnginePort.subscribe(listener);
    setDiagramEngine('pele');
    expect(diagramEnginePort.current()).toBe('pele');
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('does nothing when the engine is unchanged', () => {
    const listener = vi.fn();
    const unsubscribe = diagramEnginePort.subscribe(listener);
    setDiagramEngine('mermaid');
    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });

  it("follows a change saved from another window's settings", () => {
    localStorage.setItem('kova:settings', JSON.stringify({ diagramRenderer: 'pele' }));
    window.dispatchEvent(new StorageEvent('storage', { key: 'kova:settings' }));
    expect(getDiagramEngine()).toBe('pele');
    localStorage.removeItem('kova:settings');
  });
});
