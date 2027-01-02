import { CoordinateMapper } from '../coordinates.js';
import type {
  FacetStyleConfig,
  HighlightDensityMode,
  HighlightItem,
  InkStrokeItem,
  InteractionTool,
  LayerPlugin,
  LayerVisibilityState,
  NormPoint,
  NormRect,
  PageKeywordItem,
  PageLayerContext,
  ParagraphGlossItem,
  RhetoricalFacet,
  SearchHighlightTarget,
  StickyNoteItem,
  ViewerLabels,
} from '../types.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

export const DEFAULT_FACET_STYLES: Record<RhetoricalFacet, FacetStyleConfig> = {
  definition: {
    icon: '📌',
    label: 'Definition',
    description: 'Directly defines a concept or term',
    accent: '#0284c7',
    bg: 'rgba(224, 242, 254, 0.95)',
  },
  warning: {
    icon: '⚠️',
    label: 'Warning',
    description: 'Highlights risks, common pitfalls, edge cases, or limitations to avoid',
    accent: '#d97706',
    bg: 'rgba(254, 243, 199, 0.95)',
  },
  mechanism: {
    icon: '💡',
    label: 'Mechanism / Solution',
    description: 'Explains how something works, principles, solutions, or recommended actions',
    accent: '#0d9488',
    bg: 'rgba(204, 251, 241, 0.95)',
  },
  example: {
    icon: '🧪',
    label: 'Example',
    description: 'Concrete illustration, scenario, code sample, or supporting evidence',
    accent: '#7c3aed',
    bg: 'rgba(243, 232, 255, 0.95)',
  },
  point: {
    icon: '🔹',
    label: 'Key Point',
    description: 'Background context, general note, or transitional statement',
    accent: '#475569',
    bg: 'rgba(241, 245, 249, 0.95)',
  },
};

export function resolveFacetStyle(
  facet: RhetoricalFacet,
  overrides?: Partial<Record<RhetoricalFacet, Partial<FacetStyleConfig>>>,
): FacetStyleConfig {
  const base = DEFAULT_FACET_STYLES[facet] ?? DEFAULT_FACET_STYLES.point;
  const override = overrides?.[facet];
  return override ? { ...base, ...override } : base;
}

const NODE_KIND_COLORS: Record<string, string> = {
  concept: '#d97706',     // warm amber-600 (calm underline & soft pastel)
  mechanism: '#0284c7',   // sky-600
  claim: '#9333ea',       // purple-600
  case_study: '#16a34a',  // green-600
  agent: '#ea580c',       // orange-600
};

export function rectOverlapRatio(a: NormRect, b: NormRect): number {
  const x0 = Math.max(a[0], b[0]);
  const y0 = Math.max(a[1], b[1]);
  const x1 = Math.min(a[2], b[2]);
  const y1 = Math.min(a[3], b[3]);
  if (x1 <= x0 || y1 <= y0) return 0;
  const inter = (x1 - x0) * (y1 - y0);
  const areaA = Math.max(1e-7, (a[2] - a[0]) * (a[3] - a[1]));
  const areaB = Math.max(1e-7, (b[2] - b[0]) * (b[3] - b[1]));
  return inter / Math.min(areaA, areaB);
}

export function rectsOverlapList(candidateRects: NormRect[], existingRects: NormRect[]): boolean {
  for (const cr of candidateRects) {
    for (const er of existingRects) {
      if (rectOverlapRatio(cr, er) >= 0.65) return true;
    }
  }
  return false;
}

export function extractSelectionNormRects(
  selection: Selection | null,
  pageElement: HTMLElement,
): { term: string; rects: NormRect[] } | null {
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
  const term = selection.toString().replace(/\s+/g, ' ').trim();
  if (!term) return null;

  const range = selection.getRangeAt(0);
  if (!pageElement.contains(range.commonAncestorContainer)) return null;

  const pageBox = pageElement.getBoundingClientRect();
  if (pageBox.width <= 0 || pageBox.height <= 0) return null;

  const rawRects = Array.from(range.getClientRects()).filter((r) => r.width >= 1 && r.height >= 1);
  if (rawRects.length === 0) return null;

  // Merge client rects on the same line into tight normalized rects
  const merged: Array<{ left: number; top: number; right: number; bottom: number }> = [];
  for (const r of rawRects) {
    const prev = merged[merged.length - 1];
    if (prev && Math.abs(r.top - prev.top) <= 4 && Math.abs(r.bottom - prev.bottom) <= 4) {
      prev.left = Math.min(prev.left, r.left);
      prev.top = Math.min(prev.top, r.top);
      prev.right = Math.max(prev.right, r.right);
      prev.bottom = Math.max(prev.bottom, r.bottom);
    } else {
      merged.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
    }
  }

  const rects: NormRect[] = merged.map((r) =>
    CoordinateMapper.clampNormRect([
      (r.left - pageBox.left) / pageBox.width,
      (r.top - pageBox.top) / pageBox.height,
      (r.right - pageBox.left) / pageBox.width,
      (r.bottom - pageBox.top) / pageBox.height,
    ]),
  );

  return { term, rects };
}

export interface SvgOverlayCallbacks {
  onHighlightClick?: (item: HighlightItem, anchorEl: Element) => void;
  onHighlightHover?: (item: HighlightItem | null, anchorEl: Element | null) => void;
  onNoteClick?: (note: StickyNoteItem) => void;
  onNoteMove?: (note: StickyNoteItem, newPosition: NormPoint) => void;
  onNoteCreate?: (page: number, position: NormPoint) => void;
  onInkComplete?: (page: number, points: NormPoint[]) => void;
  /** Optional pressure-aware ink callback (fired alongside `onInkComplete`). */
  onInkCompleteWithPressure?: (page: number, points: NormPoint[], pressures: number[]) => void;
  onMarquee3DComplete?: (page: number, normRect: NormRect) => void;
  onMarkKeywordComplete?: (page: number, normRects: NormRect[], term: string) => void;
  onPageKeywordClick?: (keyword: PageKeywordItem, anchorEl: Element) => void;
  onParagraphGlossHover?: (gloss: ParagraphGlossItem | null) => void;
  onParagraphGlossClick?: (gloss: ParagraphGlossItem) => void;
}

export interface SvgOverlayData {
  highlights: HighlightItem[];
  notes: StickyNoteItem[];
  inks: InkStrokeItem[];
  pageKeywords?: PageKeywordItem[];
  paragraphGlosses?: ParagraphGlossItem[];
  activeGlossId?: string | null;
  activeKeywordId?: string | null;
  activeConceptId?: string | null;
  highlightDensity?: HighlightDensityMode;
  showAllTopicSentences?: boolean;
  visibility: LayerVisibilityState;
  tool: InteractionTool;
  searchHighlight?: SearchHighlightTarget | null;
  labels?: ViewerLabels;
}

/**
 * Vector SVG + HTML Overlay Layer using `[0..1]` normalized coordinates (`viewBox="0 0 1000 1000"`).
 * Guarantees zero coordinate drift across 50%-400% zoom and HiDPI screens.
 */
export class SvgOverlayLayer implements LayerPlugin {
  readonly id = 'svg-semantic-annotation-layer';
  private svgEl: SVGSVGElement | null = null;
  private notesContainerEl: HTMLDivElement | null = null;
  private context: PageLayerContext | null = null;
  private data: SvgOverlayData;
  private callbacks: SvgOverlayCallbacks;
  private activeInkPoints: NormPoint[] = [];
  private activeInkPressures: number[] = [];
  private activeInkPath: SVGPathElement | null = null;
  private marqueeStart: NormPoint | null = null;
  private marqueeRectEl: SVGRectElement | null = null;
  private highlightNodes = new Map<string, { el: SVGGElement; sig: string }>();
  private keywordNodes = new Map<string, { el: SVGGElement; sig: string }>();
  private glossSvgNodes = new Map<string, { el: SVGGElement; sig: string }>();
  private glossBtnNodes = new Map<string, { el: HTMLButtonElement; sig: string }>();
  private inkNodes = new Map<string, { el: SVGPathElement; sig: string }>();
  private noteNodes = new Map<string, { el: HTMLButtonElement; sig: string }>();
  private searchGroupEl: SVGGElement | null = null;
  private lastSearchSig = '';
  private lastMountedPage: number | null = null;
  private onTextMouseUp = () => {
    if (this.data.tool !== 'markKeyword' || !this.context) return;
    const sel = window.getSelection();
    const picked = extractSelectionNormRects(sel, this.context.pageElement);
    if (!picked) return;
    sel?.removeAllRanges();
    this.callbacks.onMarkKeywordComplete?.(this.context.pageNumber, picked.rects, picked.term);
  };

  constructor(data: SvgOverlayData, callbacks: SvgOverlayCallbacks = {}) {
    this.data = data;
    this.callbacks = callbacks;
  }

  setData(data: SvgOverlayData): void {
    this.data = data;
    this.render();
  }

  /**
   * Incrementally inserts or updates a single highlight item by `id` without
   * rebuilding unchanged overlay DOM nodes (ideal for streaming LLM output).
   */
  upsertHighlight(item: HighlightItem): void {
    const idx = this.data.highlights.findIndex((h) => h.id === item.id);
    const highlights =
      idx >= 0
        ? this.data.highlights.map((h, i) => (i === idx ? item : h))
        : [...this.data.highlights, item];
    this.data = { ...this.data, highlights };
    this.render();
  }

  /**
   * Incrementally inserts or updates a single page keyword item by `id` without
   * rebuilding unchanged overlay DOM nodes.
   */
  upsertPageKeyword(item: PageKeywordItem): void {
    const list = this.data.pageKeywords ?? [];
    const idx = list.findIndex((k) => k.id === item.id);
    const pageKeywords =
      idx >= 0 ? list.map((k, i) => (i === idx ? item : k)) : [...list, item];
    this.data = { ...this.data, pageKeywords };
    this.render();
  }

  /**
   * Incrementally inserts or updates a single paragraph gloss item by `id` without
   * rebuilding unchanged overlay DOM nodes (ideal for streaming AI summaries).
   */
  upsertParagraphGloss(item: ParagraphGlossItem): void {
    const list = this.data.paragraphGlosses ?? [];
    const idx = list.findIndex((g) => g.id === item.id);
    const paragraphGlosses =
      idx >= 0 ? list.map((g, i) => (i === idx ? item : g)) : [...list, item];
    this.data = { ...this.data, paragraphGlosses };
    this.render();
  }

  /**
   * Removes a single overlay item by category and `id`, triggering an O(Δ) DOM diff.
   */
  removeOverlayItem(
    kind: 'highlight' | 'keyword' | 'gloss' | 'ink' | 'note',
    id: string,
  ): void {
    switch (kind) {
      case 'highlight':
        this.data = {
          ...this.data,
          highlights: this.data.highlights.filter((h) => h.id !== id),
        };
        break;
      case 'keyword':
        this.data = {
          ...this.data,
          pageKeywords: (this.data.pageKeywords ?? []).filter((k) => k.id !== id),
        };
        break;
      case 'gloss':
        this.data = {
          ...this.data,
          paragraphGlosses: (this.data.paragraphGlosses ?? []).filter((g) => g.id !== id),
        };
        break;
      case 'ink':
        this.data = { ...this.data, inks: this.data.inks.filter((i) => i.id !== id) };
        break;
      case 'note':
        this.data = { ...this.data, notes: this.data.notes.filter((n) => n.id !== id) };
        break;
    }
    this.render();
  }

  setCallbacks(callbacks: SvgOverlayCallbacks): void {
    this.callbacks = callbacks;
  }

  mount(context: PageLayerContext): void {
    this.context = context;

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 1000 1000');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.classList.add('cr-pdf-svg-layer');
    Object.assign(svg.style, {
      position: 'absolute',
      inset: '0',
      width: '100%',
      height: '100%',
      zIndex: '3',
      pointerEvents: 'none',
    });

    const notesDiv = document.createElement('div');
    notesDiv.classList.add('cr-pdf-notes-layer');
    Object.assign(notesDiv.style, {
      position: 'absolute',
      inset: '0',
      width: '100%',
      height: '100%',
      zIndex: '8',
      pointerEvents: 'none',
    });

    this.attachPointerListeners(svg);
    context.pageElement.dataset.pageNumber = String(context.pageNumber);
    context.pageElement.addEventListener('mouseup', this.onTextMouseUp);
    context.pageElement.appendChild(svg);
    context.pageElement.appendChild(notesDiv);

    this.svgEl = svg;
    this.notesContainerEl = notesDiv;
    this.render();
  }

  update(context: PageLayerContext): void {
    if (this.context && this.context.pageElement !== context.pageElement) {
      this.context.pageElement.removeEventListener('mouseup', this.onTextMouseUp);
    }
    this.context = context;
    context.pageElement.dataset.pageNumber = String(context.pageNumber);
    context.pageElement.removeEventListener('mouseup', this.onTextMouseUp);
    context.pageElement.addEventListener('mouseup', this.onTextMouseUp);
    this.render();
  }

  private clearKeyedCaches(): void {
    for (const { el } of this.highlightNodes.values()) el.remove();
    this.highlightNodes.clear();
    for (const { el } of this.keywordNodes.values()) el.remove();
    this.keywordNodes.clear();
    for (const { el } of this.glossSvgNodes.values()) el.remove();
    this.glossSvgNodes.clear();
    for (const { el } of this.glossBtnNodes.values()) el.remove();
    this.glossBtnNodes.clear();
    for (const { el } of this.inkNodes.values()) el.remove();
    this.inkNodes.clear();
    for (const { el } of this.noteNodes.values()) el.remove();
    this.noteNodes.clear();
    this.searchGroupEl?.remove();
    this.searchGroupEl = null;
    this.lastSearchSig = '';
    this.lastMountedPage = null;
  }

  unmount(): void {
    this.context?.pageElement.removeEventListener('mouseup', this.onTextMouseUp);
    this.clearKeyedCaches();
    this.svgEl?.remove();
    this.notesContainerEl?.remove();
    this.svgEl = null;
    this.notesContainerEl = null;
    this.context = null;
  }

  private attachPointerListeners(svg: SVGSVGElement): void {
    svg.addEventListener('pointerdown', (ev) => {
      if (!this.context) return;
      const rect = svg.getBoundingClientRect();
      const pt = CoordinateMapper.clientPointToNorm(ev.clientX, ev.clientY, rect);

      if (this.data.tool === 'note') {
        ev.stopPropagation();
        this.callbacks.onNoteCreate?.(this.context.pageNumber, pt);
        return;
      }

      if (this.data.tool === 'marquee3d') {
        ev.stopPropagation();
        svg.setPointerCapture(ev.pointerId);
        this.marqueeStart = pt;
        const rectEl = document.createElementNS(SVG_NS, 'rect');
        rectEl.setAttribute('fill', 'rgba(56, 189, 248, 0.18)');
        rectEl.setAttribute('stroke', '#0284c7');
        rectEl.setAttribute('stroke-width', '2');
        rectEl.setAttribute('stroke-dasharray', '5 3');
        rectEl.setAttribute('x', (pt[0] * 1000).toFixed(2));
        rectEl.setAttribute('y', (pt[1] * 1000).toFixed(2));
        rectEl.setAttribute('width', '0');
        rectEl.setAttribute('height', '0');
        svg.appendChild(rectEl);
        this.marqueeRectEl = rectEl;
        return;
      }

      if (this.data.tool === 'ink') {
        ev.stopPropagation();
        svg.setPointerCapture(ev.pointerId);
        const pressure = ev.pressure > 0 ? ev.pressure : 0.5;
        this.activeInkPoints = [pt];
        this.activeInkPressures = [pressure];
        const path = document.createElementNS(SVG_NS, 'path');
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke', '#ef4444');
        path.setAttribute('stroke-width', String(Math.max(1.2, Math.min(5, 1.5 + pressure * 2.5))));
        path.setAttribute('stroke-linecap', 'round');
        path.setAttribute('stroke-linejoin', 'round');
        path.setAttribute('d', this.pointsToSvgPath(this.activeInkPoints));
        svg.appendChild(path);
        this.activeInkPath = path;
      }
    });

    svg.addEventListener('pointermove', (ev) => {
      if (this.data.tool === 'marquee3d' && this.marqueeStart && this.marqueeRectEl) {
        const rect = svg.getBoundingClientRect();
        const pt = CoordinateMapper.clientPointToNorm(ev.clientX, ev.clientY, rect);
        const [x0, y0, x1, y1] = CoordinateMapper.clampNormRect([
          this.marqueeStart[0],
          this.marqueeStart[1],
          pt[0],
          pt[1],
        ]);
        this.marqueeRectEl.setAttribute('x', (x0 * 1000).toFixed(2));
        this.marqueeRectEl.setAttribute('y', (y0 * 1000).toFixed(2));
        this.marqueeRectEl.setAttribute('width', ((x1 - x0) * 1000).toFixed(2));
        this.marqueeRectEl.setAttribute('height', ((y1 - y0) * 1000).toFixed(2));
        return;
      }
      if (this.data.tool !== 'ink' || !this.activeInkPath) return;
      const rect = svg.getBoundingClientRect();
      const pt = CoordinateMapper.clientPointToNorm(ev.clientX, ev.clientY, rect);
      const pressure = ev.pressure > 0 ? ev.pressure : 0.5;
      this.activeInkPoints.push(pt);
      this.activeInkPressures.push(pressure);
      this.activeInkPath.setAttribute('d', this.pointsToSvgPath(this.activeInkPoints));
    });

    const finishPointer = (ev: PointerEvent) => {
      if (this.data.tool === 'marquee3d' && this.marqueeStart && this.context) {
        const rect = svg.getBoundingClientRect();
        const pt = CoordinateMapper.clientPointToNorm(ev.clientX, ev.clientY, rect);
        const normRect = CoordinateMapper.clampNormRect([
          this.marqueeStart[0],
          this.marqueeStart[1],
          pt[0],
          pt[1],
        ]);
        this.marqueeRectEl?.remove();
        this.marqueeRectEl = null;
        this.marqueeStart = null;
        if (normRect[2] - normRect[0] >= 0.025 && normRect[3] - normRect[1] >= 0.02) {
          this.callbacks.onMarquee3DComplete?.(this.context.pageNumber, normRect);
        }
        return;
      }
      if (this.data.tool !== 'ink' || !this.activeInkPath || !this.context) return;
      const pts = [...this.activeInkPoints];
      const pressures = [...this.activeInkPressures];
      this.activeInkPoints = [];
      this.activeInkPressures = [];
      this.activeInkPath = null;
      if (pts.length >= 2) {
        this.callbacks.onInkComplete?.(this.context.pageNumber, pts);
        this.callbacks.onInkCompleteWithPressure?.(this.context.pageNumber, pts, pressures);
      }
    };

    svg.addEventListener('pointerup', finishPointer);
    svg.addEventListener('pointercancel', finishPointer);
  }

  private pointsToSvgPath(points: NormPoint[]): string {
    return points
      .map((p, idx) => {
        const x = (p[0] * 1000).toFixed(2);
        const y = (p[1] * 1000).toFixed(2);
        return `${idx === 0 ? 'M' : 'L'} ${x} ${y}`;
      })
      .join(' ');
  }

  private render(): void {
    if (!this.svgEl || !this.notesContainerEl || !this.context) return;
    const { pageNumber, pageElement } = this.context;
    const {
      highlights,
      notes,
      inks,
      pageKeywords = [],
      paragraphGlosses = [],
      activeGlossId = null,
      activeKeywordId = null,
      activeConceptId = null,
      highlightDensity = 'minimal',
      showAllTopicSentences = false,
      visibility,
      tool,
      searchHighlight,
    } = this.data;

    // Only capture pointer events on the SVG canvas when drawing ink, marquee3d, or placing notes
    // Note: markKeyword uses native TextLayer selection so pointerEvents stays 'none'
    const interactive = tool === 'ink' || tool === 'note' || tool === 'marquee3d';
    this.svgEl.dataset.tool = tool;
    this.svgEl.style.pointerEvents = interactive ? 'auto' : 'none';
    this.svgEl.style.touchAction = tool === 'ink' || tool === 'marquee3d' ? 'none' : 'auto';
    this.svgEl.style.cursor =
      tool === 'ink' || tool === 'marquee3d'
        ? 'crosshair'
        : tool === 'note'
          ? 'copy'
          : tool === 'markKeyword'
            ? 'text'
            : 'default';

    if (this.lastMountedPage !== null && this.lastMountedPage !== pageNumber) {
      this.clearKeyedCaches();
    }
    this.lastMountedPage = pageNumber;

    const pruneMissing = <T extends Element>(
      cache: Map<string, { el: T; sig: string }>,
      keepIds: Set<string>,
    ): void => {
      for (const [id, entry] of cache) {
        if (!keepIds.has(id)) {
          entry.el.remove();
          cache.delete(id);
        }
      }
    };

    const renderedHighlightRects: NormRect[] = [];
    const seenConceptsOnPage = new Set<string>();
    const activeHighlightIds = new Set<string>();

    if (visibility.semanticHighlights) {
      for (const hl of highlights) {
        if (hl.page !== pageNumber) continue;
        const conceptKey = hl.conceptId ?? hl.id;
        const isSpotlit =
          activeConceptId !== null && Boolean(hl.conceptId) && hl.conceptId === activeConceptId;

        if (highlightDensity === 'clean' && !isSpotlit) continue;
        if (highlightDensity === 'minimal' && !isSpotlit && seenConceptsOnPage.has(conceptKey)) {
          continue;
        }
        seenConceptsOnPage.add(conceptKey);
        activeHighlightIds.add(hl.id);

        for (const nr of hl.rects) {
          renderedHighlightRects.push(CoordinateMapper.clampNormRect(nr));
        }

        const sig = JSON.stringify([
          hl.rects,
          hl.color ?? '',
          hl.nodeKind ?? '',
          hl.status ?? '',
          hl.familiarity ?? '',
          hl.label ?? '',
          isSpotlit,
          highlightDensity,
          tool,
        ]);
        const cached = this.highlightNodes.get(hl.id);
        if (cached && cached.sig === sig) continue;
        if (cached) cached.el.remove();

        const accent = hl.color ?? NODE_KIND_COLORS[hl.nodeKind ?? 'concept'] ?? '#d97706';
        const isProposed = hl.status === 'proposed';
        const isFocus = hl.familiarity === 'focus';

        const g = document.createElementNS(SVG_NS, 'g');
        g.dataset.overlayId = hl.id;
        g.style.pointerEvents = 'none';

        const bgRects: SVGRectElement[] = [];
        const baseFillOpacity = isSpotlit
          ? 0.24
          : highlightDensity === 'minimal'
            ? isFocus
              ? 0.14
              : 0
            : isProposed
              ? 0.13
              : 0.2;

        const canInteractHl = tool === 'select' || tool === 'markKeyword';

        for (const nr of hl.rects) {
          const clamped = CoordinateMapper.clampNormRect(nr);
          const [x0, y0, x1, y1] = clamped;

          const rect = document.createElementNS(SVG_NS, 'rect');
          rect.setAttribute('x', (x0 * 1000).toFixed(2));
          rect.setAttribute('y', (y0 * 1000).toFixed(2));
          rect.setAttribute('width', Math.max(1, (x1 - x0) * 1000).toFixed(2));
          rect.setAttribute('height', Math.max(1, (y1 - y0) * 1000).toFixed(2));
          rect.setAttribute('rx', '2');
          rect.setAttribute('fill', accent);
          rect.setAttribute('fill-opacity', String(baseFillOpacity));
          rect.style.pointerEvents = 'none';
          g.appendChild(rect);
          bgRects.push(rect);

          const uy = Math.min(999, y1 * 1000 + 1.5).toFixed(2);
          // Minimal Underline cue placed cleanly below descenders (y1 + 1.5 in 1000-space)
          if (highlightDensity !== 'full' || isProposed || isSpotlit) {
            const line = document.createElementNS(SVG_NS, 'line');
            line.setAttribute('x1', (x0 * 1000).toFixed(2));
            line.setAttribute('x2', (x1 * 1000).toFixed(2));
            line.setAttribute('y1', uy);
            line.setAttribute('y2', uy);
            line.setAttribute('stroke', accent);
            line.setAttribute('stroke-width', isSpotlit || isFocus ? '1.8' : '1.3');
            line.setAttribute('stroke-opacity', isSpotlit ? '0.95' : isFocus ? '0.72' : '0.45');
            if (isProposed && !isFocus && !isSpotlit) {
              line.setAttribute('stroke-dasharray', '3 2');
            }
            line.style.pointerEvents = 'none';
            g.appendChild(line);
          }

          // Transparent hit-target along underline only so text selection across highlights works
          const hitLine = document.createElementNS(SVG_NS, 'line');
          hitLine.setAttribute('x1', (x0 * 1000).toFixed(2));
          hitLine.setAttribute('x2', (x1 * 1000).toFixed(2));
          hitLine.setAttribute('y1', uy);
          hitLine.setAttribute('y2', uy);
          hitLine.setAttribute('stroke', 'transparent');
          hitLine.setAttribute('stroke-width', '7');
          hitLine.style.pointerEvents = canInteractHl ? 'stroke' : 'none';
          hitLine.style.cursor = 'pointer';
          hitLine.addEventListener('click', (e) => {
            e.stopPropagation();
            this.callbacks.onHighlightClick?.(hl, g);
          });
          hitLine.addEventListener('mouseenter', () => {
            for (const r of bgRects) r.setAttribute('fill-opacity', '0.22');
            this.callbacks.onHighlightHover?.(hl, g);
          });
          hitLine.addEventListener('mouseleave', () => {
            for (const r of bgRects) r.setAttribute('fill-opacity', String(baseFillOpacity));
            this.callbacks.onHighlightHover?.(null, null);
          });
          g.appendChild(hitLine);
        }

        this.svgEl.appendChild(g);
        this.highlightNodes.set(hl.id, { el: g, sig });
      }
    }
    pruneMissing(this.highlightNodes, activeHighlightIds);

    // Page-level Keywords: Minimal Underline + First-Occurrence + De-overlapping + Hover-to-Spotlight
    const seenKeywordTerms = new Set<string>();
    const activeKeywordIds = new Set<string>();
    for (const kw of pageKeywords) {
      if (kw.page !== pageNumber) continue;
      const normTerm = kw.term.trim().toLowerCase();
      const isSpotlit = activeKeywordId !== null && kw.id === activeKeywordId;

      if (highlightDensity === 'clean' && !isSpotlit) continue;
      if (highlightDensity === 'minimal' && !isSpotlit) {
        if (seenKeywordTerms.has(normTerm)) continue;
        if (rectsOverlapList(kw.rects, renderedHighlightRects)) continue;
      }
      seenKeywordTerms.add(normTerm);
      activeKeywordIds.add(kw.id);

      const kwPrefix = this.data.labels?.keywordTooltipPrefix ?? 'Keyword';
      const kwSavedSuffix = this.data.labels?.keywordSavedSuffix ?? '(saved)';
      const sig = JSON.stringify([
        kw.term,
        kw.rects,
        Boolean(kw.saved),
        isSpotlit,
        highlightDensity,
        tool,
        kwPrefix,
        kwSavedSuffix,
      ]);
      const cached = this.keywordNodes.get(kw.id);
      if (cached && cached.sig === sig) continue;
      if (cached) cached.el.remove();

      const g = document.createElementNS(SVG_NS, 'g');
      g.dataset.overlayId = kw.id;
      g.style.pointerEvents = 'none';

      const title = document.createElementNS(SVG_NS, 'title');
      title.textContent = `${kwPrefix}: ${kw.term}${kw.saved ? ` ${kwSavedSuffix}` : ''}`;
      g.appendChild(title);

      const kwBgRects: SVGRectElement[] = [];
      const kwBaseFill = isSpotlit
        ? 0.22
        : highlightDensity === 'full'
          ? kw.saved
            ? 0.14
            : 0.08
          : 0;
      const canInteractKw = tool === 'select' || tool === 'markKeyword';

      for (const nr of kw.rects) {
        const [x0, y0, x1, y1] = CoordinateMapper.clampNormRect(nr);
        const rect = document.createElementNS(SVG_NS, 'rect');
        rect.setAttribute('x', (x0 * 1000).toFixed(2));
        rect.setAttribute('y', (y0 * 1000).toFixed(2));
        rect.setAttribute('width', Math.max(1, (x1 - x0) * 1000).toFixed(2));
        rect.setAttribute('height', Math.max(1, (y1 - y0) * 1000).toFixed(2));
        rect.setAttribute('rx', '2');
        rect.setAttribute('fill', '#14b8a6');
        rect.setAttribute('fill-opacity', String(kwBaseFill));
        rect.style.pointerEvents = 'none';
        g.appendChild(rect);
        kwBgRects.push(rect);

        const line = document.createElementNS(SVG_NS, 'line');
        const uy = Math.min(999, y1 * 1000 + 1.5).toFixed(2);
        line.setAttribute('x1', (x0 * 1000).toFixed(2));
        line.setAttribute('x2', (x1 * 1000).toFixed(2));
        line.setAttribute('y1', uy);
        line.setAttribute('y2', uy);
        line.setAttribute('stroke', '#0d9488');
        line.setAttribute('stroke-width', isSpotlit ? '2.0' : kw.saved ? '1.5' : '1.2');
        line.setAttribute('stroke-opacity', isSpotlit ? '0.95' : kw.saved ? '0.58' : '0.40');
        if (!kw.saved && !isSpotlit) {
          line.setAttribute('stroke-dasharray', '2.5 2');
        }
        line.style.pointerEvents = 'none';
        g.appendChild(line);

        // Transparent hit-target on the underline only so dragging across keyword text selects cleanly
        const hitLine = document.createElementNS(SVG_NS, 'line');
        hitLine.setAttribute('x1', (x0 * 1000).toFixed(2));
        hitLine.setAttribute('x2', (x1 * 1000).toFixed(2));
        hitLine.setAttribute('y1', uy);
        hitLine.setAttribute('y2', uy);
        hitLine.setAttribute('stroke', 'transparent');
        hitLine.setAttribute('stroke-width', '7');
        hitLine.style.pointerEvents = canInteractKw ? 'stroke' : 'none';
        hitLine.style.cursor = 'pointer';
        hitLine.addEventListener('mouseenter', () => {
          for (const r of kwBgRects) r.setAttribute('fill-opacity', '0.18');
        });
        hitLine.addEventListener('mouseleave', () => {
          for (const r of kwBgRects) r.setAttribute('fill-opacity', String(kwBaseFill));
        });
        hitLine.addEventListener('click', (e) => {
          e.stopPropagation();
          this.callbacks.onPageKeywordClick?.(kw, g);
        });
        g.appendChild(hitLine);
      }

      this.svgEl.appendChild(g);
      this.keywordNodes.set(kw.id, { el: g, sig });
    }
    pruneMissing(this.keywordNodes, activeKeywordIds);

    // Paragraph Comprehension Layer (ADR-27 / Section 9: Compact Icon-Only Marker + Topic Sentence Spotlight, no left border bar)
    const activeGlossIds = new Set<string>();
    for (const gloss of paragraphGlosses) {
      if (gloss.page !== pageNumber) continue;
      activeGlossIds.add(gloss.id);
      const fStyle = resolveFacetStyle(gloss.facet, this.data.labels?.facetStyles);
      const isFocused = activeGlossId === gloss.id;

      const svgSig = JSON.stringify([
        gloss.facet,
        gloss.rhemeRects ?? [],
        gloss.topicSentenceRects ?? [],
        isFocused,
        showAllTopicSentences,
        fStyle.accent,
      ]);
      const cachedSvg = this.glossSvgNodes.get(gloss.id);
      if (!cachedSvg || cachedSvg.sig !== svgSig) {
        if (cachedSvg) cachedSvg.el.remove();
        const gg = document.createElementNS(SVG_NS, 'g');
        gg.dataset.overlayId = gloss.id;
        gg.style.pointerEvents = 'none';

        // 1. Topic Sentence per-line faint highlight (shown on Hover-to-Spotlight or Skim Mode toggle)
        if ((showAllTopicSentences || isFocused) && gloss.topicSentenceRects?.length) {
          for (const sr of gloss.topicSentenceRects) {
            const [sx0, sy0, sx1, sy1] = CoordinateMapper.clampNormRect(sr);
            const sRect = document.createElementNS(SVG_NS, 'rect');
            sRect.setAttribute('x', (sx0 * 1000).toFixed(2));
            sRect.setAttribute('y', (sy0 * 1000).toFixed(2));
            sRect.setAttribute('width', Math.max(2, (sx1 - sx0) * 1000).toFixed(2));
            sRect.setAttribute('height', Math.max(2, (sy1 - sy0) * 1000).toFixed(2));
            sRect.setAttribute('rx', '2');
            sRect.setAttribute('fill', fStyle.accent);
            sRect.setAttribute('fill-opacity', isFocused ? '0.19' : '0.10');
            gg.appendChild(sRect);
          }
        }

        // 2. Subtle underline under the paragraph's primary Rheme phrase
        if (gloss.rhemeRects?.length) {
          for (const rr of gloss.rhemeRects) {
            const [rx0, , rx1, ry1] = CoordinateMapper.clampNormRect(rr);
            const uLine = document.createElementNS(SVG_NS, 'line');
            uLine.setAttribute('x1', (rx0 * 1000).toFixed(2));
            uLine.setAttribute('y1', (ry1 * 1000).toFixed(2));
            uLine.setAttribute('x2', (rx1 * 1000).toFixed(2));
            uLine.setAttribute('y2', (ry1 * 1000).toFixed(2));
            uLine.setAttribute('stroke', fStyle.accent);
            uLine.setAttribute('stroke-width', isFocused ? '2.2' : '1.4');
            uLine.setAttribute('stroke-opacity', isFocused ? '0.95' : '0.65');
            gg.appendChild(uLine);
          }
        }

        this.svgEl.appendChild(gg);
        this.glossSvgNodes.set(gloss.id, { el: gg, sig: svgSig });
      }

      const gistPrefix = this.data.labels?.paragraphGistPrefix ?? 'Paragraph gist';
      const topicPrefix = this.data.labels?.topicSentencePrefix ?? 'Topic sentence';
      const btnSig = JSON.stringify([
        gloss.facet,
        gloss.rheme,
        gloss.secondaryTerms ?? [],
        gloss.topicSentence ?? '',
        gloss.anchorY,
        isFocused,
        fStyle,
        gistPrefix,
        topicPrefix,
      ]);
      const cachedBtn = this.glossBtnNodes.get(gloss.id);
      if (cachedBtn && cachedBtn.sig === btnSig) continue;
      if (cachedBtn) cachedBtn.el.remove();

      // 3. Compact Icon-Only Marker on the right margin (click opens & highlights in Right Menu)
      const iconBtn = document.createElement('button');
      iconBtn.type = 'button';
      iconBtn.dataset.overlayId = gloss.id;
      const tipParts = [
        `${fStyle.icon} ${fStyle.label} (${fStyle.description})`,
        `${gistPrefix}: ${gloss.rheme}`,
      ];
      if (gloss.secondaryTerms?.length) tipParts.push(`+ ${gloss.secondaryTerms.join(', ')}`);
      if (gloss.topicSentence) tipParts.push(`${topicPrefix}: "${gloss.topicSentence}"`);
      iconBtn.title = tipParts.join('\n');
      iconBtn.textContent = fStyle.icon;
      Object.assign(iconBtn.style, {
        position: 'absolute',
        right: '6px',
        top: `${(CoordinateMapper.clamp01(gloss.anchorY) * 100).toFixed(3)}%`,
        width: '24px',
        height: '24px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        pointerEvents: 'auto',
        cursor: 'pointer',
        background: fStyle.bg,
        color: '#0f172a',
        border: `1.5px solid ${fStyle.accent}`,
        borderRadius: '999px',
        padding: '0',
        fontSize: '12px',
        lineHeight: '1',
        boxShadow: isFocused
          ? `0 0 0 3px ${fStyle.accent}44, 0 3px 10px rgba(15, 23, 42, 0.24)`
          : '0 1px 4px rgba(15, 23, 42, 0.14)',
        transform: isFocused ? 'scale(1.16)' : 'scale(1)',
        zIndex: isFocused ? '8' : '6',
        transition: 'transform 0.12s ease, box-shadow 0.12s ease',
      });

      iconBtn.addEventListener('mouseenter', () => {
        if (this.data.activeGlossId !== gloss.id) {
          this.callbacks.onParagraphGlossHover?.(gloss);
        }
      });
      iconBtn.addEventListener('mouseleave', () => {
        if (this.data.activeGlossId === gloss.id) {
          this.callbacks.onParagraphGlossHover?.(null);
        }
      });
      iconBtn.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        this.callbacks.onParagraphGlossClick?.(gloss);
      });
      iconBtn.addEventListener('click', (e) => {
        e.stopPropagation();
      });

      this.notesContainerEl.appendChild(iconBtn);
      this.glossBtnNodes.set(gloss.id, { el: iconBtn, sig: btnSig });
    }
    pruneMissing(this.glossSvgNodes, activeGlossIds);
    pruneMissing(this.glossBtnNodes, activeGlossIds);

    const activeInkIds = new Set<string>();
    if (visibility.inkStrokes) {
      for (const ink of inks) {
        if (ink.page !== pageNumber || ink.points.length < 2) continue;
        activeInkIds.add(ink.id);
        const sig = JSON.stringify([ink.points, ink.color ?? '', ink.strokeWidth ?? '', ink.pressures ?? []]);
        const cached = this.inkNodes.get(ink.id);
        if (cached && cached.sig === sig) continue;
        if (cached) cached.el.remove();

        const path = document.createElementNS(SVG_NS, 'path');
        path.dataset.overlayId = ink.id;
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke', ink.color ?? '#ef4444');
        const avgPressure =
          ink.pressures && ink.pressures.length > 0
            ? ink.pressures.reduce((a, b) => a + b, 0) / ink.pressures.length
            : null;
        const effectiveWidth =
          ink.strokeWidth ??
          (avgPressure !== null ? Math.max(1.2, Math.min(5, 1.5 + avgPressure * 2.5)) : 2.5);
        path.setAttribute('stroke-width', String(Number(effectiveWidth.toFixed(2))));
        path.setAttribute('stroke-linecap', 'round');
        path.setAttribute('stroke-linejoin', 'round');
        path.setAttribute('d', this.pointsToSvgPath(ink.points));
        this.svgEl.appendChild(path);
        this.inkNodes.set(ink.id, { el: path, sig });
      }
    }
    pruneMissing(this.inkNodes, activeInkIds);

    const activeNoteIds = new Set<string>();
    if (visibility.stickyNotes) {
      for (const note of notes) {
        if (note.page !== pageNumber) continue;
        activeNoteIds.add(note.id);
        const sig = JSON.stringify([note.position, note.text, note.color ?? '']);
        const cached = this.noteNodes.get(note.id);
        if (cached && cached.sig === sig) continue;
        if (cached) cached.el.remove();

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.overlayId = note.id;
        btn.title = note.text;
        btn.setAttribute('aria-label', `Sticky note on page ${pageNumber}: ${note.text}`);
        btn.textContent = '📝';
        Object.assign(btn.style, {
          position: 'absolute',
          left: `${(note.position[0] * 100).toFixed(3)}%`,
          top: `${(note.position[1] * 100).toFixed(3)}%`,
          transform: 'translate(-50%, -50%)',
          pointerEvents: 'auto',
          cursor: 'grab',
          touchAction: 'none',
          background: note.color ?? '#fef08a',
          border: '1px solid rgba(0,0,0,0.2)',
          borderRadius: '6px',
          padding: '2px 5px',
          fontSize: '13px',
          boxShadow: '0 2px 6px rgba(0,0,0,0.18)',
        });

        let dragStart: { x: number; y: number; moved: boolean; pos: NormPoint } | null = null;
        btn.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          btn.setPointerCapture(e.pointerId);
          btn.style.cursor = 'grabbing';
          dragStart = { x: e.clientX, y: e.clientY, moved: false, pos: note.position };
        });
        btn.addEventListener('pointermove', (e) => {
          if (!dragStart || !this.notesContainerEl) return;
          if (!dragStart.moved && Math.hypot(e.clientX - dragStart.x, e.clientY - dragStart.y) > 4) {
            dragStart.moved = true;
          }
          if (dragStart.moved) {
            const pos = CoordinateMapper.clientPointToNorm(
              e.clientX,
              e.clientY,
              this.notesContainerEl.getBoundingClientRect(),
            );
            dragStart.pos = pos;
            btn.style.left = `${(pos[0] * 100).toFixed(3)}%`;
            btn.style.top = `${(pos[1] * 100).toFixed(3)}%`;
          }
        });
        btn.addEventListener('pointerup', (e) => {
          e.stopPropagation();
          btn.style.cursor = 'grab';
          if (!dragStart) return;
          const { moved, pos } = dragStart;
          dragStart = null;
          if (moved) {
            this.callbacks.onNoteMove?.(note, pos);
          } else {
            this.callbacks.onNoteClick?.(note);
          }
        });
        btn.addEventListener('pointercancel', () => {
          btn.style.cursor = 'grab';
          dragStart = null;
        });
        this.notesContainerEl.appendChild(btn);
        this.noteNodes.set(note.id, { el: btn, sig });
      }
    }
    pruneMissing(this.noteNodes, activeNoteIds);

    // Search match highlight (block frame + exact TextLayer span matches + auto-scroll)
    const searchSig =
      searchHighlight && searchHighlight.page === pageNumber
        ? JSON.stringify([searchHighlight.page, searchHighlight.query, searchHighlight.blockNormRect ?? null])
        : '';
    if (searchSig !== this.lastSearchSig) {
      this.searchGroupEl?.remove();
      this.searchGroupEl = null;
      this.lastSearchSig = searchSig;

      if (searchHighlight && searchHighlight.page === pageNumber) {
        const sg = document.createElementNS(SVG_NS, 'g');
        sg.dataset.overlayKind = 'search-highlight';
        let scrollTargetEl: Element | null = null;
        let domHitCount = 0;

        const q = searchHighlight.query.trim().toLowerCase();
        if (q.length >= 2) {
          const pageBox = pageElement.getBoundingClientRect();
          if (pageBox.width > 0 && pageBox.height > 0) {
            const spans = pageElement.querySelectorAll('.cr-pdf-text-layer span');
            for (const sp of spans) {
              const rawText = sp.textContent ?? '';
              const lowerText = rawText.toLowerCase();
              if (!lowerText.includes(q)) continue;

              const rectList: DOMRect[] = [];
              const textNode = sp.firstChild;
              if (
                textNode &&
                textNode.nodeType === 3 &&
                typeof document.createRange === 'function'
              ) {
                let startIdx = 0;
                while ((startIdx = lowerText.indexOf(q, startIdx)) >= 0) {
                  const range = document.createRange();
                  const endIdx = Math.min(startIdx + q.length, textNode.textContent?.length ?? 0);
                  if (endIdx > startIdx) {
                    range.setStart(textNode, startIdx);
                    range.setEnd(textNode, endIdx);
                    for (const cr of Array.from(range.getClientRects())) {
                      if (cr.width >= 0.5 && cr.height >= 0.5) rectList.push(cr);
                    }
                  }
                  startIdx += Math.max(1, q.length);
                }
              }

              if (rectList.length === 0) {
                const fallbackRect = sp.getBoundingClientRect();
                if (fallbackRect.width >= 0.5 && fallbackRect.height >= 0.5) {
                  rectList.push(fallbackRect);
                }
              }

              for (const r of rectList) {
                const nx0 = CoordinateMapper.clamp01((r.left - pageBox.left) / pageBox.width);
                const ny0 = CoordinateMapper.clamp01((r.top - pageBox.top) / pageBox.height);
                const nx1 = CoordinateMapper.clamp01((r.right - pageBox.left) / pageBox.width);
                const ny1 = CoordinateMapper.clamp01((r.bottom - pageBox.top) / pageBox.height);
                const hitRect = document.createElementNS(SVG_NS, 'rect');
                hitRect.setAttribute('x', (nx0 * 1000).toFixed(2));
                hitRect.setAttribute('y', (ny0 * 1000).toFixed(2));
                hitRect.setAttribute('width', Math.max(2, (nx1 - nx0) * 1000).toFixed(2));
                hitRect.setAttribute('height', Math.max(2, (ny1 - ny0) * 1000).toFixed(2));
                hitRect.setAttribute('rx', '2');
                hitRect.setAttribute('fill', 'rgba(249, 115, 22, 0.36)');
                hitRect.setAttribute('stroke', '#ea580c');
                hitRect.setAttribute('stroke-width', '1.2');
                sg.appendChild(hitRect);
                domHitCount += 1;
                if (!scrollTargetEl) scrollTargetEl = hitRect;
              }
            }
          }
        }

        // Fallback block outline only when no exact DOM substring hit was found
        if (domHitCount === 0 && searchHighlight.blockNormRect) {
          const [bx0, by0, bx1, by1] = CoordinateMapper.clampNormRect(searchHighlight.blockNormRect);
          const blockRect = document.createElementNS(SVG_NS, 'rect');
          blockRect.setAttribute('x', (bx0 * 1000).toFixed(2));
          blockRect.setAttribute('y', (by0 * 1000).toFixed(2));
          blockRect.setAttribute('width', Math.max(2, (bx1 - bx0) * 1000).toFixed(2));
          blockRect.setAttribute('height', Math.max(2, (by1 - by0) * 1000).toFixed(2));
          blockRect.setAttribute('rx', '4');
          blockRect.setAttribute('fill', 'rgba(249, 115, 22, 0.12)');
          blockRect.setAttribute('stroke', '#ea580c');
          blockRect.setAttribute('stroke-width', '2');
          blockRect.setAttribute('stroke-dasharray', '5 3');
          sg.appendChild(blockRect);
          scrollTargetEl = blockRect;
        }

        this.svgEl.appendChild(sg);
        this.searchGroupEl = sg;

        if (scrollTargetEl && 'scrollIntoView' in scrollTargetEl) {
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              scrollTargetEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            });
          });
        }
      }
    }
  }
}
