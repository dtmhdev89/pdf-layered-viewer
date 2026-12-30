import { describe, expect, it } from 'vitest';
import { degrees, PDFArray, PDFDict, PDFDocument, PDFName } from 'pdf-lib';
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

  it('embeds editable ISO 32000 native PDF annotations (/Highlight, /Text, /Ink) in native mode', async () => {
    const originalBytes = await createSamplePdf(1);
    const exportedBytes = await AnnotationExporter.exportAnnotatedPdf({
      originalPdfBytes: originalBytes,
      mode: 'native',
      author: 'Reviewer',
      highlights: [
        {
          id: 'hl-native',
          page: 1,
          rects: [
            [0.1, 0.2, 0.5, 0.24],
            [0.1, 0.25, 0.4, 0.29],
          ],
          label: 'Important definition',
          color: '#facc15',
        },
      ],
      notes: [
        {
          id: 'note-native',
          page: 1,
          position: [0.6, 0.3],
          text: 'Double-check this claim',
          createdAt: '2026-12-27T00:00:00Z',
        },
      ],
      inks: [
        {
          id: 'ink-native',
          page: 1,
          points: [
            [0.2, 0.5],
            [0.3, 0.55],
            [0.4, 0.52],
          ],
          color: '#ef4444',
        },
      ],
    });

    const reloaded = await PDFDocument.load(exportedBytes);
    const page = reloaded.getPages()[0];
    const annots = page.node.lookup(PDFName.of('Annots'), PDFArray);
    expect(annots.size()).toBe(3);

    const subtypes = [0, 1, 2].map((i) => {
      const dict = annots.lookup(i, PDFDict);
      return dict.get(PDFName.of('Subtype'))?.toString();
    });
    expect(subtypes).toEqual(['/Highlight', '/Ink', '/Text']);

    const hlDict = annots.lookup(0, PDFDict);
    const quadPoints = hlDict.lookup(PDFName.of('QuadPoints'), PDFArray);
    expect(quadPoints.size()).toBe(16); // 2 rects * 8 coordinates
    expect(hlDict.get(PDFName.of('T'))?.toString()).toContain('Reviewer');
    expect(hlDict.get(PDFName.of('Contents'))?.toString()).toContain('Important definition');

    const inkDict = annots.lookup(1, PDFDict);
    const inkList = inkDict.lookup(PDFName.of('InkList'), PDFArray);
    expect(inkList.size()).toBe(1);
    expect(inkList.lookup(0, PDFArray).size()).toBe(6); // 3 points * 2 coordinates
  });

  it('supports mode="both" embedding native annotations alongside flattened visuals', async () => {
    const originalBytes = await createSamplePdf(1);
    const nativeOnly = await AnnotationExporter.exportAnnotatedPdf({
      originalPdfBytes: originalBytes,
      mode: 'native',
      highlights: [{ id: 'h1', page: 1, rects: [[0.1, 0.1, 0.5, 0.15]] }],
      notes: [],
      inks: [],
    });
    const bothBytes = await AnnotationExporter.exportAnnotatedPdf({
      originalPdfBytes: originalBytes,
      mode: 'both',
      highlights: [{ id: 'h1', page: 1, rects: [[0.1, 0.1, 0.5, 0.15]] }],
      notes: [],
      inks: [],
    });

    expect(bothBytes.byteLength).toBeGreaterThan(nativeOnly.byteLength);
    const reloaded = await PDFDocument.load(bothBytes);
    const annots = reloaded.getPages()[0].node.lookup(PDFName.of('Annots'), PDFArray);
    expect(annots.size()).toBe(1);
  });

  it('preserves exact rotated CropBox coordinates in native annotations (pdf-lib / @cantoo/pdf-lib guard)', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([600, 800]);
    page.setCropBox(20, 40, 560, 720);
    page.setRotation(degrees(90));
    const originalBytes = await doc.save();

    const exportedBytes = await AnnotationExporter.exportAnnotatedPdf({
      originalPdfBytes: originalBytes,
      mode: 'native',
      highlights: [{ id: 'hl-rot', page: 1, rects: [[0, 0, 0.5, 0.25]] }],
      notes: [],
      inks: [],
    });

    const reloaded = await PDFDocument.load(exportedBytes);
    const outPage = reloaded.getPages()[0];
    expect(outPage.getRotation().angle).toBe(90);
    const crop = outPage.getCropBox();
    expect(crop).toEqual({ x: 20, y: 40, width: 560, height: 720 });

    const annots = outPage.node.lookup(PDFName.of('Annots'), PDFArray);
    expect(annots.size()).toBe(1);
    const quad = annots.lookup(0, PDFDict).lookup(PDFName.of('QuadPoints'), PDFArray);
    expect(quad.size()).toBe(8);
  });

  it('burns redactions alongside native annotations and throws on corrupted PDF bytes', async () => {
    const originalBytes = await createSamplePdf(1);
    const nativeOnly = await AnnotationExporter.exportAnnotatedPdf({
      originalPdfBytes: originalBytes,
      mode: 'native',
      highlights: [{ id: 'h1', page: 1, rects: [[0.1, 0.1, 0.4, 0.15]] }],
      notes: [],
      inks: [],
    });
    const withRedaction = await AnnotationExporter.exportAnnotatedPdf({
      originalPdfBytes: originalBytes,
      mode: 'native',
      highlights: [{ id: 'h1', page: 1, rects: [[0.1, 0.1, 0.4, 0.15]] }],
      notes: [],
      inks: [],
      redactions: [{ id: 'r1', page: 1, rects: [[0.1, 0.5, 0.6, 0.6]], confirmed: true }],
    });

    expect(withRedaction.byteLength).toBeGreaterThan(nativeOnly.byteLength);
    const reloaded = await PDFDocument.load(withRedaction);
    expect(reloaded.getPages()[0].node.lookup(PDFName.of('Annots'), PDFArray).size()).toBe(1);

    await expect(
      AnnotationExporter.exportAnnotatedPdf({
        originalPdfBytes: new Uint8Array([0, 1, 2, 3, 4]),
        highlights: [],
        notes: [],
        inks: [],
      }),
    ).rejects.toThrow();
  });

  it('respects maxNoteLength=0 cleanly and skips text drawing without error', async () => {
    const originalBytes = await createSamplePdf(1);
    const exportedBytes = await AnnotationExporter.exportAnnotatedPdf({
      originalPdfBytes: originalBytes,
      maxNoteLength: 0,
      highlights: [],
      notes: [
        {
          id: 'n1',
          page: 1,
          position: [0.5, 0.5],
          text: 'Should be clipped away',
          createdAt: '2026-12-30T00:00:00Z',
        },
      ],
      inks: [],
    });
    const reloaded = await PDFDocument.load(exportedBytes);
    expect(reloaded.getPageCount()).toBe(1);
  });
});
