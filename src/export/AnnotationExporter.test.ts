import { describe, expect, it } from 'vitest';
import { degrees, PDFDocument } from 'pdf-lib';
import { AnnotationExporter, sanitizeWinAnsiText } from './AnnotationExporter.js';

async function createSamplePdf(pageCount = 1): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) {
    doc.addPage([600, 800]);
  }
  return doc.save();
}

describe('AnnotationExporter', () => {
  it('exports highlights, notes, and ink into a new valid PDF without mutating original bytes', async () => {
    const originalBytes = await createSamplePdf(1);
    const snapshot = new Uint8Array(originalBytes);

    const exportedBytes = await AnnotationExporter.exportAnnotatedPdf({
      originalPdfBytes: originalBytes,
      highlights: [
        {
          id: 'hl-1',
          page: 1,
          rects: [[0.1, 0.1, 0.4, 0.14]],
          color: '#38bdf8',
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
          color: '#fef08a',
          createdAt: '2026-12-26T00:00:00Z',
        },
      ],
      inks: [
        {
          id: 'ink-1',
          page: 1,
          points: [[0.2, 0.2], [0.3, 0.25], [0.35, 0.3]],
          color: '#f00',
        },
      ],
    });

    expect(originalBytes).toEqual(snapshot);
    expect(exportedBytes.byteLength).toBeGreaterThan(originalBytes.byteLength);
    const reloaded = await PDFDocument.load(exportedBytes);
    expect(reloaded.getPageCount()).toBe(1);
  });

  it('supports multi-page exports and safely ignores out-of-range page numbers', async () => {
    const originalBytes = await createSamplePdf(2);

    const exportedBytes = await AnnotationExporter.exportAnnotatedPdf({
      originalPdfBytes: originalBytes,
      highlights: [
        { id: 'hl-p0', page: 0, rects: [[0.1, 0.1, 0.2, 0.2]] },
        { id: 'hl-p2', page: 2, rects: [[0.1, 0.1, 0.4, 0.15]] },
        { id: 'hl-p99', page: 99, rects: [[0.1, 0.1, 0.2, 0.2]] },
      ],
      notes: [
        {
          id: 'note-oob',
          page: 5,
          position: [0.2, 0.2],
          text: 'Should be skipped',
          createdAt: '2026-12-26T00:00:00Z',
        },
      ],
      inks: [
        { id: 'ink-short', page: 1, points: [[0.2, 0.2]] },
        { id: 'ink-oob', page: 3, points: [[0.1, 0.1], [0.4, 0.4]] },
      ],
    });

    const reloaded = await PDFDocument.load(exportedBytes);
    expect(reloaded.getPageCount()).toBe(2);
    expect(exportedBytes.byteLength).toBeGreaterThan(originalBytes.byteLength);
  });

  it('handles invalid hex colors and truncates long sticky note text cleanly', async () => {
    const originalBytes = await createSamplePdf(1);
    const longText = 'A'.repeat(200);

    const exportedBytes = await AnnotationExporter.exportAnnotatedPdf({
      originalPdfBytes: originalBytes,
      highlights: [
        {
          id: 'hl-invalid-color',
          page: 1,
          rects: [[0.1, 0.2, 0.5, 0.25]],
          color: 'not-a-hex',
        },
      ],
      notes: [
        {
          id: 'note-long',
          page: 1,
          position: [0.3, 0.7],
          text: longText,
          color: '#abc',
          createdAt: '2026-12-26T00:00:00Z',
        },
      ],
      inks: [],
    });

    const reloaded = await PDFDocument.load(exportedBytes);
    expect(reloaded.getPageCount()).toBe(1);
  });

  it('exports minimal HighlightItem without optional conceptId or label', async () => {
    const originalBytes = await createSamplePdf(1);
    const exportedBytes = await AnnotationExporter.exportAnnotatedPdf({
      originalPdfBytes: originalBytes,
      highlights: [{ id: 'simple-hl', page: 1, rects: [[0.1, 0.2, 0.5, 0.24]] }],
      notes: [],
      inks: [],
    });

    expect(exportedBytes.byteLength).toBeGreaterThan(originalBytes.byteLength);
    const reloaded = await PDFDocument.load(exportedBytes);
    expect(reloaded.getPageCount()).toBe(1);
  });

  it('returns a valid PDF when no annotations are supplied', async () => {
    const originalBytes = await createSamplePdf(1);
    const exportedBytes = await AnnotationExporter.exportAnnotatedPdf({
      originalPdfBytes: originalBytes,
      highlights: [],
      notes: [],
      inks: [],
    });

    const reloaded = await PDFDocument.load(exportedBytes);
    expect(reloaded.getPageCount()).toBe(1);
  });

  it('sanitizes Vietnamese diacritics, CJK, and emoji for built-in WinAnsi fonts', () => {
    expect(sanitizeWinAnsiText('Tiếng Việt đắc lực — Đẹp!')).toBe('Tieng Viet dac luc ? Dep!');
    expect(sanitizeWinAnsiText('Hello 🧊 世界\nline2')).toBe('Hello ? ?? line2');
  });

  it('exports annotations on rotated pages with non-zero CropBox and Unicode note text', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([600, 800]);
    page.setCropBox(20, 40, 560, 720);
    page.setRotation(degrees(90));
    const originalBytes = await doc.save();

    const exportedBytes = await AnnotationExporter.exportAnnotatedPdf({
      originalPdfBytes: originalBytes,
      highlights: [{ id: 'hl-rot', page: 1, rects: [[0.1, 0.2, 0.5, 0.25]], color: '#38bdf8' }],
      notes: [
        {
          id: 'note-vi',
          page: 1,
          position: [0.3, 0.6],
          text: 'Ghi chú tiếng Việt 🧊 日本語',
          createdAt: '2026-12-27T00:00:00Z',
        },
      ],
      inks: [{ id: 'ink-rot', page: 1, points: [[0.1, 0.1], [0.4, 0.4]] }],
    });

    expect(exportedBytes.byteLength).toBeGreaterThan(originalBytes.byteLength);
    const reloaded = await PDFDocument.load(exportedBytes);
    expect(reloaded.getPageCount()).toBe(1);
  });
});
