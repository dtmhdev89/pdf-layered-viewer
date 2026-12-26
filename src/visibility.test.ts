import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VISIBILITY,
  getHiddenOcgKey,
  normalizeVisibility,
} from './visibility.js';

describe('visibility helpers', () => {
  it('defaults all overlay layers to visible with an empty hiddenOcgIds Set', () => {
    const state = normalizeVisibility();
    expect(state.semanticHighlights).toBe(DEFAULT_VISIBILITY.semanticHighlights);
    expect(state.stickyNotes).toBe(true);
    expect(state.inkStrokes).toBe(true);
    expect(state.popup3d).toBe(true);
    expect(state.hiddenOcgIds).toBeInstanceOf(Set);
    expect(state.hiddenOcgIds.size).toBe(0);
  });

  it('merges partial flags and accepts string[] for hiddenOcgIds', () => {
    const state = normalizeVisibility({
      popup3d: false,
      hiddenOcgIds: ['watermark', 'notes', 'watermark'],
    });
    expect(state.semanticHighlights).toBe(true);
    expect(state.popup3d).toBe(false);
    expect(Array.from(state.hiddenOcgIds).sort()).toEqual(['notes', 'watermark']);
  });

  it('clones input Set so external mutation does not corrupt normalized state', () => {
    const input = new Set(['draft']);
    const state = normalizeVisibility({ hiddenOcgIds: input });
    input.add('other');
    expect(Array.from(state.hiddenOcgIds)).toEqual(['draft']);
  });

  it('produces identical sorted keys for arrays and Sets with the same OCG ids', () => {
    expect(getHiddenOcgKey(undefined)).toBe('');
    expect(getHiddenOcgKey([])).toBe('');
    expect(getHiddenOcgKey(['b', 'a', 'b'])).toBe('a,b');
    expect(getHiddenOcgKey(new Set(['a', 'b']))).toBe('a,b');
  });
});
