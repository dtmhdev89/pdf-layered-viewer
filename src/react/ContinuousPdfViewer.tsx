import React, { useEffect, useRef, useState } from 'react';
import { LayeredPdfDocument } from '../core/LayeredPdfDocument.js';
import { LayeredPdfPageView } from '../core/LayeredPdfPageView.js';
import { Popup3DLayer, type Popup3DCallbacks } from '../layers/Popup3DLayer.js';
import { SvgOverlayLayer, type SvgOverlayCallbacks } from '../layers/SvgOverlayLayer.js';
import type {
  HighlightDensityMode,
  HighlightItem,
  InkStrokeItem,
  InteractionTool,
  LayerVisibilityState,
  OcgLayerInfo,
  PageKeywordItem,
  ParagraphGlossItem,
  PdfOutlineNode,
  Popup3DRegion,
  SearchHighlightTarget,
  StickyNoteItem,
  ViewerLabels,
} from '../types.js';

export interface PageDimensions {
  page: number;
  width: number;
  height: number;
}

export interface PageOverlayPayload {
  highlights: HighlightItem[];
  notes: StickyNoteItem[];
  inks: InkStrokeItem[];
  figures: Popup3DRegion[];
  pageKeywords?: PageKeywordItem[];
  paragraphGlosses?: ParagraphGlossItem[];
}

export interface ContinuousPdfViewerProps {
  source: Uint8Array | string;
  scale: number;
  workerSrc?: string;
  pageDimensions?: PageDimensions[];
  overlaysByPage: Record<number, PageOverlayPayload>;
  onNeedPageOverlay?: (pageNumber: number) => void;
  scrollToPageRequest?: { page: number; nonce: number } | null;
  onVisiblePageChange?: (pageNumber: number) => void;
  searchHighlight?: SearchHighlightTarget | null;
  activeGlossId?: string | null;
  activeKeywordId?: string | null;
  activeConceptId?: string | null;
  highlightDensity?: HighlightDensityMode;
  showAllTopicSentences?: boolean;
  visibility: LayerVisibilityState;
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
  tool: InteractionTool;
  callbacks: SvgOverlayCallbacks & Popup3DCallbacks;
  labels?: ViewerLabels;
  registerSlot: (pageNumber: number, el: HTMLDivElement | null) => void;
}

const ContinuousPageSlot: React.FC<PageSlotProps> = ({
  doc,
  pageNumber,
  scale,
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
  const figures = overlay?.figures ?? [];
  const pageKeywords = overlay?.pageKeywords ?? [];
  const paragraphGlosses = overlay?.paragraphGlosses ?? [];
  const hiddenOcgKey = Array.from(visibility.hiddenOcgIds).sort().join(',');

  useEffect(() => {
    registerSlot(pageNumber, slotRef.current);
    return () => registerSlot(pageNumber, null);
  }, [pageNumber, registerSlot]);

  // Mount/unmount LayeredPdfPageView dynamically based on virtualization window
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
      figures,
      visibility.popup3d,
      callbacks,
      labels?.popup3dBadge,
    );
    const pv = new LayeredPdfPageView(host, [svgLayer, popupLayer]);

    svgLayerRef.current = svgLayer;
    popupLayerRef.current = popupLayer;
    pageViewRef.current = pv;

    const timer = window.setTimeout(() => {
      void pv.render(doc, {
        pageNumber,
        scale,
        hiddenOcgIds: visibility.hiddenOcgIds,
      });
    }, 30);

    return () => {
      window.clearTimeout(timer);
      pv.destroy();
      pageViewRef.current = null;
      svgLayerRef.current = null;
      popupLayerRef.current = null;
    };
  }, [isActive, doc, pageNumber, scale, hiddenOcgKey]);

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
    popupLayerRef.current?.setState(figures, visibility.popup3d);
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
    figures,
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
 * Renders only pages within the viewport (+900px buffer) while preserving exact [0..1] overlays.
 */
export const ContinuousPdfViewer: React.FC<ContinuousPdfViewerProps> = ({
  source,
  scale,
  workerSrc,
  pageDimensions = [],
  overlaysByPage,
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
  const [doc, setDoc] = useState<LayeredPdfDocument | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [activePages, setActivePages] = useState<Set<number>>(() => new Set([1, 2, 3]));
  const slotElementsRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const observerRef = useRef<IntersectionObserver | null>(null);
  const ratiosRef = useRef<Map<number, number>>(new Map());
  const onNeedOverlayRef = useRef(onNeedPageOverlay);
  onNeedOverlayRef.current = onNeedPageOverlay;
  const onVisibleChangeRef = useRef(onVisiblePageChange);
  onVisibleChangeRef.current = onVisiblePageChange;

  const dimMap = new Map(pageDimensions.map((d) => [d.page, d]));

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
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
      setDoc((prev) => {
        void prev?.destroy();
        return loaded;
      });
      setNumPages(loaded.numPages);
      onDocumentLoaded?.({
        numPages: loaded.numPages,
        ocgLayers: loaded.getOcgLayers(),
        outline,
      });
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
              // Keep a small window around currently visible pages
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

  if (!doc || numPages === 0) return null;

  return (
    <div className={className} style={{ width: '100%', padding: '16px 0' }}>
      {Array.from({ length: numPages }, (_, i) => i + 1).map((p) => {
        const d = dimMap.get(p);
        return (
          <ContinuousPageSlot
            key={p}
            doc={doc}
            pageNumber={p}
            scale={scale}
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
            visibility={visibility}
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
