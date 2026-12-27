import type {
  HighlightItem,
  NormPoint,
  NormRect,
  ParagraphGlossItem,
  RhetoricalFacet,
  StickyNoteItem,
} from '../types.js';

export const W3C_ANNOTATION_CONTEXT = 'http://www.w3.org/ns/anno.jsonld';

export interface W3CTextQuoteSelector {
  type: 'TextQuoteSelector';
  exact: string;
  prefix?: string;
  suffix?: string;
}

export interface W3CFragmentSelector {
  type: 'FragmentSelector';
  conformsTo: 'https://www.w3.org/TR/media-frags/';
  /** `xywh=percent:x,y,w,h` in normalized `[0..100]` Top-Left CropBox coordinates. */
  value: string;
}

export interface W3CPdfRectsSelector {
  type: 'PdfNormRectsSelector';
  page: number;
  rects: NormRect[];
}

export type W3CSelector =
  | W3CTextQuoteSelector
  | W3CFragmentSelector
  | W3CPdfRectsSelector;

export interface W3CAnnotationBody {
  type: 'TextualBody';
  value: string;
  format?: string;
  purpose?: 'highlighting' | 'commenting' | 'classifying' | 'describing';
}

export interface W3CAnnotation {
  '@context': typeof W3C_ANNOTATION_CONTEXT;
  id: string;
  type: 'Annotation';
  motivation: 'highlighting' | 'commenting' | 'describing';
  created?: string;
  body: W3CAnnotationBody | W3CAnnotationBody[];
  target: {
    source: string;
    selector: W3CSelector[];
  };
  /** Optional lossless extension metadata for round-tripping viewer-specific fields. */
  metadata?: {
    kind: 'highlight' | 'note' | 'gloss';
    page: number;
    color?: string;
    conceptId?: string;
    label?: string;
    nodeKind?: HighlightItem['nodeKind'];
    role?: HighlightItem['role'];
    status?: HighlightItem['status'];
    familiarity?: HighlightItem['familiarity'];
    position?: NormPoint;
    blockId?: string;
    facet?: RhetoricalFacet;
    topicSentence?: string | null;
    blockRect?: NormRect;
  };
}

export interface W3CExportInput {
  /** Logical document identifier or URL stored in `target.source`. */
  source: string;
  highlights?: HighlightItem[];
  notes?: StickyNoteItem[];
  glosses?: ParagraphGlossItem[];
  /** Optional quote metadata keyed by highlight ID to attach `TextQuoteSelector`. */
  quotesByHighlightId?: Record<string, { exact: string; prefix?: string; suffix?: string }>;
}

export interface MarkdownExportInput {
  title?: string;
  highlights?: HighlightItem[];
  notes?: StickyNoteItem[];
  glosses?: ParagraphGlossItem[];
  /** Optional exact text quote keyed by highlight ID. */
  quotesByHighlightId?: Record<string, string>;
}

function rectToPercentFragment(rect: NormRect): W3CFragmentSelector {
  const x = +(rect[0] * 100).toFixed(3);
  const y = +(rect[1] * 100).toFixed(3);
  const w = +((rect[2] - rect[0]) * 100).toFixed(3);
  const h = +((rect[3] - rect[1]) * 100).toFixed(3);
  return {
    type: 'FragmentSelector',
    conformsTo: 'https://www.w3.org/TR/media-frags/',
    value: `xywh=percent:${x},${y},${w},${h}`,
  };
}

function parsePercentFragment(fragment: W3CFragmentSelector): NormRect | null {
  const match = fragment.value.match(
    /^xywh=percent:([0-9.+-]+),([0-9.+-]+),([0-9.+-]+),([0-9.+-]+)$/,
  );
  if (!match) return null;
  const x = parseFloat(match[1]) / 100;
  const y = parseFloat(match[2]) / 100;
  const w = parseFloat(match[3]) / 100;
  const h = parseFloat(match[4]) / 100;
  if ([x, y, w, h].some((n) => Number.isNaN(n))) return null;
  return [x, y, x + w, y + h];
}

/**
 * Bidirectional adapter between `pdf-layered-viewer` overlays and the
 * **W3C Web Annotation Data Model (JSON-LD)** plus Obsidian/Notion-ready Markdown.
 *
 * @example
 * ```ts
 * import { W3CAnnotationAdapter } from 'pdf-layered-viewer';
 *
 * const w3c = W3CAnnotationAdapter.toW3C({ source: 'paper.pdf', highlights, notes });
 * const md = W3CAnnotationAdapter.toMarkdown({ title: 'My Paper', highlights, notes });
 * ```
 */
export class W3CAnnotationAdapter {
  /** Converts viewer highlights, sticky notes, and paragraph glosses into W3C JSON-LD annotations. */
  static toW3C(input: W3CExportInput): W3CAnnotation[] {
    const out: W3CAnnotation[] = [];
    const quotes = input.quotesByHighlightId ?? {};

    for (const hl of input.highlights ?? []) {
      const selectors: W3CSelector[] = [];
      const q = quotes[hl.id];
      if (q) {
        selectors.push({
          type: 'TextQuoteSelector',
          exact: q.exact,
          ...(q.prefix ? { prefix: q.prefix } : {}),
          ...(q.suffix ? { suffix: q.suffix } : {}),
        });
      }
      if (hl.rects[0]) {
        selectors.push(rectToPercentFragment(hl.rects[0]));
      }
      selectors.push({
        type: 'PdfNormRectsSelector',
        page: hl.page,
        rects: hl.rects.map((r) => [...r] as NormRect),
      });

      out.push({
        '@context': W3C_ANNOTATION_CONTEXT,
        id: hl.id,
        type: 'Annotation',
        motivation: 'highlighting',
        body: {
          type: 'TextualBody',
          value: hl.label ?? q?.exact ?? '',
          format: 'text/plain',
          purpose: 'highlighting',
        },
        target: {
          source: input.source,
          selector: selectors,
        },
        metadata: {
          kind: 'highlight',
          page: hl.page,
          ...(hl.color ? { color: hl.color } : {}),
          ...(hl.conceptId ? { conceptId: hl.conceptId } : {}),
          ...(hl.label ? { label: hl.label } : {}),
          ...(hl.nodeKind ? { nodeKind: hl.nodeKind } : {}),
          ...(hl.role ? { role: hl.role } : {}),
          ...(hl.status ? { status: hl.status } : {}),
          ...(hl.familiarity ? { familiarity: hl.familiarity } : {}),
        },
      });
    }

    for (const note of input.notes ?? []) {
      const ptRect: NormRect = [note.position[0], note.position[1], note.position[0], note.position[1]];
      out.push({
        '@context': W3C_ANNOTATION_CONTEXT,
        id: note.id,
        type: 'Annotation',
        motivation: 'commenting',
        created: note.createdAt,
        body: {
          type: 'TextualBody',
          value: note.text,
          format: 'text/plain',
          purpose: 'commenting',
        },
        target: {
          source: input.source,
          selector: [
            rectToPercentFragment(ptRect),
            { type: 'PdfNormRectsSelector', page: note.page, rects: [ptRect] },
          ],
        },
        metadata: {
          kind: 'note',
          page: note.page,
          position: [note.position[0], note.position[1]],
          ...(note.color ? { color: note.color } : {}),
          ...(note.conceptId ? { conceptId: note.conceptId } : {}),
        },
      });
    }

    for (const gloss of input.glosses ?? []) {
      const selectors: W3CSelector[] = [];
      if (gloss.topicSentence) {
        selectors.push({
          type: 'TextQuoteSelector',
          exact: gloss.topicSentence,
        });
      }
      selectors.push(rectToPercentFragment(gloss.blockRect));
      selectors.push({
        type: 'PdfNormRectsSelector',
        page: gloss.page,
        rects: [[...gloss.blockRect] as NormRect],
      });

      out.push({
        '@context': W3C_ANNOTATION_CONTEXT,
        id: gloss.id,
        type: 'Annotation',
        motivation: 'describing',
        body: {
          type: 'TextualBody',
          value: gloss.rheme,
          format: 'text/plain',
          purpose: 'describing',
        },
        target: {
          source: input.source,
          selector: selectors,
        },
        metadata: {
          kind: 'gloss',
          page: gloss.page,
          blockId: gloss.blockId,
          facet: gloss.facet,
          topicSentence: gloss.topicSentence ?? null,
          blockRect: [...gloss.blockRect] as NormRect,
        },
      });
    }

    return out;
  }

  /** Converts W3C JSON-LD annotations back into viewer overlay items. */
  static fromW3C(annotations: W3CAnnotation[]): {
    highlights: HighlightItem[];
    notes: StickyNoteItem[];
    glosses: ParagraphGlossItem[];
  } {
    const highlights: HighlightItem[] = [];
    const notes: StickyNoteItem[] = [];
    const glosses: ParagraphGlossItem[] = [];

    for (const anno of annotations) {
      const body = Array.isArray(anno.body) ? anno.body[0] : anno.body;
      const bodyText = body?.value ?? '';
      const rectsSel = anno.target.selector.find(
        (s): s is W3CPdfRectsSelector => s.type === 'PdfNormRectsSelector',
      );
      const fragSel = anno.target.selector.find(
        (s): s is W3CFragmentSelector => s.type === 'FragmentSelector',
      );
      const quoteSel = anno.target.selector.find(
        (s): s is W3CTextQuoteSelector => s.type === 'TextQuoteSelector',
      );
      const page = rectsSel?.page ?? anno.metadata?.page ?? 1;
      const rects =
        rectsSel?.rects ??
        (fragSel ? (() => {
          const parsed = parsePercentFragment(fragSel);
          return parsed ? [parsed] : [];
        })() : []);

      const kind =
        anno.metadata?.kind ??
        (anno.motivation === 'commenting'
          ? 'note'
          : anno.motivation === 'describing'
            ? 'gloss'
            : 'highlight');

      if (kind === 'note') {
        const position: NormPoint = anno.metadata?.position ??
          (rects[0] ? [rects[0][0], rects[0][1]] : [0, 0]);
        notes.push({
          id: anno.id,
          page,
          position,
          text: bodyText,
          ...(anno.metadata?.color ? { color: anno.metadata.color } : {}),
          ...(anno.metadata?.conceptId ? { conceptId: anno.metadata.conceptId } : {}),
          createdAt: anno.created ?? new Date().toISOString(),
        });
      } else if (kind === 'gloss') {
        const blockRect: NormRect = anno.metadata?.blockRect ?? rects[0] ?? [0, 0, 1, 0.1];
        glosses.push({
          id: anno.id,
          page,
          blockId: anno.metadata?.blockId ?? anno.id,
          facet: anno.metadata?.facet ?? 'point',
          rheme: bodyText,
          anchorY: blockRect[1],
          blockRect,
          topicSentence: anno.metadata?.topicSentence ?? quoteSel?.exact ?? null,
        });
      } else {
        highlights.push({
          id: anno.id,
          page,
          rects,
          ...(anno.metadata?.color ? { color: anno.metadata.color } : {}),
          ...(anno.metadata?.conceptId ? { conceptId: anno.metadata.conceptId } : {}),
          ...(anno.metadata?.label ?? (bodyText || quoteSel?.exact)
            ? { label: anno.metadata?.label ?? bodyText ?? quoteSel?.exact }
            : {}),
          ...(anno.metadata?.nodeKind ? { nodeKind: anno.metadata.nodeKind } : {}),
          ...(anno.metadata?.role ? { role: anno.metadata.role } : {}),
          ...(anno.metadata?.status ? { status: anno.metadata.status } : {}),
          ...(anno.metadata?.familiarity ? { familiarity: anno.metadata.familiarity } : {}),
        });
      }
    }

    return { highlights, notes, glosses };
  }

  /** Exports highlights, sticky notes, and paragraph glosses to clean Markdown (Obsidian/Notion/Logseq). */
  static toMarkdown(input: MarkdownExportInput): string {
    const pages = new Set<number>();
    for (const h of input.highlights ?? []) pages.add(h.page);
    for (const n of input.notes ?? []) pages.add(n.page);
    for (const g of input.glosses ?? []) pages.add(g.page);

    const sortedPages = Array.from(pages).sort((a, b) => a - b);
    const lines: string[] = [];
    if (input.title) {
      lines.push(`# ${input.title}`, '');
    }

    if (sortedPages.length === 0) {
      lines.push('_No annotations yet._');
      return lines.join('\n');
    }

    for (const page of sortedPages) {
      lines.push(`## Page ${page}`, '');

      const pageGlosses = (input.glosses ?? []).filter((g) => g.page === page);
      for (const g of pageGlosses) {
        lines.push(`- **[${g.facet}]** ${g.rheme}`);
        if (g.topicSentence) {
          lines.push(`  > ${g.topicSentence}`);
        }
      }
      if (pageGlosses.length > 0) {
        lines.push('');
      }

      const pageHighlights = (input.highlights ?? []).filter((h) => h.page === page);
      for (const h of pageHighlights) {
        const text = input.quotesByHighlightId?.[h.id] ?? h.label ?? `Highlight \`${h.id}\``;
        const tag = h.nodeKind ? ` \`#${h.nodeKind}\`` : '';
        lines.push(`> ${text}${tag}`, '');
      }

      const pageNotes = (input.notes ?? []).filter((n) => n.page === page);
      for (const n of pageNotes) {
        lines.push(`- **Note:** ${n.text}`);
      }

      if (pageGlosses.length > 0 || pageNotes.length > 0) {
        lines.push('');
      }
    }

    return lines.join('\n').trimEnd() + '\n';
  }
}
