import React, { useEffect, useMemo, useRef, useState } from 'react';
import { computeEffectiveScale, getSpreadPages } from '../core/layout.js';
import { LayeredPdfDocument } from '../core/LayeredPdfDocument.js';
import { LayeredPdfPageView } from '../core/LayeredPdfPageView.js';
import { Popup3DLayer, type Popup3DCallbacks } from '../layers/Popup3DLayer.js';
import { SvgOverlayLayer, type SvgOverlayCallbacks } from '../layers/SvgOverlayLayer.js';
import type {
  HighlightDensityMode,
  HighlightItem,
  InkStrokeItem,
  InteractionTool,
  LayerVisibilityInput,
  OcgLayerInfo,
  PageKeywordItem,
  PageSpreadMode,
  ParagraphGlossItem,
  PdfOutlineNode,
  Popup3DRegion,
  ReaderTheme,
  ScaleMode,
  SearchHighlightTarget,
  StickyNoteItem,
  ViewerLabels,
} from '../types.js';
import { getHiddenOcgKey, normalizeVisibility } from '../visibility.js';
import { useViewerShortcuts } from './useKeyboardShortcuts.js';

export interface LayeredPdfViewerProps {
  /** PDF URL string or binary `Uint8Array`. */
  source: Uint8Array | string;
  /** Controlled 1-indexed page number. Omit to use internal state starting at `defaultPage`. */
  pageNumber?: number;
  /** Initial page number when uncontrolled. @default 1 */
  defaultPage?: number;
  /** Zoom scale factor. @default 1.2 */
  scale?: number;
  /**
   * Responsive scale mode (`number | 'fit-width' | 'fit-page' | 'auto'`).
   * Overrides `scale` when set to a fit keyword using `ResizeObserver`.
   */
  scaleMode?: ScaleMode;
  /** Optional explicit clockwise rotation in degrees (`0 | 90 | 180 | 270`). */
  rotation?: number;
  /** Reader appearance theme. @default 'light' */
  theme?: ReaderTheme;
  /** Preserve true colors on lifted 2.5D figure pop-ups in dark/midnight themes. @default true */
  preserveFigureColors?: boolean;
  /** Page spread layout (`'single'` or `'two-page'`). @default 'single' */
  spread?: PageSpreadMode;
  /** Enable built-in keyboard shortcuts (`j`/`k`, `PageUp`/`PageDown`, `+`/`-`/`0`, `r`/`R`, `Cmd/Ctrl+Z`, `Esc`). @default false */
  enableShortcuts?: boolean;
  /** Optional undo handler triggered by `Cmd/Ctrl+Z` when `enableShortcuts` is true. */
  onUndo?: () => void;
  /** Optional redo handler triggered by `Cmd/Ctrl+Shift+Z` when `enableShortcuts` is true. */
  onRedo?: () => void;
  /** Optional zoom shortcut handler when `enableShortcuts` is true. */
  onZoomChange?: (action: 'in' | 'out' | 'reset') => void;
  /** Optional rotation shortcut handler when `enableShortcuts` is true. */
  onRotationChange?: (direction: 'cw' | 'ccw') => void;
  /** Optional Escape handler when `enableShortcuts` is true. */
  onEscape?: () => void;
  /** Explicit URL to `pdf.worker.min.mjs` (recommended for Vite/Next.js bundlers). */
  workerSrc?: string;
  highlights?: HighlightItem[];
  notes?: StickyNoteItem[];
  inks?: InkStrokeItem[];
  pageKeywords?: PageKeywordItem[];
  paragraphGlosses?: ParagraphGlossItem[];
  activeGlossId?: string | null;
  activeKeywordId?: string | null;
  activeConceptId?: string | null;
  /** Highlight density mode. @default 'minimal' */
  highlightDensity?: HighlightDensityMode;
  showAllTopicSentences?: boolean;
  popup3dRegions?: Popup3DRegion[];
  searchHighlight?: SearchHighlightTarget | null;
  /**
   * Optional partial visibility config. Missing flags default to `true`,
   * and `hiddenOcgIds` accepts `string[]` or `Set<string>`.
   */
  visibility?: LayerVisibilityInput;
  /** Active interaction tool. @default 'select' */
  tool?: InteractionTool;
  callbacks?: SvgOverlayCallbacks & Popup3DCallbacks;
  labels?: ViewerLabels;
  /** Called when the user turns a page via edge-peel drag. */
  onPageTurnRequest?: (direction: 'next' | 'prev') => void;
  /** Called when the page changes in uncontrolled mode (or after turn request). */
  onPageChange?: (pageNumber: number) => void;
  onDocumentLoaded?: (info: {
    numPages: number;
    ocgLayers: OcgLayerInfo[];
    outline: PdfOutlineNode[];
  }) => void;
  className?: string;
}

/**
 * Single-page (or two-page spread) layered PDF viewer component.
 * Thin React adapter over `LayeredPdfPageView`. Works out of the box with just `source`.
 *
 * @example
 * ```tsx
 * import 'pdf-layered-viewer/styles.css';
 * import { LayeredPdfViewer } from 'pdf-layered-viewer/react';
 *
 * export function Demo() {
 *   return <LayeredPdfViewer source="/sample.pdf" />;
 * }
 * ```
 */
export const LayeredPdfViewer: React.FC<LayeredPdfViewerProps> = ({
  source,
  pageNumber,
  defaultPage = 1,
  scale = 1.2,
  scaleMode,
  rotation,
  theme,
  preserveFigureColors = true,
  spread = 'single',
  enableShortcuts = false,
  onUndo,
  onRedo,
  onZoomChange,
  onRotationChange,
  onEscape,
  workerSrc,
  highlights = [],
  notes = [],
  inks = [],
  pageKeywords = [],
  paragraphGlosses = [],
  activeGlossId = null,
  activeKeywordId = null,
  activeConceptId = null,
  highlightDensity = 'minimal',
  showAllTopicSentences = false,
  popup3dRegions = [],
  searchHighlight = null,
  visibility,
  tool = 'select',
  callbacks = {},
  labels,
  onPageTurnRequest,
  onPageChange,
  onDocumentLoaded,
  className,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const slot1Ref = useRef<HTMLDivElement | null>(null);
  const slot2Ref = useRef<HTMLDivElement | null>(null);
  const docRef = useRef<LayeredPdfDocument | null>(null);
  const numPagesRef = useRef<number>(0);
  const pageView1Ref = useRef<LayeredPdfPageView | null>(null);
  const pageView2Ref = useRef<LayeredPdfPageView | null>(null);
  const svgLayer1Ref = useRef<SvgOverlayLayer | null>(null);
  const svgLayer2Ref = useRef<SvgOverlayLayer | null>(null);
  const popupLayer1Ref = useRef<Popup3DLayer | null>(null);
  const popupLayer2Ref = useRef<Popup3DLayer | null>(null);
  const [internalPage, setInternalPage] = useState<number>(Math.max(1, defaultPage));
  const resolvedPage = pageNumber ?? internalPage;
  const prevPageRef = useRef<number>(resolvedPage);
  const [docReady, setDocReady] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [containerSize, setContainerSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [basePageDims, setBasePageDims] = useState<{ width: number; height: number }>({
    width: 612,
    height: 792,
  });

  const onTurnRef = useRef(onPageTurnRequest);
  onTurnRef.current = onPageTurnRequest;
  const onPageChangeRef = useRef(onPageChange);
  onPageChangeRef.current = onPageChange;
  const onDocLoadedRef = useRef(onDocumentLoaded);
  onDocLoadedRef.current = onDocumentLoaded;
  const isControlledPageRef = useRef(pageNumber !== undefined);
  isControlledPageRef.current = pageNumber !== undefined;

  const semanticHighlights = visibility?.semanticHighlights ?? true;
  const stickyNotes = visibility?.stickyNotes ?? true;
  const inkStrokes = visibility?.inkStrokes ?? true;
  const popup3d = visibility?.popup3d ?? true;
  const hiddenOcgKey = getHiddenOcgKey(visibility?.hiddenOcgIds);

  const normalizedVisibility = useMemo(
    () =>
      normalizeVisibility({
        semanticHighlights,
        stickyNotes,
        inkStrokes,
        popup3d,
        hiddenOcgIds: hiddenOcgKey ? hiddenOcgKey.split(',') : [],
      }),
    [semanticHighlights, stickyNotes, inkStrokes, popup3d, hiddenOcgKey],
  );

  const turnPage = (dir: 'next' | 'prev') => {
    if (onTurnRef.current) {
      onTurnRef.current(dir);
      return;
    }
    if (!isControlledPageRef.current) {
      const step = spread === 'two-page' ? 2 : 1;
      setInternalPage((prev) => {
        const maxPage = Math.max(1, numPagesRef.current);
        const next =
          dir === 'next' ? Math.min(maxPage, prev + step) : Math.max(1, prev - step);
        if (next !== prev) onPageChangeRef.current?.(next);
        return next;
      });
    }
  };

  useViewerShortcuts({
    enabled: enableShortcuts,
    onNextPage: () => turnPage('next'),
    onPrevPage: () => turnPage('prev'),
    onZoomIn: onZoomChange ? () => onZoomChange('in') : undefined,
    onZoomOut: onZoomChange ? () => onZoomChange('out') : undefined,
    onResetZoom: onZoomChange ? () => onZoomChange('reset') : undefined,
    onRotateCw: onRotationChange ? () => onRotationChange('cw') : undefined,
    onRotateCcw: onRotationChange ? () => onRotationChange('ccw') : undefined,
    onUndo,
    onRedo,
    onEscape,
  });

  // Track host container size for responsive fit-width / fit-page / auto scaleMode
  useEffect(() => {
    if (typeof scaleMode !== 'string' || typeof ResizeObserver === 'undefined') return;
    const el = hostRef.current;
    if (!el) return;
    const update = () => {
      setContainerSize({ width: el.clientWidth, height: el.clientHeight || window.innerHeight });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [scaleMode]);

  const effectiveScale = useMemo(() => {
    if (scaleMode === undefined) return scale;
    if (typeof scaleMode === 'number') return scaleMode;
    if (containerSize.width <= 0) return scale;
    const pageWidth = spread === 'two-page' ? basePageDims.width * 2 + 20 : basePageDims.width;
    return computeEffectiveScale({
      scaleMode,
      containerWidth: containerSize.width,
      containerHeight: containerSize.height,
      pageWidth,
      pageHeight: basePageDims.height,
    });
  }, [scale, scaleMode, containerSize.width, containerSize.height, basePageDims, spread]);

  // Destroy loaded PDFDocumentProxy when component unmounts
  useEffect(() => {
    return () => {
      void docRef.current?.destroy();
      docRef.current = null;
    };
  }, []);

  // Load PDF document when source changes
  useEffect(() => {
    let cancelled = false;
    setError(null);

    const load = async () => {
      try {
        const bytes = typeof source === 'string' ? undefined : new Uint8Array(source);
        const doc = await LayeredPdfDocument.load(
          bytes ? { data: bytes, workerSrc } : { url: source as string, workerSrc },
        );
        if (cancelled) {
          await doc.destroy();
          return;
        }
        await docRef.current?.destroy();
        docRef.current = doc;
        numPagesRef.current = doc.numPages;
        const outline = await doc.getOutline();
        if (cancelled) return;
        onDocLoadedRef.current?.({
          numPages: doc.numPages,
          ocgLayers: doc.getOcgLayers(),
          outline,
        });
        setDocReady((c) => c + 1);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [source, workerSrc]);

  // Mount primary page view + plugins once slot exists
  useEffect(() => {
    if (!slot1Ref.current) return;
    const svgLayer = new SvgOverlayLayer(
      {
        highlights,
        notes,
        inks,
        pageKeywords,
        paragraphGlosses,
        activeGlossId,
        activeKeywordId,
        activeConceptId,
        highlightDensity,
        showAllTopicSentences,
        visibility: normalizedVisibility,
        tool,
        searchHighlight,
        labels,
      },
      callbacks,
    );
    const popupLayer = new Popup3DLayer(
      popup3dRegions,
      normalizedVisibility.popup3d,
      callbacks,
      labels?.popup3dBadge,
    );
    const pageView = new LayeredPdfPageView(slot1Ref.current, [svgLayer, popupLayer], {
      onPageTurnRequest: (dir) => turnPage(dir),
      dragNextPageTitle: labels?.dragNextPageTitle,
      dragPrevPageTitle: labels?.dragPrevPageTitle,
    });

    svgLayer1Ref.current = svgLayer;
    popupLayer1Ref.current = popupLayer;
    pageView1Ref.current = pageView;

    return () => {
      pageView.destroy();
      pageView1Ref.current = null;
      svgLayer1Ref.current = null;
      popupLayer1Ref.current = null;
    };
  }, []);

  const spreadPages = useMemo(
    () => getSpreadPages(resolvedPage, Math.max(1, numPagesRef.current), spread),
    [resolvedPage, docReady, spread],
  );
  const hasSecondPage = spreadPages.length === 2;

  // Mount/unmount second page view dynamically for two-page spread mode
  useEffect(() => {
    if (!hasSecondPage || !slot2Ref.current) {
      pageView2Ref.current?.destroy();
      pageView2Ref.current = null;
      svgLayer2Ref.current = null;
      popupLayer2Ref.current = null;
      return;
    }

    const svgLayer = new SvgOverlayLayer(
      {
        highlights,
        notes,
        inks,
        pageKeywords,
        paragraphGlosses,
        activeGlossId,
        activeKeywordId,
        activeConceptId,
        highlightDensity,
        showAllTopicSentences,
        visibility: normalizedVisibility,
        tool,
        searchHighlight,
        labels,
      },
      callbacks,
    );
    const popupLayer = new Popup3DLayer(
      popup3dRegions,
      normalizedVisibility.popup3d,
      callbacks,
      labels?.popup3dBadge,
    );
    const pageView = new LayeredPdfPageView(slot2Ref.current, [svgLayer, popupLayer], {
      onPageTurnRequest: (dir) => turnPage(dir),
      dragNextPageTitle: labels?.dragNextPageTitle,
      dragPrevPageTitle: labels?.dragPrevPageTitle,
    });

    svgLayer2Ref.current = svgLayer;
    popupLayer2Ref.current = popupLayer;
    pageView2Ref.current = pageView;

    return () => {
      pageView.destroy();
      pageView2Ref.current = null;
      svgLayer2Ref.current = null;
      popupLayer2Ref.current = null;
    };
  }, [hasSecondPage]);

  // Measure base dimensions of active page for responsive fit-width / fit-page
  useEffect(() => {
    const doc = docRef.current;
    if (!doc || docReady === 0 || typeof scaleMode !== 'string') return;
    let cancelled = false;
    void doc.getPage(spreadPages[0]).then((page) => {
      if (cancelled) return;
      const vp = page.getViewport({
        scale: 1,
        ...(rotation !== undefined ? { rotation } : {}),
      });
      setBasePageDims({ width: vp.width, height: vp.height });
    });
    return () => {
      cancelled = true;
    };
  }, [docReady, spreadPages[0], rotation, scaleMode]);

  // Re-render base canvas & TextLayer when page, scale, rotation, doc, or OCG visibility changes
  useEffect(() => {
    const doc = docRef.current;
    const pv1 = pageView1Ref.current;
    if (!doc || !pv1 || docReady === 0) return;

    const primaryPage = spreadPages[0];
    const prevPage = prevPageRef.current;
    prevPageRef.current = primaryPage;
    if (prevPage !== primaryPage) {
      const snap = pv1.captureSnapshot();
      if (snap) {
        pv1.playPageTurnAnimation(snap, primaryPage > prevPage ? 'next' : 'prev');
      }
    }

    const timer = window.setTimeout(() => {
      void pv1.render(doc, {
        pageNumber: primaryPage,
        scale: effectiveScale,
        rotation,
        hiddenOcgIds: normalizedVisibility.hiddenOcgIds,
      });
      if (spreadPages[1] && pageView2Ref.current) {
        void pageView2Ref.current.render(doc, {
          pageNumber: spreadPages[1],
          scale: effectiveScale,
          rotation,
          hiddenOcgIds: normalizedVisibility.hiddenOcgIds,
        });
      }
    }, 45);

    return () => window.clearTimeout(timer);
  }, [
    docReady,
    spreadPages[0],
    spreadPages[1],
    effectiveScale,
    rotation,
    hiddenOcgKey,
    normalizedVisibility,
  ]);

  // Keep imperative plugin callbacks fresh (avoid stale closures after initial mount)
  useEffect(() => {
    svgLayer1Ref.current?.setCallbacks(callbacks);
    svgLayer2Ref.current?.setCallbacks(callbacks);
  }, [callbacks, hasSecondPage]);

  // Fast overlay updates without re-rendering PDF Canvas
  useEffect(() => {
    const data = {
      highlights,
      notes,
      inks,
      pageKeywords,
      paragraphGlosses,
      activeGlossId,
      activeKeywordId,
      activeConceptId,
      highlightDensity,
      showAllTopicSentences,
      visibility: normalizedVisibility,
      tool,
      searchHighlight,
      labels,
    };
    svgLayer1Ref.current?.setData(data);
    svgLayer2Ref.current?.setData(data);
    popupLayer1Ref.current?.setBadgeFormatter(labels?.popup3dBadge);
    popupLayer1Ref.current?.setState(popup3dRegions, normalizedVisibility.popup3d);
    popupLayer2Ref.current?.setBadgeFormatter(labels?.popup3dBadge);
    popupLayer2Ref.current?.setState(popup3dRegions, normalizedVisibility.popup3d);
  }, [
    highlights,
    notes,
    inks,
    pageKeywords,
    paragraphGlosses,
    activeGlossId,
    activeKeywordId,
    activeConceptId,
    highlightDensity,
    showAllTopicSentences,
    popup3dRegions,
    normalizedVisibility,
    tool,
    searchHighlight,
    labels,
    hasSecondPage,
  ]);

  if (error) {
    return (
      <div className={className} style={{ padding: 24, color: '#dc2626' }}>
        {labels?.loadErrorPrefix ?? 'Failed to load PDF:'} {error}
      </div>
    );
  }

  return (
    <div
      ref={hostRef}
      className={className}
      data-pdf-theme={theme}
      data-pdf-preserve-images={preserveFigureColors ? 'true' : 'false'}
      style={{ width: '100%', padding: '16px 0' }}
    >
      <div className={hasSecondPage ? 'cr-pdf-spread' : undefined}>
        <div ref={slot1Ref} />
        {hasSecondPage && <div ref={slot2Ref} />}
      </div>
    </div>
  );
};
