import type { NormPoint, NormRect } from './types.js';

export interface CropBox {
  x0: number;
  y0: number;
  width: number;
  height: number;
}

/**
 * Zero-Drift Coordinate Mapper.
 * Normalizes coordinates to `[0..1]` Top-Left space relative to the rotated CropBox
 * so overlays never drift across zoom (50%-400%), HiDPI DPR, or window resize.
 */
export class CoordinateMapper {
  static clamp01(value: number): number {
    if (Number.isNaN(value)) return 0;
    return Math.min(1, Math.max(0, value));
  }

  static clampNormRect(rect: NormRect): NormRect {
    const x0 = this.clamp01(Math.min(rect[0], rect[2]));
    const y0 = this.clamp01(Math.min(rect[1], rect[3]));
    const x1 = this.clamp01(Math.max(rect[0], rect[2]));
    const y1 = this.clamp01(Math.max(rect[1], rect[3]));
    return [x0, y0, x1, y1];
  }

  /**
   * Convert Top-Left PDF points (e.g. pypdfium2/pdfplumber) to normalized `[0..1]`.
   */
  static topLeftPointsToNorm(
    rect: [number, number, number, number],
    cropBox: CropBox,
  ): NormRect {
    const w = cropBox.width || 1;
    const h = cropBox.height || 1;
    return this.clampNormRect([
      (rect[0] - cropBox.x0) / w,
      (rect[1] - cropBox.y0) / h,
      (rect[2] - cropBox.x0) / w,
      (rect[3] - cropBox.y0) / h,
    ]);
  }

  /**
   * Convert Bottom-Left PDF user-space rect to Top-Left normalized `[0..1]`.
   */
  static pdfUserSpaceToNorm(
    rect: [number, number, number, number],
    cropBox: CropBox,
  ): NormRect {
    const w = cropBox.width || 1;
    const h = cropBox.height || 1;
    const x0 = (rect[0] - cropBox.x0) / w;
    const x1 = (rect[2] - cropBox.x0) / w;
    // Flip Y axis from Bottom-Left to Top-Left
    const y0 = 1 - (rect[3] - cropBox.y0) / h;
    const y1 = 1 - (rect[1] - cropBox.y0) / h;
    return this.clampNormRect([x0, y0, x1, y1]);
  }

  /**
   * Convert normalized `[0..1]` Top-Left rect back to PDF Bottom-Left user-space
   * for exporting annotations via pdf-lib.
   */
  static normToPdfUserSpace(
    normRect: NormRect,
    pdfWidth: number,
    pdfHeight: number,
  ): { x: number; y: number; width: number; height: number } {
    const [nx0, ny0, nx1, ny1] = this.clampNormRect(normRect);
    const x = nx0 * pdfWidth;
    const width = (nx1 - nx0) * pdfWidth;
    const height = (ny1 - ny0) * pdfHeight;
    const y = pdfHeight - ny1 * pdfHeight;
    return { x, y, width, height };
  }

  static normPointToPdfUserSpace(
    point: NormPoint,
    pdfWidth: number,
    pdfHeight: number,
  ): { x: number; y: number } {
    return {
      x: this.clamp01(point[0]) * pdfWidth,
      y: pdfHeight - this.clamp01(point[1]) * pdfHeight,
    };
  }

  static normToViewportPixels(
    normRect: NormRect,
    viewportWidth: number,
    viewportHeight: number,
  ): { left: number; top: number; width: number; height: number } {
    const [nx0, ny0, nx1, ny1] = this.clampNormRect(normRect);
    return {
      left: nx0 * viewportWidth,
      top: ny0 * viewportHeight,
      width: (nx1 - nx0) * viewportWidth,
      height: (ny1 - ny0) * viewportHeight,
    };
  }

  static clientPointToNorm(
    clientX: number,
    clientY: number,
    containerRect: DOMRect,
  ): NormPoint {
    const w = containerRect.width || 1;
    const h = containerRect.height || 1;
    return [
      this.clamp01((clientX - containerRect.left) / w),
      this.clamp01((clientY - containerRect.top) / h),
    ];
  }
}
