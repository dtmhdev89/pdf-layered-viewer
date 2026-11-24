import { PDFDocument, rgb } from 'pdf-lib';
import { CoordinateMapper } from '../coordinates.js';
import type { HighlightItem, InkStrokeItem, StickyNoteItem } from '../types.js';

export interface ExportAnnotationsInput {
  originalPdfBytes: Uint8Array;
  highlights: HighlightItem[];
  notes: StickyNoteItem[];
  inks: InkStrokeItem[];
}

function hexToRgb(hex?: string): ReturnType<typeof rgb> {
  if (!hex || !hex.startsWith('#') || (hex.length !== 7 && hex.length !== 4)) {
    return rgb(0.98, 0.8, 0.08);
  }
  const full =
    hex.length === 4
      ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`
      : hex;
  const r = parseInt(full.slice(1, 3), 16) / 255;
  const g = parseInt(full.slice(3, 5), 16) / 255;
  const b = parseInt(full.slice(5, 7), 16) / 255;
  return rgb(r, g, b);
}

/**
 * Exports overlay highlights, sticky notes, and ink strokes into a new PDF copy
 * using pdf-lib (MIT) without mutating the original source PDF.
 */
export class AnnotationExporter {
  static async exportAnnotatedPdf(input: ExportAnnotationsInput): Promise<Uint8Array> {
    const pdfDoc = await PDFDocument.load(input.originalPdfBytes);
    const pages = pdfDoc.getPages();

    for (const hl of input.highlights) {
      const page = pages[hl.page - 1];
      if (!page) continue;
      const { width, height } = page.getSize();
      const color = hexToRgb(hl.color);
      for (const nr of hl.rects) {
        const box = CoordinateMapper.normToPdfUserSpace(nr, width, height);
        page.drawRectangle({
          x: box.x,
          y: box.y,
          width: box.width,
          height: box.height,
          color,
          opacity: 0.3,
        });
      }
    }

    for (const ink of input.inks) {
      const page = pages[ink.page - 1];
      if (!page || ink.points.length < 2) continue;
      const { width, height } = page.getSize();
      const color = hexToRgb(ink.color ?? '#ef4444');
      for (let i = 1; i < ink.points.length; i++) {
        const start = CoordinateMapper.normPointToPdfUserSpace(ink.points[i - 1], width, height);
        const end = CoordinateMapper.normPointToPdfUserSpace(ink.points[i], width, height);
        page.drawLine({
          start,
          end,
          thickness: 1.5,
          color,
        });
      }
    }

    for (const note of input.notes) {
      const page = pages[note.page - 1];
      if (!page) continue;
      const { width, height } = page.getSize();
      const pt = CoordinateMapper.normPointToPdfUserSpace(note.position, width, height);
      page.drawRectangle({
        x: pt.x - 6,
        y: pt.y - 6,
        width: 12,
        height: 12,
        color: hexToRgb(note.color ?? '#fef08a'),
        borderColor: rgb(0.2, 0.2, 0.2),
        borderWidth: 0.8,
      });
      page.drawText(note.text.slice(0, 80), {
        x: pt.x + 10,
        y: pt.y - 3,
        size: 8,
        color: rgb(0.1, 0.1, 0.1),
      });
    }

    return pdfDoc.save();
  }
}
