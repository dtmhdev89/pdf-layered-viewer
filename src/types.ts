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

export interface HighlightItem {
  id: string;
  page: number; // 1-indexed
  rects: NormRect[];
  conceptId: string;
  label: string;
  nodeKind?: NodeKind;
  role?: OccurrenceRole;
  status?: 'proposed' | 'verified';
  familiarity?: 'unknown' | 'focus' | 'known';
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

export interface LayerVisibilityState {
  semanticHighlights: boolean;
  stickyNotes: boolean;
  inkStrokes: boolean;
  popup3d: boolean;
  hiddenOcgIds: Set<string>;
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
