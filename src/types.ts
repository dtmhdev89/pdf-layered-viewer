/**
 * Normalized bounding box `[x0, y0, x1, y1]` in `[0..1]` space,
 * origin at Top-Left of the rotated CropBox.
 */
export type NormRect = [number, number, number, number];

/**
 * Normalized point `[x, y]` in `[0..1]` space, origin at Top-Left.
 */
export type NormPoint = [number, number];

export type NodeKind = 'concept' | 'mechanism' | 'claim' | 'case_study' | 'agent';

export type OccurrenceRole = 'defining' | 'example' | 'elaborating' | 'passing';

export type HighlightDensityMode = 'minimal' | 'clean' | 'full';

/** Responsive zoom scaling mode. Pass a numeric scale factor for fixed zoom. */
export type ScaleMode = number | 'fit-width' | 'fit-page' | 'auto';

/** Built-in reader appearance theme. */
export type ReaderTheme = 'light' | 'sepia' | 'dark' | 'midnight';

/** Page layout spread mode. */
export type PageSpreadMode = 'single' | 'two-page';

/**
 * Highlight overlay item anchored in normalized `[0..1]` Top-Left CropBox space.
 * Only `id`, `page`, and `rects` are required; semantic AI fields are optional.
 *
 * @example
 * ```ts
 * const hl: HighlightItem = {
 *   id: 'hl-1',
 *   page: 1,
 *   rects: [[0.1, 0.2, 0.5, 0.24]],
 *   color: '#facc15',
 * };
 * ```
 */
export interface HighlightItem {
  id: string;
  /** 1-indexed PDF page number. */
  page: number;
  /** Normalized `[x0, y0, x1, y1]` rectangles relative to the CropBox. */
  rects: NormRect[];
  /** Optional semantic concept grouping identifier (used by AI/study apps). */
  conceptId?: string;
  /** Optional human-readable label or tooltip text. */
  label?: string;
  /** Optional semantic node kind for default accent coloring. */
  nodeKind?: NodeKind;
  role?: OccurrenceRole;
  status?: 'proposed' | 'verified';
  familiarity?: 'unknown' | 'focus' | 'known';
  /** Custom hex highlight color. */
  color?: string;
}

export interface StickyNoteItem {
  id: string;
  page: number; // 1-indexed
  position: NormPoint;
  text: string;
  color?: string;
  conceptId?: string;
  createdAt: string;
}

export interface PageKeywordItem {
  id: string;
  page: number; // 1-indexed
  term: string;
  rects: NormRect[];
  score?: number;
  saved?: boolean;
}

export type RhetoricalFacet = 'definition' | 'warning' | 'mechanism' | 'example' | 'point';

export interface ParagraphGlossItem {
  id: string;
  page: number; // 1-indexed
  blockId: string;
  facet: RhetoricalFacet;
  rheme: string;
  secondaryTerms?: string[];
  anchorY: number; // [0..1] normalized top coordinate
  blockRect: NormRect;
  rhemeRects?: NormRect[];
  topicSentence?: string | null;
  topicSentenceRects?: NormRect[];
  userExplanation?: string | null;
  saved?: boolean;
}

export interface InkStrokeItem {
  id: string;
  page: number; // 1-indexed
  points: NormPoint[];
  color?: string;
  strokeWidth?: number; // relative to 1000-unit SVG viewBox
  /** Optional per-point stylus/pointer pressure values (`[0..1]`). */
  pressures?: number[];
}

export interface Popup3DRegion {
  id: string;
  page: number; // 1-indexed
  normRect: NormRect;
  title: string;
  subtitle?: string;
  elevationPx?: number;
  linkedConceptIds?: string[];
  imageUrl?: string;
}

/**
 * Redaction box anchored in normalized `[0..1]` Top-Left CropBox space.
 * Rendered as a preview overlay by `RedactionLayer` (`pdf-layered-viewer/plugins`)
 * and optionally burned in as solid opaque rectangles by `AnnotationExporter`.
 */
export interface RedactionItem {
  id: string;
  /** 1-indexed PDF page number. */
  page: number;
  /** Normalized `[x0, y0, x1, y1]` regions to obscure. */
  rects: NormRect[];
  /** Optional reason or exemption label (e.g. `'PII'`, `'SSN'`, `'Confidential'`). */
  reason?: string;
  /** Solid fill color used when confirmed or burned into exported PDF. @default '#0f172a' */
  color?: string;
  /** When `true`, renders solid opaque immediately in preview. @default false */
  confirmed?: boolean;
}

/**
 * Stamp or signature annotation anchored in normalized `[0..1]` Top-Left CropBox space.
 * Rendered by `StampLayer` (`pdf-layered-viewer/plugins`).
 */
export interface StampItem {
  id: string;
  /** 1-indexed PDF page number. */
  page: number;
  /** Normalized `[x0, y0, x1, y1]` bounding box. */
  normRect: NormRect;
  /** Visual kind: text badge stamp or signature image/label. @default 'stamp' */
  kind?: 'stamp' | 'signature';
  /** Display label (e.g. `'APPROVED'`, `'DRAFT'`, or signer name). */
  label?: string;
  /** Optional signature/stamp image URL (data URL or HTTPS image). */
  imageUrl?: string;
  /** Accent color for text stamps. @default '#dc2626' */
  color?: string;
  /** Optional rotation angle in degrees. @default 0 */
  rotationDeg?: number;
  /** Optional signer metadata shown in tooltip/accessible label. */
  signer?: string;
  /** Optional ISO timestamp string. */
  signedAt?: string;
}

export interface OcgLayerInfo {
  id: string;
  name: string;
  visible: boolean;
}

export interface PdfOutlineNode {
  title: string;
  level: number;
  page: number;
}

/**
 * Normalized visibility state stored internally by layers.
 * Prefer `LayerVisibilityInput` when passing props so callers can omit defaults
 * or pass plain arrays instead of `new Set()`.
 */
export interface LayerVisibilityState {
  semanticHighlights: boolean;
  stickyNotes: boolean;
  inkStrokes: boolean;
  popup3d: boolean;
  hiddenOcgIds: Set<string>;
}

/**
 * Ergonomic partial visibility configuration accepted by React components and
 * `createLayeredPdfViewer()`. Missing flags default to `true`; `hiddenOcgIds`
 * accepts any `Iterable<string>` (such as `string[]` or `Set<string>`).
 *
 * @example
 * ```ts
 * const visibility: LayerVisibilityInput = {
 *   popup3d: false,
 *   hiddenOcgIds: ['draft-watermark'],
 * };
 * ```
 */
export type LayerVisibilityInput = Partial<Omit<LayerVisibilityState, 'hiddenOcgIds'>> & {
  hiddenOcgIds?: Iterable<string>;
};

/**
 * Unified overlay payload for a single PDF page.
 * Prefer `popup3dRegions`; `figures` is retained as a deprecated alias for backward compatibility.
 */
export interface PageOverlayData {
  highlights?: HighlightItem[];
  notes?: StickyNoteItem[];
  inks?: InkStrokeItem[];
  pageKeywords?: PageKeywordItem[];
  paragraphGlosses?: ParagraphGlossItem[];
  popup3dRegions?: Popup3DRegion[];
  /** @deprecated Use `popup3dRegions` instead. */
  figures?: Popup3DRegion[];
}

export type InteractionTool = 'select' | 'highlight' | 'note' | 'ink' | 'marquee3d' | 'markKeyword';

export interface SearchHighlightTarget {
  page: number;
  query: string;
  blockNormRect?: NormRect;
}

export interface PageLayerContext {
  pageNumber: number;
  pageElement: HTMLElement;
  sourceCanvas?: HTMLCanvasElement;
  viewportWidth: number;
  viewportHeight: number;
  scale: number;
}

/**
 * Visual style and label metadata for a rhetorical facet margin marker.
 */
export interface FacetStyleConfig {
  icon: string;
  label: string;
  description: string;
  accent: string;
  bg: string;
}

/**
 * Optional localization/label overrides for UI tooltips, placeholders, and error text.
 * All fields default to English when omitted.
 */
export interface ViewerLabels {
  /** Prefix shown when loading a PDF fails. Defaults to `'Failed to load PDF:'`. */
  loadErrorPrefix?: string;
  /** Placeholder text for unmounted pages in continuous scroll mode. Defaults to `(p) => 'Page ' + p`. */
  pagePlaceholder?: (pageNumber: number) => string;
  /** Tooltip for the right-edge drag zone. Defaults to `'Drag left for next page'`. */
  dragNextPageTitle?: string;
  /** Tooltip for the left-edge drag zone. Defaults to `'Drag right for previous page'`. */
  dragPrevPageTitle?: string;
  /** Prefix for keyword tooltips. Defaults to `'Keyword'`. */
  keywordTooltipPrefix?: string;
  /** Suffix appended to saved keyword tooltips. Defaults to `'(saved)'`. */
  keywordSavedSuffix?: string;
  /** Prefix for paragraph gloss tooltips. Defaults to `'Paragraph gist'`. */
  paragraphGistPrefix?: string;
  /** Prefix for topic sentence tooltips. Defaults to `'Topic sentence'`. */
  topicSentencePrefix?: string;
  /** Optional style/label overrides per rhetorical facet. */
  facetStyles?: Partial<Record<RhetoricalFacet, Partial<FacetStyleConfig>>>;
  /** Formatter for 3D popup region badges. Defaults to `(title) => '🧊 3D: ' + title`. */
  popup3dBadge?: (title: string) => string;
}

/**
 * Strategy interface for extensible overlay layers mounted on each PDF page.
 */
export interface LayerPlugin {
  readonly id: string;
  mount(context: PageLayerContext): void;
  update(context: PageLayerContext): void;
  unmount(): void;
}
