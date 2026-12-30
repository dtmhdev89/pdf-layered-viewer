import {
  PDFArray,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFString,
  rgb,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib';
import { CoordinateMapper, type CropBox } from '../coordinates.js';
import type { HighlightItem, InkStrokeItem, RedactionItem, StickyNoteItem } from '../types.js';

export type AnnotationExportMode = 'flatten' | 'native' | 'both';

export interface ExportAnnotationsInput {
  originalPdfBytes: Uint8Array;
  highlights: HighlightItem[];
  notes: StickyNoteItem[];
  inks: InkStrokeItem[];
  /**
   * Export rendering mode:
   * - `'flatten'` *(default)*: draws visual shapes directly onto page content streams.
   * - `'native'`: embeds editable ISO 32000 PDF annotation dictionaries (`/Highlight`, `/Text`, `/Ink`).
   * - `'both'`: embeds both native annotations and flattened visuals.
   *
   * @default 'flatten'
   */
  mode?: AnnotationExportMode;
  /** Optional author/title (`/T`) written into native PDF annotations. */
  author?: string;
  /**
   * Optional custom Unicode TTF/OTF font bytes (e.g. Noto Sans) for full
   * Vietnamese, CJK, or symbol rendering in flattened sticky note labels.
   * Requires passing `fontkit` (e.g. `@pdf-lib/fontkit`) alongside `fontBytes`.
   */
  fontBytes?: Uint8Array;
  /** Optional `fontkit` instance used when `fontBytes` is provided. */
  fontkit?: unknown;
  /** Maximum characters rendered next to each flattened sticky note marker. @default 80 */
  maxNoteLength?: number;
  /**
   * Optional redaction boxes burned in as solid opaque rectangles (`opacity: 1`)
   * on top of page content (and regardless of `mode`). Note: this performs visual
   * burn-in only; underlying PDF text streams remain unless stripped by a server-side sanitizer.
   */
  redactions?: RedactionItem[];
}

function parseHexColor(hex?: string): [number, number, number] {
  if (!hex || !hex.startsWith('#') || (hex.length !== 7 && hex.length !== 4)) {
    return [0.98, 0.8, 0.08];
  }
  const full =
    hex.length === 4
      ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`
      : hex;
  const r = parseInt(full.slice(1, 3), 16) / 255;
  const g = parseInt(full.slice(3, 5), 16) / 255;
  const b = parseInt(full.slice(5, 7), 16) / 255;
  return [
    Number.isFinite(r) ? r : 0.98,
    Number.isFinite(g) ? g : 0.8,
    Number.isFinite(b) ? b : 0.08,
  ];
}

function hexToRgb(hex?: string): ReturnType<typeof rgb> {
  const [r, g, b] = parseHexColor(hex);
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

function getPageGeometry(page: PDFPage): { cropBox: CropBox; rotation: number } {
  const cb = page.getCropBox();
  return {
    cropBox: { x0: cb.x, y0: cb.y, width: cb.width, height: cb.height },
    rotation: page.getRotation().angle,
  };
}

function ensureAnnotsArray(page: PDFPage): PDFArray {
  const existing = page.node.lookup(PDFName.of('Annots'));
  if (existing instanceof PDFArray) return existing;
  const arr = page.doc.context.obj([]) as PDFArray;
  page.node.set(PDFName.of('Annots'), arr);
  return arr;
}

function numArray(page: PDFPage, values: number[]): PDFArray {
  return page.doc.context.obj(values.map((v) => PDFNumber.of(Number(v.toFixed(3))))) as PDFArray;
}

function addNativeHighlight(
  page: PDFPage,
  hl: HighlightItem,
  cropBox: CropBox,
  rotation: number,
  author?: string,
): void {
  if (hl.rects.length === 0) return;
  const boxes = hl.rects.map((nr) => CoordinateMapper.normToPdfCropBoxSpace(nr, cropBox, rotation));
  const minX = Math.min(...boxes.map((b) => b.x));
  const minY = Math.min(...boxes.map((b) => b.y));
  const maxX = Math.max(...boxes.map((b) => b.x + b.width));
  const maxY = Math.max(...boxes.map((b) => b.y + b.height));

  // ISO 32000 QuadPoints order: TopLeft, TopRight, BottomLeft, BottomRight
  const quadPoints: number[] = [];
  for (const b of boxes) {
    quadPoints.push(
      b.x, b.y + b.height,
      b.x + b.width, b.y + b.height,
      b.x, b.y,
      b.x + b.width, b.y,
    );
  }

  const dict = page.doc.context.obj({
    Type: PDFName.of('Annot'),
    Subtype: PDFName.of('Highlight'),
    Rect: numArray(page, [minX, minY, maxX, maxY]),
    QuadPoints: numArray(page, quadPoints),
    C: numArray(page, parseHexColor(hl.color)),
    CA: PDFNumber.of(0.35),
    F: PDFNumber.of(4), // Print flag
    ...(hl.label ? { Contents: PDFString.of(hl.label) } : {}),
    ...(author ? { T: PDFString.of(author) } : {}),
  });

  const ref = page.doc.context.register(dict);
  ensureAnnotsArray(page).push(ref);
}

function addNativeStickyNote(
  page: PDFPage,
  note: StickyNoteItem,
  cropBox: CropBox,
  rotation: number,
  author?: string,
): void {
  const pt = CoordinateMapper.normPointToPdfCropBoxSpace(note.position, cropBox, rotation);
  const dict = page.doc.context.obj({
    Type: PDFName.of('Annot'),
    Subtype: PDFName.of('Text'),
    Rect: numArray(page, [pt.x - 10, pt.y - 10, pt.x + 10, pt.y + 10]),
    C: numArray(page, parseHexColor(note.color ?? '#fef08a')),
    Name: PDFName.of('Comment'),
    Contents: PDFString.of(note.text),
    Open: false,
    F: PDFNumber.of(4),
    ...(author ? { T: PDFString.of(author) } : {}),
  });

  const ref = page.doc.context.register(dict);
  ensureAnnotsArray(page).push(ref);
}

function addNativeInk(
  page: PDFPage,
  ink: InkStrokeItem,
  cropBox: CropBox,
  rotation: number,
  author?: string,
): void {
  if (ink.points.length < 2) return;
  const pts = ink.points.map((p) => CoordinateMapper.normPointToPdfCropBoxSpace(p, cropBox, rotation));
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const pad = 2;
  const flat: number[] = [];
  for (const p of pts) {
    flat.push(p.x, p.y);
  }

  const inkList = page.doc.context.obj([numArray(page, flat)]);
  const borderStyle = page.doc.context.obj({
    W: PDFNumber.of(1.5),
  });

  const dict = page.doc.context.obj({
    Type: PDFName.of('Annot'),
    Subtype: PDFName.of('Ink'),
    Rect: numArray(page, [
      Math.min(...xs) - pad,
      Math.min(...ys) - pad,
      Math.max(...xs) + pad,
      Math.max(...ys) + pad,
    ]),
    InkList: inkList,
    C: numArray(page, parseHexColor(ink.color ?? '#ef4444')),
    BS: borderStyle,
    F: PDFNumber.of(4),
    ...(author ? { T: PDFString.of(author) } : {}),
  });

  const ref = page.doc.context.register(dict);
  ensureAnnotsArray(page).push(ref);
}

/**
 * Exports overlay highlights, sticky notes, and ink strokes into a new PDF copy
 * using `pdf-lib` (MIT) without mutating the original source PDF.
 * Supports flattened visual export (`'flatten'`), editable ISO 32000 native PDF
 * annotations (`'native'`), or `'both'`. Honors each page's `CropBox` offset and
 * clockwise rotation (`0/90/180/270`).
 */
export class AnnotationExporter {
  static async exportAnnotatedPdf(input: ExportAnnotationsInput): Promise<Uint8Array> {
    const pdfDoc = await PDFDocument.load(input.originalPdfBytes);
    const pages = pdfDoc.getPages();
    const mode: AnnotationExportMode = input.mode ?? 'flatten';
    const shouldFlatten = mode === 'flatten' || mode === 'both';
    const shouldEmbedNative = mode === 'native' || mode === 'both';
    const maxLen = input.maxNoteLength ?? 80;

    let customFont: PDFFont | undefined;
    if (shouldFlatten && input.fontBytes && input.fontkit) {
      pdfDoc.registerFontkit(input.fontkit as Parameters<PDFDocument['registerFontkit']>[0]);
      customFont = await pdfDoc.embedFont(input.fontBytes);
    }

    for (const hl of input.highlights) {
      const page = pages[hl.page - 1];
      if (!page) continue;
      const { cropBox, rotation } = getPageGeometry(page);
      if (shouldFlatten) {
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
      if (shouldEmbedNative) {
        addNativeHighlight(page, hl, cropBox, rotation, input.author);
      }
    }

    for (const ink of input.inks) {
      const page = pages[ink.page - 1];
      if (!page || ink.points.length < 2) continue;
      const { cropBox, rotation } = getPageGeometry(page);
      if (shouldFlatten) {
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
      if (shouldEmbedNative) {
        addNativeInk(page, ink, cropBox, rotation, input.author);
      }
    }

    for (const note of input.notes) {
      const page = pages[note.page - 1];
      if (!page) continue;
      const { cropBox, rotation } = getPageGeometry(page);
      if (shouldFlatten) {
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
      if (shouldEmbedNative) {
        addNativeStickyNote(page, note, cropBox, rotation, input.author);
      }
    }

    if (input.redactions && input.redactions.length > 0) {
      for (const redaction of input.redactions) {
        const page = pages[redaction.page - 1];
        if (!page) continue;
        const { cropBox, rotation } = getPageGeometry(page);
        const fill = hexToRgb(redaction.color ?? '#0f172a');
        for (const nr of redaction.rects) {
          const box = CoordinateMapper.normToPdfCropBoxSpace(nr, cropBox, rotation);
          page.drawRectangle({
            x: box.x,
            y: box.y,
            width: box.width,
            height: box.height,
            color: fill,
            opacity: 1,
          });
        }
      }
    }

    return pdfDoc.save();
  }
}
