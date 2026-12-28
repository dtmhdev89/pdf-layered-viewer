import { describe, expect, it } from 'vitest';
import { computeEffectiveScale, getSpreadPages } from './layout.js';

describe('layout helpers', () => {
  it('computes fixed, fit-width, fit-page, and auto scales with clamping', () => {
    expect(
      computeEffectiveScale({
        scaleMode: 1.75,
        containerWidth: 800,
        containerHeight: 900,
        pageWidth: 600,
        pageHeight: 800,
      }),
    ).toBe(1.75);

    expect(
      computeEffectiveScale({
        scaleMode: 9,
        containerWidth: 800,
        containerHeight: 900,
        pageWidth: 600,
        pageHeight: 800,
      }),
    ).toBe(4);

    expect(
      computeEffectiveScale({
        scaleMode: 'fit-width',
        containerWidth: 932,
        containerHeight: 800,
        pageWidth: 600,
        pageHeight: 800,
      }),
    ).toBeCloseTo(1.5, 3);

    expect(
      computeEffectiveScale({
        scaleMode: 'fit-page',
        containerWidth: 1232,
        containerHeight: 432,
        pageWidth: 600,
        pageHeight: 800,
      }),
    ).toBeCloseTo(0.5, 3);

    // Auto caps at 1.25 on wide screens
    expect(
      computeEffectiveScale({
        scaleMode: 'auto',
        containerWidth: 1600,
        containerHeight: 1000,
        pageWidth: 600,
        pageHeight: 800,
      }),
    ).toBe(1.25);
  });

  it('pairs pages cleanly in two-page spread mode with page 1 as solo cover', () => {
    expect(getSpreadPages(1, 6, 'single')).toEqual([1]);
    expect(getSpreadPages(3, 6, 'single')).toEqual([3]);
    expect(getSpreadPages(1, 6, 'two-page')).toEqual([1]);
    expect(getSpreadPages(2, 6, 'two-page')).toEqual([2, 3]);
    expect(getSpreadPages(3, 6, 'two-page')).toEqual([2, 3]);
    expect(getSpreadPages(4, 6, 'two-page')).toEqual([4, 5]);
    expect(getSpreadPages(6, 6, 'two-page')).toEqual([6]);
  });
});
