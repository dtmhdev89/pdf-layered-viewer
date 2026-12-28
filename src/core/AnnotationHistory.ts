import type { HighlightItem, InkStrokeItem, StickyNoteItem } from '../types.js';

/**
 * Immutable snapshot of editable viewer annotations tracked by `AnnotationHistory`.
 */
export interface AnnotationSnapshot {
  highlights: HighlightItem[];
  notes: StickyNoteItem[];
  inks: InkStrokeItem[];
}

export interface AnnotationHistoryOptions {
  /** Maximum number of undo snapshots retained in memory. @default 100 */
  maxEntries?: number;
}

function cloneSnapshot(snap: AnnotationSnapshot): AnnotationSnapshot {
  return {
    highlights: snap.highlights.map((h) => ({
      ...h,
      rects: h.rects.map((r) => [...r] as [number, number, number, number]),
    })),
    notes: snap.notes.map((n) => ({
      ...n,
      position: [n.position[0], n.position[1]],
    })),
    inks: snap.inks.map((i) => ({
      ...i,
      points: i.points.map((p) => [p[0], p[1]] as [number, number]),
      ...(i.pressures ? { pressures: [...i.pressures] } : {}),
    })),
  };
}

/**
 * Lightweight framework-agnostic Undo/Redo command stack for highlights,
 * sticky notes, and freehand ink strokes.
 *
 * @example
 * ```ts
 * import { AnnotationHistory } from 'pdf-layered-viewer';
 *
 * const history = new AnnotationHistory({ highlights: [], notes: [], inks: [] });
 * history.push({ highlights: [hl1], notes: [], inks: [] });
 * const prev = history.undo();
 * const next = history.redo();
 * ```
 */
export class AnnotationHistory {
  private entries: AnnotationSnapshot[];
  private cursor = 0;
  private maxEntries: number;

  constructor(
    initial: AnnotationSnapshot = { highlights: [], notes: [], inks: [] },
    options: AnnotationHistoryOptions = {},
  ) {
    this.maxEntries = Math.max(2, options.maxEntries ?? 100);
    this.entries = [cloneSnapshot(initial)];
  }

  get current(): AnnotationSnapshot {
    return cloneSnapshot(this.entries[this.cursor]);
  }

  get canUndo(): boolean {
    return this.cursor > 0;
  }

  get canRedo(): boolean {
    return this.cursor < this.entries.length - 1;
  }

  get size(): number {
    return this.entries.length;
  }

  /** Pushes a new snapshot, discarding any redo branch ahead of the current cursor. */
  push(snapshot: AnnotationSnapshot): AnnotationSnapshot {
    if (this.cursor < this.entries.length - 1) {
      this.entries = this.entries.slice(0, this.cursor + 1);
    }
    this.entries.push(cloneSnapshot(snapshot));
    if (this.entries.length > this.maxEntries) {
      const overflow = this.entries.length - this.maxEntries;
      this.entries.splice(0, overflow);
    }
    this.cursor = this.entries.length - 1;
    return this.current;
  }

  /** Steps back one snapshot if available and returns the resulting state (or `null`). */
  undo(): AnnotationSnapshot | null {
    if (!this.canUndo) return null;
    this.cursor -= 1;
    return this.current;
  }

  /** Steps forward one snapshot if available and returns the resulting state (or `null`). */
  redo(): AnnotationSnapshot | null {
    if (!this.canRedo) return null;
    this.cursor += 1;
    return this.current;
  }

  /** Replaces the entire history with a single fresh baseline snapshot. */
  reset(snapshot: AnnotationSnapshot): AnnotationSnapshot {
    this.entries = [cloneSnapshot(snapshot)];
    this.cursor = 0;
    return this.current;
  }
}
