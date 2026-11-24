import { describe, expect, it } from 'vitest';
import { CoordinateMapper } from './coordinates.js';
import { AnnotationExporter } from './export/AnnotationExporter.js';
import { PDFDocument } from 'pdf-lib';

describe('CoordinateMapper (Zero-Drift [0..1] System)', () => {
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

  it('scales viewport pixels proportionally across 50%-400% zoom without drift', () => {
    const norm: [number, number, number, number] = [0.25, 0.5, 0.75, 0.6];
    const px1x = CoordinateMapper.normToViewportPixels(norm, 600, 800);
    const px3x = CoordinateMapper.normToViewportPixels(norm, 1800, 2400);
    expect(px3x.left).toBeCloseTo(px1x.left * 3, 5);
    expect(px3x.top).toBeCloseTo(px1x.top * 3, 5);
    expect(px3x.width).toBeCloseTo(px1x.width * 3, 5);
    expect(px3x.height).toBeCloseTo(px1x.height * 3, 5);
  });
});

describe('AnnotationExporter', () => {
  it('exports highlights, notes, and ink into a new valid PDF without mutating original', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([600, 800]);
    const originalBytes = await doc.save();

    const exportedBytes = await AnnotationExporter.exportAnnotatedPdf({
      originalPdfBytes: originalBytes,
      highlights: [
        {
          id: 'hl-1',
          page: 1,
          rects: [[0.1, 0.1, 0.4, 0.14]],
          conceptId: 'goroutine',
          label: 'Goroutine',
        },
      ],
      notes: [
        {
          id: 'note-1',
          page: 1,
          position: [0.5, 0.5],
          text: 'Key concurrency primitive',
          createdAt: '2026-11-24T00:00:00Z',
        },
      ],
      inks: [
        {
          id: 'ink-1',
          page: 1,
          points: [[0.2, 0.2], [0.3, 0.25]],
        },
      ],
    });

    expect(exportedBytes.byteLength).toBeGreaterThan(originalBytes.byteLength);
    const reloaded = await PDFDocument.load(exportedBytes);
    expect(reloaded.getPageCount()).toBe(1);
  });
});
