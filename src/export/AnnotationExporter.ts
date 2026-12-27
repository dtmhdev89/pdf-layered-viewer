import { PDFDocument, rgb, type PDFFont } from 'pdf-lib';
import { CoordinateMapper, type CropBox } from '../coordinates.js';
import type { HighlightItem, InkStrokeItem, StickyNoteItem } from '../types.js';

export interface ExportAnnotationsInput {
  originalPdfBytes: Uint8Array;
  highlights: HighlightItem[];
  notes: StickyNoteItem[];
  inks: InkStrokeItem[];
  /**
   * Optional custom Unicode TTF/OTF font bytes (e.g. Noto Sans) for full
   * Vietnamese, CJK, or symbol rendering in sticky note labels.
   * Requires passing `fontkit` (e.g. `@pdf-lib/fontkit`) alongside `fontBytes`.
   */
  fontBytes?: Uint8Array;
  /** Optional `fontkit` instance used when `fontBytes` is provided. */
  fontkit?: unknown;
  /** Maximum characters rendered next to each sticky note marker. @default 80 */
  maxNoteLength?: number;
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
 * Sanitizes Unicode text for pdf-lib's built-in WinAnsi fonts (`Helvetica`)
 * so Vietnamese diacritics, CJK, or emoji never throw encoding errors when
 * no custom Unicode font is provided.
 */
export function sanitizeWinAnsiText(text: string): string {
  const folded = text
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  let out = '';
  for (const ch of folded) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= 0x20 && code <= 0x7e) {
      out += ch;
    } else if (ch === '\n' || ch === '\r' || ch === '\t') {
      out += ' ';
    } else if (code >= 0xa0 && code <= 0xff) {
      out += ch;
    } else {
      out += '?';
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

function getPageGeometry(page: ReturnType<PDFDocument['getPages']>[number]): {
  cropBox: CropBox;
  rotation: number;
} {
  const cb = page.getCropBox();
  return {
    cropBox: { x0: cb.x, y0: cb.y, width: cb.width, height: cb.height },
    rotation: page.getRotation().angle,
  };
}

/**
 * Exports overlay highlights, sticky notes, and ink strokes into a new PDF copy
 * using `pdf-lib` (MIT) without mutating the original source PDF.
 * Honors each page's `CropBox` offset and clockwise rotation (`0/90/180/270`).
 */
export class AnnotationExporter {
  static async exportAnnotatedPdf(input: ExportAnnotationsInput): Promise<Uint8Array> {
    const pdfDoc = await PDFDocument.load(input.originalPdfBytes);
    const pages = pdfDoc.getPages();
    const maxLen = input.maxNoteLength ?? 80;

    let customFont: PDFFont | undefined;
    if (input.fontBytes && input.fontkit) {
      pdfDoc.registerFontkit(input.fontkit as Parameters<PDFDocument['registerFontkit']>[0]);
      customFont = await pdfDoc.embedFont(input.fontBytes);
    }

    for (const hl of input.highlights) {
      const page = pages[hl.page - 1];
      if (!page) continue;
      const { cropBox, rotation } = getPageGeometry(page);
      const color = hexToRgb(hl.color);
      for (const nr of hl.rects) {
        const box = CoordinateMapper.normToPdfCropBoxSpace(nr, cropBox, rotation);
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
      const { cropBox, rotation } = getPageGeometry(page);
      const color = hexToRgb(ink.color ?? '#ef4444');
      for (let i = 1; i < ink.points.length; i++) {
        const start = CoordinateMapper.normPointToPdfCropBoxSpace(
          ink.points[i - 1],
          cropBox,
          rotation,
        );
        const end = CoordinateMapper.normPointToPdfCropBoxSpace(
          ink.points[i],
          cropBox,
          rotation,
        );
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
      const { cropBox, rotation } = getPageGeometry(page);
      const pt = CoordinateMapper.normPointToPdfCropBoxSpace(note.position, cropBox, rotation);
      page.drawRectangle({
        x: pt.x - 6,
        y: pt.y - 6,
        width: 12,
        height: 12,
        color: hexToRgb(note.color ?? '#fef08a'),
        borderColor: rgb(0.2, 0.2, 0.2),
        borderWidth: 0.8,
      });
      const clipped = note.text.slice(0, maxLen);
      const displayText = customFont ? clipped : sanitizeWinAnsiText(clipped);
      if (displayText) {
        page.drawText(displayText, {
          x: pt.x + 10,
          y: pt.y - 3,
          size: 8,
          ...(customFont ? { font: customFont } : {}),
          color: rgb(0.1, 0.1, 0.1),
        });
      }
    }

    return pdfDoc.save();
  }
}
