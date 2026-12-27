import type { NormPoint, NormRect } from './types.js';

export type PageRotation = 0 | 90 | 180 | 270;

export interface CropBox {
  x0: number;
  y0: number;
  width: number;
  height: number;
}

/**
 * Zero-Drift Coordinate Mapper.
 * Normalizes coordinates to `[0..1]` Top-Left space relative to the rotated CropBox
 * so overlays never drift across zoom (50%-400%), HiDPI DPR, page rotation, or window resize.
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
   * Normalizes any degree angle into a valid PDF clockwise rotation (`0 | 90 | 180 | 270`).
   */
  static normalizeRotation(degrees = 0): PageRotation {
    const snapped = (((Math.round(degrees / 90) * 90) % 360) + 360) % 360;
    if (snapped === 90 || snapped === 180 || snapped === 270) return snapped;
    return 0;
  }

  /**
   * Maps a normalized `[0..1]` Top-Left point from unrotated CropBox space
   * to rotated display space (clockwise degrees).
   */
  static rotateNormPoint(point: NormPoint, rotation: number = 0): NormPoint {
    const x = this.clamp01(point[0]);
    const y = this.clamp01(point[1]);
    switch (this.normalizeRotation(rotation)) {
      case 90:
        return [1 - y, x];
      case 180:
        return [1 - x, 1 - y];
      case 270:
        return [y, 1 - x];
      default:
        return [x, y];
    }
  }

  /**
   * Maps a normalized `[0..1]` Top-Left point from rotated display space
   * back to unrotated CropBox space (inverse of `rotateNormPoint`).
   */
  static unrotateNormPoint(point: NormPoint, rotation: number = 0): NormPoint {
    const x = this.clamp01(point[0]);
    const y = this.clamp01(point[1]);
    switch (this.normalizeRotation(rotation)) {
      case 90:
        return [y, 1 - x];
      case 180:
        return [1 - x, 1 - y];
      case 270:
        return [1 - y, x];
      default:
        return [x, y];
    }
  }

  /**
   * Maps a normalized rectangle from unrotated CropBox space to rotated display space.
   */
  static rotateNormRect(rect: NormRect, rotation: number = 0): NormRect {
    const [x0, y0, x1, y1] = this.clampNormRect(rect);
    const p1 = this.rotateNormPoint([x0, y0], rotation);
    const p2 = this.rotateNormPoint([x1, y1], rotation);
    return this.clampNormRect([p1[0], p1[1], p2[0], p2[1]]);
  }

  /**
   * Maps a normalized rectangle from rotated display space back to unrotated CropBox space.
   */
  static unrotateNormRect(rect: NormRect, rotation: number = 0): NormRect {
    const [x0, y0, x1, y1] = this.clampNormRect(rect);
    const p1 = this.unrotateNormPoint([x0, y0], rotation);
    const p2 = this.unrotateNormPoint([x1, y1], rotation);
    return this.clampNormRect([p1[0], p1[1], p2[0], p2[1]]);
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
   * Convert Bottom-Left PDF user-space rect to Top-Left normalized `[0..1]`,
   * accounting for CropBox offset and optional clockwise page rotation.
   */
  static pdfUserSpaceToNorm(
    rect: [number, number, number, number],
    cropBox: CropBox,
    rotation: number = 0,
  ): NormRect {
    const w = cropBox.width || 1;
    const h = cropBox.height || 1;
    const x0 = (rect[0] - cropBox.x0) / w;
    const x1 = (rect[2] - cropBox.x0) / w;
    // Flip Y axis from Bottom-Left to Top-Left
    const y0 = 1 - (rect[3] - cropBox.y0) / h;
    const y1 = 1 - (rect[1] - cropBox.y0) / h;
    return this.rotateNormRect([x0, y0, x1, y1], rotation);
  }

  /**
   * Convert normalized `[0..1]` Top-Left rect back to PDF Bottom-Left user-space
   * (origin at `[0, 0]`) for exporting annotations via pdf-lib.
   */
  static normToPdfUserSpace(
    normRect: NormRect,
    pdfWidth: number,
    pdfHeight: number,
    rotation: number = 0,
  ): { x: number; y: number; width: number; height: number } {
    return this.normToPdfCropBoxSpace(
      normRect,
      { x0: 0, y0: 0, width: pdfWidth, height: pdfHeight },
      rotation,
    );
  }

  /**
   * Convert normalized `[0..1]` Top-Left display rect back to unrotated PDF Bottom-Left
   * user-space honoring both non-zero `CropBox` offsets and clockwise page rotation.
   */
  static normToPdfCropBoxSpace(
    normRect: NormRect,
    cropBox: CropBox,
    rotation: number = 0,
  ): { x: number; y: number; width: number; height: number } {
    const [ux0, uy0, ux1, uy1] = this.unrotateNormRect(normRect, rotation);
    const x = cropBox.x0 + ux0 * cropBox.width;
    const width = (ux1 - ux0) * cropBox.width;
    const height = (uy1 - uy0) * cropBox.height;
    const y = cropBox.y0 + (1 - uy1) * cropBox.height;
    return { x, y, width, height };
  }

  static normPointToPdfUserSpace(
    point: NormPoint,
    pdfWidth: number,
    pdfHeight: number,
    rotation: number = 0,
  ): { x: number; y: number } {
    return this.normPointToPdfCropBoxSpace(
      point,
      { x0: 0, y0: 0, width: pdfWidth, height: pdfHeight },
      rotation,
    );
  }

  /**
   * Convert normalized `[0..1]` Top-Left display point back to unrotated PDF Bottom-Left
   * user-space honoring both non-zero `CropBox` offsets and clockwise page rotation.
   */
  static normPointToPdfCropBoxSpace(
    point: NormPoint,
    cropBox: CropBox,
    rotation: number = 0,
  ): { x: number; y: number } {
    const [ux, uy] = this.unrotateNormPoint(point, rotation);
    return {
      x: cropBox.x0 + ux * cropBox.width,
      y: cropBox.y0 + (1 - uy) * cropBox.height,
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
