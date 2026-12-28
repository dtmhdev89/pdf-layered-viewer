import { describe, expect, it } from 'vitest';
import { AnnotationHistory } from './AnnotationHistory.js';

describe('AnnotationHistory (Undo / Redo)', () => {
  it('supports push, undo, redo, and truncates redo branch on new push', () => {
    const hl1 = { id: 'h1', page: 1, rects: [[0.1, 0.1, 0.3, 0.2] as [number, number, number, number]] };
    const hl2 = { id: 'h2', page: 1, rects: [[0.2, 0.2, 0.4, 0.3] as [number, number, number, number]] };
    const hl3 = { id: 'h3', page: 1, rects: [[0.3, 0.3, 0.5, 0.4] as [number, number, number, number]] };

    const history = new AnnotationHistory();
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);
    expect(history.undo()).toBeNull();
    expect(history.redo()).toBeNull();

    history.push({ highlights: [hl1], notes: [], inks: [] });
    history.push({ highlights: [hl1, hl2], notes: [], inks: [] });
    expect(history.size).toBe(3);
    expect(history.canUndo).toBe(true);

    const undone = history.undo();
    expect(undone?.highlights.map((h) => h.id)).toEqual(['h1']);
    expect(history.canRedo).toBe(true);

    // Pushing after undo discards redo branch (hl2)
    history.push({ highlights: [hl1, hl3], notes: [], inks: [] });
    expect(history.canRedo).toBe(false);
    expect(history.current.highlights.map((h) => h.id)).toEqual(['h1', 'h3']);

    history.undo();
    const redone = history.redo();
    expect(redone?.highlights.map((h) => h.id)).toEqual(['h1', 'h3']);
  });

  it('enforces maxEntries limit and isolates external mutations via cloning', () => {
    const note = {
      id: 'n1',
      page: 1,
      position: [0.5, 0.5] as [number, number],
      text: 'original',
      createdAt: '2026-12-28T00:00:00Z',
    };
    const history = new AnnotationHistory({ highlights: [], notes: [note], inks: [] }, { maxEntries: 3 });

    // External mutation must not alter stored snapshot
    note.text = 'mutated';
    expect(history.current.notes[0].text).toBe('original');

    history.push({ highlights: [], notes: [], inks: [{ id: 'i1', page: 1, points: [[0, 0], [1, 1]], pressures: [0.3, 0.8] }] });
    history.push({ highlights: [], notes: [], inks: [] });
    history.push({ highlights: [], notes: [], inks: [{ id: 'i2', page: 1, points: [[0, 0], [0.5, 0.5]] }] });
    expect(history.size).toBe(3);

    history.reset({ highlights: [], notes: [], inks: [] });
    expect(history.size).toBe(1);
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);
  });
});
