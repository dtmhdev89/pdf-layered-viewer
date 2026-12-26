import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FACET_STYLES,
  extractSelectionNormRects,
  rectOverlapRatio,
  rectsOverlapList,
  resolveFacetStyle,
} from './SvgOverlayLayer.js';
import type { NormRect } from '../types.js';

describe('SvgOverlayLayer helpers', () => {
  it('computes overlap ratio relative to the smaller rectangle', () => {
    const a: NormRect = [0.1, 0.1, 0.5, 0.5];
    const b: NormRect = [0.2, 0.2, 0.4, 0.4];
    expect(rectOverlapRatio(a, b)).toBeCloseTo(1.0, 5);

    const disjoint: NormRect = [0.6, 0.6, 0.8, 0.8];
    expect(rectOverlapRatio(a, disjoint)).toBe(0);
  });

  it('detects overlapping rect lists at >= 65% threshold', () => {
    const existing: NormRect[] = [[0.1, 0.1, 0.3, 0.2]];
    expect(rectsOverlapList([[0.1, 0.1, 0.25, 0.2]], existing)).toBe(true);
    expect(rectsOverlapList([[0.28, 0.1, 0.5, 0.2]], existing)).toBe(false);
  });

  it('provides English defaults and merges partial facet style overrides', () => {
    expect(DEFAULT_FACET_STYLES.definition.label).toBe('Definition');
    const resolved = resolveFacetStyle('warning', {
      warning: { label: 'Caution' },
    });
    expect(resolved.label).toBe('Caution');
    expect(resolved.icon).toBe(DEFAULT_FACET_STYLES.warning.icon);
    expect(resolved.description).toBe(DEFAULT_FACET_STYLES.warning.description);
    expect(resolved.accent).toBe(DEFAULT_FACET_STYLES.warning.accent);
  });

  it('returns null for null or collapsed selections', () => {
    const fakeEl = {} as HTMLElement;
    expect(extractSelectionNormRects(null, fakeEl)).toBeNull();
    expect(
      extractSelectionNormRects(
        { rangeCount: 0, isCollapsed: true } as unknown as Selection,
        fakeEl,
      ),
    ).toBeNull();
  });
});
