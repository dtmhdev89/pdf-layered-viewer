import React, { useEffect, useMemo, useRef, useState } from 'react';
import { computeEffectiveScale } from '../core/layout.js';
import { LayeredPdfDocument } from '../core/LayeredPdfDocument.js';
import { LayeredPdfPageView } from '../core/LayeredPdfPageView.js';
import { Popup3DLayer, type Popup3DCallbacks } from '../layers/Popup3DLayer.js';
import { SvgOverlayLayer, type SvgOverlayCallbacks } from '../layers/SvgOverlayLayer.js';
import type {
  HighlightDensityMode,
  InteractionTool,
  LayerVisibilityInput,
  LayerVisibilityState,
  OcgLayerInfo,
  PageOverlayData,
  PdfOutlineNode,
  ReaderTheme,
  ScaleMode,
  SearchHighlightTarget,
  ViewerLabels,
} from '../types.js';
import { getHiddenOcgKey, normalizeVisibility } from '../visibility.js';
import { useViewerShortcuts } from './useKeyboardShortcuts.js';

export interface PageDimensions {
  page: number;
  width: number;
  height: number;
}

/**
 * Per-page overlay payload used by `ContinuousPdfViewer`.
 * Prefer `popup3dRegions`; `figures` is kept as a deprecated alias for backward compatibility.
 */
export type PageOverlayPayload = PageOverlayData;

export interface ContinuousPdfViewerProps {
  /** PDF URL string or binary `Uint8Array`. */
  source: Uint8Array | string;
  /** Zoom scale factor. @default 1.2 */
  scale?: number;
  /** Responsive scale mode (`number | 'fit-width' | 'fit-page' | 'auto'`). Overrides `scale` when set to a fit keyword. */
  scaleMode?: ScaleMode;
  /** Optional explicit clockwise rotation in degrees (`0 | 90 | 180 | 270`). */
  rotation?: number;
  /** Reader appearance theme. @default 'light' */
  theme?: ReaderTheme;
  /** Preserve true colors on lifted 2.5D figure pop-ups in dark/midnight themes. @default true */
  preserveFigureColors?: boolean;
  /** Enable built-in keyboard shortcuts (`+`/`-`/`0`, `r`/`R`, `Cmd/Ctrl+Z`, `Esc`). @default false */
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
  pageDimensions?: PageDimensions[];
  /** Optional map from 1-indexed page number to overlays for that page. */
  overlaysByPage?: Record<number, PageOverlayPayload>;
  onNeedPageOverlay?: (pageNumber: number) => void;
  scrollToPageRequest?: { page: number; nonce: number } | null;
  onVisiblePageChange?: (pageNumber: number) => void;
  searchHighlight?: SearchHighlightTarget | null;
  activeGlossId?: string | null;
  activeKeywordId?: string | null;
  activeConceptId?: string | null;
  /** Highlight density mode. @default 'minimal' */
  highlightDensity?: HighlightDensityMode;
  showAllTopicSentences?: boolean;
  /**
   * Optional partial visibility config. Missing flags default to `true`,
   * and `hiddenOcgIds` accepts `string[]` or `Set<string>`.
   */
  visibility?: LayerVisibilityInput;
  /** Active interaction tool. @default 'select' */
  tool?: InteractionTool;
  callbacks?: SvgOverlayCallbacks & Popup3DCallbacks;
  labels?: ViewerLabels;
  onDocumentLoaded?: (info: {
    numPages: number;
    ocgLayers: OcgLayerInfo[];
    outline: PdfOutlineNode[];
  }) => void;
  className?: string;
}

interface PageSlotProps {
  doc: LayeredPdfDocument;
  pageNumber: number;
  scale: number;
  rotation?: number;
  width: number;
  height: number;
  isActive: boolean;
  overlay?: PageOverlayPayload;
  searchHighlight?: SearchHighlightTarget | null;
  activeGlossId?: string | null;
  activeKeywordId?: string | null;
  activeConceptId?: string | null;
  highlightDensity?: HighlightDensityMode;
  showAllTopicSentences?: boolean;
  visibility: LayerVisibilityState;
  hiddenOcgKey: string;
  tool: InteractionTool;
  callbacks: SvgOverlayCallbacks & Popup3DCallbacks;
  labels?: ViewerLabels;
  registerSlot: (pageNumber: number, el: HTMLDivElement | null) => void;
}

const ContinuousPageSlot: React.FC<PageSlotProps> = ({
  doc,
  pageNumber,
  scale,
  rotation,
  width,
  height,
  isActive,
  overlay,
  searchHighlight,
  activeGlossId = null,
  activeKeywordId = null,
  activeConceptId = null,
  highlightDensity = 'minimal',
  showAllTopicSentences = false,
  visibility,
  hiddenOcgKey,
  tool,
  callbacks,
  labels,
  registerSlot,
}) => {
  const slotRef = useRef<HTMLDivElement | null>(null);
  const pageViewRef = useRef<LayeredPdfPageView | null>(null);
  const svgLayerRef = useRef<SvgOverlayLayer | null>(null);
  const popupLayerRef = useRef<Popup3DLayer | null>(null);

  const highlights = overlay?.highlights ?? [];
  const notes = overlay?.notes ?? [];
  const inks = overlay?.inks ?? [];
  const popup3dRegions = overlay?.popup3dRegions ?? overlay?.figures ?? [];
  const pageKeywords = overlay?.pageKeywords ?? [];
  const paragraphGlosses = overlay?.paragraphGlosses ?? [];

  useEffect(() => {
    registerSlot(pageNumber, slotRef.current);
    return () => registerSlot(pageNumber, null);
  }, [pageNumber, registerSlot]);

  // Mount/unmount LayeredPdfPageView dynamically based on virtualization window.
  // Kept independent from `scale`/`hiddenOcgKey` so zooming re-renders smoothly without flickering.
  useEffect(() => {
    const host = slotRef.current;
    if (!host || !isActive) {
      pageViewRef.current?.destroy();
      pageViewRef.current = null;
      svgLayerRef.current = null;
      popupLayerRef.current = null;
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
        visibility,
        tool,
        searchHighlight,
        labels,
      },
      callbacks,
    );
    const popupLayer = new Popup3DLayer(
      popup3dRegions,
      visibility.popup3d,
      callbacks,
      labels?.popup3dBadge,
    );
    const pv = new LayeredPdfPageView(host, [svgLayer, popupLayer]);

    svgLayerRef.current = svgLayer;
    popupLayerRef.current = popupLayer;
    pageViewRef.current = pv;

    return () => {
      pv.destroy();
      pageViewRef.current = null;
      svgLayerRef.current = null;
      popupLayerRef.current = null;
    };
  }, [isActive, doc, pageNumber]);

  // Re-render page canvas & TextLayer in place when zoom or OCG visibility changes
  useEffect(() => {
    const pv = pageViewRef.current;
    if (!isActive || !pv) return;

    const timer = window.setTimeout(() => {
      void pv.render(doc, {
        pageNumber,
        scale,
        rotation,
        hiddenOcgIds: visibility.hiddenOcgIds,
      });
    }, 30);

    return () => window.clearTimeout(timer);
  }, [isActive, doc, pageNumber, scale, rotation, hiddenOcgKey]);

  // Keep imperative plugin callbacks fresh across page/state updates
  useEffect(() => {
    svgLayerRef.current?.setCallbacks(callbacks);
  }, [callbacks, isActive]);

  // Fast overlay updates without re-rendering Canvas
  useEffect(() => {
    if (!isActive) return;
    svgLayerRef.current?.setData({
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
      visibility,
      tool,
      searchHighlight,
      labels,
    });
    popupLayerRef.current?.setBadgeFormatter(labels?.popup3dBadge);
    popupLayerRef.current?.setState(popup3dRegions, visibility.popup3d);
  }, [
    isActive,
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
    visibility,
    tool,
    searchHighlight,
    labels,
  ]);

  return (
    <div
      ref={slotRef}
      data-page-number={pageNumber}
      style={{
        width: `${Math.round(width * scale)}px`,
        minHeight: `${Math.round(height * scale)}px`,
        margin: '0 auto 16px auto',
        position: 'relative',
      }}
    >
      {!isActive && (
        <div
          style={{
            width: '100%',
            height: `${Math.round(height * scale)}px`,
            background: '#ffffff',
            boxShadow: '0 2px 10px rgba(15, 23, 42, 0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#94a3b8',
            fontSize: '12px',
          }}
        >
          {labels?.pagePlaceholder ? labels.pagePlaceholder(pageNumber) : `Page ${pageNumber}`}
        </div>
      )}
    </div>
  );
};

/**
 * Virtualized Continuous Vertical Scroll PDF Viewer.
 * Renders only pages within the viewport (+900px buffer) while preserving exact `[0..1]` overlays.
 * Works out of the box with just `source`.
 *
 * @example
 * ```tsx
 * import 'pdf-layered-viewer/styles.css';
 * import { ContinuousPdfViewer } from 'pdf-layered-viewer/react';
 *
 * export function Reader() {
 *   return <ContinuousPdfViewer source="/sample.pdf" />;
 * }
 * ```
 */
export const ContinuousPdfViewer: React.FC<ContinuousPdfViewerProps> = ({
  source,
  scale = 1.2,
  scaleMode,
  rotation,
  theme,
  preserveFigureColors = true,
  enableShortcuts = false,
  onUndo,
  onRedo,
  onZoomChange,
  onRotationChange,
  onEscape,
  workerSrc,
  pageDimensions = [],
  overlaysByPage = {},
  onNeedPageOverlay,
  scrollToPageRequest,
  onVisiblePageChange,
  searchHighlight = null,
  activeGlossId = null,
  activeKeywordId = null,
  activeConceptId = null,
  highlightDensity = 'minimal',
  showAllTopicSentences = false,
  visibility,
  tool = 'select',
  callbacks = {},
  labels,
  onDocumentLoaded,
  className,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [containerSize, setContainerSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [doc, setDoc] = useState<LayeredPdfDocument | null>(null);
  const docRef = useRef<LayeredPdfDocument | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [detectedDims, setDetectedDims] = useState<PageDimensions[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [activePages, setActivePages] = useState<Set<number>>(() => new Set([1, 2, 3]));
  const slotElementsRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const observerRef = useRef<IntersectionObserver | null>(null);
  const ratiosRef = useRef<Map<number, number>>(new Map());
  const onNeedOverlayRef = useRef(onNeedPageOverlay);
  onNeedOverlayRef.current = onNeedPageOverlay;
  const onVisibleChangeRef = useRef(onVisiblePageChange);
  onVisibleChangeRef.current = onVisiblePageChange;
  const onDocLoadedRef = useRef(onDocumentLoaded);
  onDocLoadedRef.current = onDocumentLoaded;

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

  const effectiveDimensions = pageDimensions.length > 0 ? pageDimensions : detectedDims;
  const dimMap = useMemo(
    () => new Map(effectiveDimensions.map((d) => [d.page, d])),
    [effectiveDimensions],
  );

  // Track host width/height for responsive fit-width / fit-page / auto scaleMode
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
  }, [scaleMode, numPages]);

  const effectiveScale = useMemo(() => {
    if (scaleMode === undefined) return scale;
    if (typeof scaleMode === 'number') return scaleMode;
    if (containerSize.width <= 0) return scale;
    const firstDim = effectiveDimensions[0] ?? { width: 612, height: 792 };
    return computeEffectiveScale({
      scaleMode,
      containerWidth: containerSize.width,
      containerHeight: containerSize.height,
      pageWidth: firstDim.width,
      pageHeight: firstDim.height,
    });
  }, [scale, scaleMode, containerSize.width, containerSize.height, effectiveDimensions]);

  useViewerShortcuts({
    enabled: enableShortcuts,
    onZoomIn: onZoomChange ? () => onZoomChange('in') : undefined,
    onZoomOut: onZoomChange ? () => onZoomChange('out') : undefined,
    onResetZoom: onZoomChange ? () => onZoomChange('reset') : undefined,
    onRotateCw: onRotationChange ? () => onRotationChange('cw') : undefined,
    onRotateCcw: onRotationChange ? () => onRotationChange('ccw') : undefined,
    onUndo,
    onRedo,
    onEscape,
  });

  // Destroy loaded PDFDocumentProxy when component unmounts
  useEffect(() => {
    return () => {
      void docRef.current?.destroy();
      docRef.current = null;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setError(null);

    const load = async () => {
      try {
        const bytes = typeof source === 'string' ? undefined : new Uint8Array(source);
        const loaded = await LayeredPdfDocument.load(
          bytes ? { data: bytes, workerSrc } : { url: source as string, workerSrc },
        );
        if (cancelled) {
          await loaded.destroy();
          return;
        }
        const outline = await loaded.getOutline();
        if (cancelled) {
          await loaded.destroy();
          return;
        }
        await docRef.current?.destroy();
        docRef.current = loaded;
        setDoc(loaded);
        setNumPages(loaded.numPages);
        setDetectedDims([]);
        if (pageDimensions.length === 0) {
          void loaded
            .getPageDimensions()
            .then((dims) => {
              if (!cancelled) setDetectedDims(dims);
            })
            .catch(() => {
              /* fallback to default 612x792 slot size */
            });
        }
        onDocLoadedRef.current?.({
          numPages: loaded.numPages,
          ocgLayers: loaded.getOcgLayers(),
          outline,
        });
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

  // Setup IntersectionObserver for O(1) virtualization + currentPage tracking
  useEffect(() => {
    const obs = new IntersectionObserver(
      (entries) => {
        let changed = false;
        setActivePages((prev) => {
          const next = new Set(prev);
          for (const entry of entries) {
            const p = Number((entry.target as HTMLElement).dataset.pageNumber);
            if (!p) continue;
            ratiosRef.current.set(p, entry.isIntersecting ? entry.intersectionRatio : 0);
            if (entry.isIntersecting) {
              for (let d = -1; d <= 1; d++) {
                const targetP = p + d;
                if (targetP >= 1 && targetP <= numPages) {
                  if (!next.has(targetP)) {
                    next.add(targetP);
                    changed = true;
                  }
                  onNeedOverlayRef.current?.(targetP);
                }
              }
            } else if (next.has(p)) {
              let nearVisible = false;
              for (const [vp, ratio] of ratiosRef.current.entries()) {
                if (ratio > 0 && Math.abs(vp - p) <= 2) {
                  nearVisible = true;
                  break;
                }
              }
              if (!nearVisible) {
                next.delete(p);
                changed = true;
              }
            }
          }
          return changed ? next : prev;
        });

        let bestPage = 0;
        let bestRatio = 0;
        for (const [p, r] of ratiosRef.current.entries()) {
          if (r > bestRatio) {
            bestRatio = r;
            bestPage = p;
          }
        }
        if (bestPage > 0) {
          onVisibleChangeRef.current?.(bestPage);
        }
      },
      { rootMargin: '900px 0px', threshold: [0, 0.15, 0.5, 0.85] },
    );

    observerRef.current = obs;
    for (const el of slotElementsRef.current.values()) {
      obs.observe(el);
    }

    return () => {
      obs.disconnect();
      observerRef.current = null;
    };
  }, [numPages]);

  const registerSlot = React.useCallback((pageNumber: number, el: HTMLDivElement | null) => {
    const prev = slotElementsRef.current.get(pageNumber);
    if (prev && observerRef.current) {
      observerRef.current.unobserve(prev);
    }
    if (el) {
      slotElementsRef.current.set(pageNumber, el);
      observerRef.current?.observe(el);
    } else {
      slotElementsRef.current.delete(pageNumber);
    }
  }, []);

  // Programmatic scroll when jumping from TOC / Bookmark / Search
  useEffect(() => {
    if (!scrollToPageRequest) return;
    const el = slotElementsRef.current.get(scrollToPageRequest.page);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [scrollToPageRequest]);

  if (error) {
    return (
      <div className={className} style={{ padding: 24, color: '#dc2626' }}>
        {labels?.loadErrorPrefix ?? 'Failed to load PDF:'} {error}
      </div>
    );
  }

  if (!doc || numPages === 0) return null;

  return (
    <div
      ref={hostRef}
      className={className}
      data-pdf-theme={theme}
      data-pdf-preserve-images={preserveFigureColors ? 'true' : 'false'}
      style={{ width: '100%', padding: '16px 0' }}
    >
      {Array.from({ length: numPages }, (_, i) => i + 1).map((p) => {
        const d = dimMap.get(p);
        return (
          <ContinuousPageSlot
            key={p}
            doc={doc}
            pageNumber={p}
            scale={effectiveScale}
            rotation={rotation}
            width={d?.width ?? 612}
            height={d?.height ?? 792}
            isActive={activePages.has(p)}
            overlay={overlaysByPage[p]}
            searchHighlight={searchHighlight}
            activeGlossId={activeGlossId}
            activeKeywordId={activeKeywordId}
            activeConceptId={activeConceptId}
            highlightDensity={highlightDensity}
            showAllTopicSentences={showAllTopicSentences}
            visibility={normalizedVisibility}
            hiddenOcgKey={hiddenOcgKey}
            tool={tool}
            callbacks={callbacks}
            labels={labels}
            registerSlot={registerSlot}
          />
        );
      })}
    </div>
  );
};
