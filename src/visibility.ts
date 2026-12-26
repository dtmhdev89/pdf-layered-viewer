import type { LayerVisibilityInput, LayerVisibilityState } from './types.js';

/** Default layer visibility: all overlay layers enabled, no OCG layers hidden. */
export const DEFAULT_VISIBILITY: Readonly<Omit<LayerVisibilityState, 'hiddenOcgIds'>> = {
  semanticHighlights: true,
  stickyNotes: true,
  inkStrokes: true,
  popup3d: true,
};

/**
 * Normalizes a partial `LayerVisibilityInput` into a full `LayerVisibilityState`.
 * Accepts `string[]`, `Set<string>`, or any `Iterable<string>` for `hiddenOcgIds`.
 */
export function normalizeVisibility(input?: LayerVisibilityInput): LayerVisibilityState {
  const hiddenSet =
    input?.hiddenOcgIds instanceof Set
      ? new Set(input.hiddenOcgIds)
      : new Set(input?.hiddenOcgIds ?? []);
  return {
    semanticHighlights: input?.semanticHighlights ?? DEFAULT_VISIBILITY.semanticHighlights,
    stickyNotes: input?.stickyNotes ?? DEFAULT_VISIBILITY.stickyNotes,
    inkStrokes: input?.inkStrokes ?? DEFAULT_VISIBILITY.inkStrokes,
    popup3d: input?.popup3d ?? DEFAULT_VISIBILITY.popup3d,
    hiddenOcgIds: hiddenSet,
  };
}

/**
 * Produces a stable string key for `hiddenOcgIds` so React effects avoid
 * unnecessary re-renders when callers pass inline arrays or `new Set()`.
 */
export function getHiddenOcgKey(hiddenOcgIds?: Iterable<string>): string {
  if (!hiddenOcgIds) return '';
  return Array.from(new Set(hiddenOcgIds)).sort().join(',');
}
