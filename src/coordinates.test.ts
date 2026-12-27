import { describe, expect, it } from 'vitest';
import { CoordinateMapper } from './coordinates.js';

describe('CoordinateMapper (Zero-Drift [0..1] System)', () => {
  it('clamps out-of-range and NaN scalar values into [0..1]', () => {
    expect(CoordinateMapper.clamp01(Number.NaN)).toBe(0);
    expect(CoordinateMapper.clamp01(-0.25)).toBe(0);
    expect(CoordinateMapper.clamp01(0)).toBe(0);
    expect(CoordinateMapper.clamp01(0.42)).toBe(0.42);
    expect(CoordinateMapper.clamp01(1)).toBe(1);
    expect(CoordinateMapper.clamp01(1.8)).toBe(1);
  });

  it('normalizes inverted and out-of-bounds rectangles cleanly', () => {
    expect(CoordinateMapper.clampNormRect([0.9, 1.4, -0.2, 0.25])).toEqual([
      0, 0.25, 0.9, 1,
    ]);
  });

  it('converts Top-Left PDF points with non-zero CropBox to normalized [0..1]', () => {
    const norm = CoordinateMapper.topLeftPointsToNorm(
      [110, 120, 310, 220],
      { x0: 10, y0: 20, width: 500, height: 800 },
    );
    expect(norm[0]).toBeCloseTo(0.2, 4);
    expect(norm[1]).toBeCloseTo(0.125, 4);
    expect(norm[2]).toBeCloseTo(0.6, 4);
    expect(norm[3]).toBeCloseTo(0.25, 4);
  });

  it('guards against zero CropBox dimensions without producing Infinity/NaN', () => {
    const norm = CoordinateMapper.topLeftPointsToNorm(
      [0.2, 0.3, 0.8, 0.9],
      { x0: 0, y0: 0, width: 0, height: 0 },
    );
    expect(norm).toEqual([0.2, 0.3, 0.8, 0.9]);
  });

  it('converts Bottom-Left PDF user space with non-zero CropBox offset', () => {
    const norm = CoordinateMapper.pdfUserSpaceToNorm(
      [120, 140, 320, 340],
      { x0: 20, y0: 40, width: 500, height: 500 },
    );
    expect(norm[0]).toBeCloseTo(0.2, 5);
    expect(norm[1]).toBeCloseTo(0.4, 5);
    expect(norm[2]).toBeCloseTo(0.6, 5);
    expect(norm[3]).toBeCloseTo(0.8, 5);
  });

  it('round-trips normalized [0..1] to PDF Bottom-Left user space accurately', () => {
    const pdfWidth = 612;
    const pdfHeight = 792;
    const original: [number, number, number, number] = [0.1, 0.2, 0.5, 0.4];
    const box = CoordinateMapper.normToPdfUserSpace(original, pdfWidth, pdfHeight);
    const back = CoordinateMapper.pdfUserSpaceToNorm(
      [box.x, box.y, box.x + box.width, box.y + box.height],
      { x0: 0, y0: 0, width: pdfWidth, height: pdfHeight },
    );
    expect(back[0]).toBeCloseTo(original[0], 5);
    expect(back[1]).toBeCloseTo(original[1], 5);
    expect(back[2]).toBeCloseTo(original[2], 5);
    expect(back[3]).toBeCloseTo(original[3], 5);
  });

  it('converts normalized Top-Left points to Bottom-Left PDF user space with clamping', () => {
    expect(CoordinateMapper.normPointToPdfUserSpace([0, 0], 600, 800)).toEqual({
      x: 0,
      y: 800,
    });
    expect(CoordinateMapper.normPointToPdfUserSpace([1, 1], 600, 800)).toEqual({
      x: 600,
      y: 0,
    });
    expect(CoordinateMapper.normPointToPdfUserSpace([-1, 2], 600, 800)).toEqual({
      x: 0,
      y: 0,
    });
  });

  it('scales viewport pixels proportionally across 50%-400% zoom without drift', () => {
    const norm: [number, number, number, number] = [0.25, 0.5, 0.75, 0.6];
    const px1x = CoordinateMapper.normToViewportPixels(norm, 600, 800);
    const px3x = CoordinateMapper.normToViewportPixels(norm, 1800, 2400);
    expect(px3x.left).toBeCloseTo(px1x.left * 3, 5);
    expect(px3x.top).toBeCloseTo(px1x.top * 3, 5);
    expect(px3x.width).toBeCloseTo(px1x.width * 3, 5);
    expect(px3x.height).toBeCloseTo(px1x.height * 3, 5);
  });

  it('converts client pointer coordinates to clamped normalized [0..1] points', () => {
    const container = { left: 100, top: 50, width: 400, height: 600 } as DOMRect;
    expect(CoordinateMapper.clientPointToNorm(300, 350, container)).toEqual([0.5, 0.5]);
    expect(CoordinateMapper.clientPointToNorm(50, 900, container)).toEqual([0, 1]);
  });

  it('handles zero-size container rect in clientPointToNorm gracefully', () => {
    const container = { left: 0, top: 0, width: 0, height: 0 } as DOMRect;
    expect(CoordinateMapper.clientPointToNorm(0.4, 0.6, container)).toEqual([0.4, 0.6]);
  });

  it('normalizes arbitrary angles to valid clockwise PDF rotations', () => {
    expect(CoordinateMapper.normalizeRotation(0)).toBe(0);
    expect(CoordinateMapper.normalizeRotation(90)).toBe(90);
    expect(CoordinateMapper.normalizeRotation(180)).toBe(180);
    expect(CoordinateMapper.normalizeRotation(270)).toBe(270);
    expect(CoordinateMapper.normalizeRotation(360)).toBe(0);
    expect(CoordinateMapper.normalizeRotation(-90)).toBe(270);
    expect(CoordinateMapper.normalizeRotation(450)).toBe(90);
  });

  it('round-trips points and rects across 0/90/180/270 degree rotations', () => {
    const rotations = [0, 90, 180, 270] as const;
    const pt: [number, number] = [0.2, 0.35];
    const rect: [number, number, number, number] = [0.1, 0.2, 0.45, 0.7];

    for (const rot of rotations) {
      const rotatedPt = CoordinateMapper.rotateNormPoint(pt, rot);
      const restoredPt = CoordinateMapper.unrotateNormPoint(rotatedPt, rot);
      expect(restoredPt[0]).toBeCloseTo(pt[0], 6);
      expect(restoredPt[1]).toBeCloseTo(pt[1], 6);

      const rotatedRect = CoordinateMapper.rotateNormRect(rect, rot);
      const restoredRect = CoordinateMapper.unrotateNormRect(rotatedRect, rot);
      expect(restoredRect[0]).toBeCloseTo(rect[0], 6);
      expect(restoredRect[1]).toBeCloseTo(rect[1], 6);
      expect(restoredRect[2]).toBeCloseTo(rect[2], 6);
      expect(restoredRect[3]).toBeCloseTo(rect[3], 6);
    }
  });

  it('round-trips CropBox offset + 90 degree rotation between PDF user space and display [0..1]', () => {
    const cropBox = { x0: 20, y0: 40, width: 500, height: 800 };
    const displayRect: [number, number, number, number] = [0.15, 0.25, 0.55, 0.65];

    for (const rot of [0, 90, 180, 270] as const) {
      const pdfBox = CoordinateMapper.normToPdfCropBoxSpace(displayRect, cropBox, rot);
      const back = CoordinateMapper.pdfUserSpaceToNorm(
        [pdfBox.x, pdfBox.y, pdfBox.x + pdfBox.width, pdfBox.y + pdfBox.height],
        cropBox,
        rot,
      );
      expect(back[0]).toBeCloseTo(displayRect[0], 5);
      expect(back[1]).toBeCloseTo(displayRect[1], 5);
      expect(back[2]).toBeCloseTo(displayRect[2], 5);
      expect(back[3]).toBeCloseTo(displayRect[3], 5);
    }
  });
});
