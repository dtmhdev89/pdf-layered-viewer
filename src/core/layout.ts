import type { PageSpreadMode, ScaleMode } from '../types.js';

export interface ComputeEffectiveScaleInput {
  scaleMode: ScaleMode;
  containerWidth: number;
  containerHeight: number;
  pageWidth: number;
  pageHeight: number;
  /** Horizontal padding subtracted from `containerWidth`. @default 32 */
  paddingX?: number;
  /** Vertical padding subtracted from `containerHeight`. @default 32 */
  paddingY?: number;
  /** Lower clamp bound. @default 0.5 */
  minScale?: number;
  /** Upper clamp bound. @default 4.0 */
  maxScale?: number;
}

/**
 * Computes a concrete numeric scale factor from a `ScaleMode` (`number | 'fit-width' | 'fit-page' | 'auto'`).
 */
export function computeEffectiveScale(input: ComputeEffectiveScaleInput): number {
  const minScale = input.minScale ?? 0.5;
  const maxScale = input.maxScale ?? 4.0;
  const clamp = (v: number) => Math.min(maxScale, Math.max(minScale, +v.toFixed(3)));

  if (typeof input.scaleMode === 'number') {
    return clamp(Number.isFinite(input.scaleMode) ? input.scaleMode : 1.2);
  }

  const pageW = input.pageWidth > 0 ? input.pageWidth : 612;
  const pageH = input.pageHeight > 0 ? input.pageHeight : 792;
  const availW = Math.max(100, input.containerWidth - (input.paddingX ?? 32));
  const availH = Math.max(100, input.containerHeight - (input.paddingY ?? 32));

  const fitWidth = availW / pageW;
  const fitPage = Math.min(availW / pageW, availH / pageH);

  switch (input.scaleMode) {
    case 'fit-width':
      return clamp(fitWidth);
    case 'fit-page':
      return clamp(fitPage);
    case 'auto':
      // Caps auto zoom at 1.25 so short desktop pages aren't blown up excessively
      return clamp(Math.min(fitWidth, 1.25));
    default:
      return 1.2;
  }
}

/**
 * Returns the 1-indexed page numbers visible together for a given spread mode.
 * In `'two-page'` mode, page 1 renders solo as a cover, followed by `[2, 3]`, `[4, 5]`, etc.
 */
export function getSpreadPages(
  pageNumber: number,
  numPages: number,
  spreadMode: PageSpreadMode = 'single',
): number[] {
  const total = Math.max(1, numPages);
  const p = Math.min(Math.max(1, Math.round(pageNumber)), total);
  if (spreadMode !== 'two-page' || p === 1 || total === 1) {
    return [p];
  }
  const left = p % 2 === 0 ? p : p - 1;
  const right = left + 1;
  return right <= total ? [left, right] : [left];
}
