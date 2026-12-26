import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  ParagraphGlossItem,
  PdfOutlineNode,
  Popup3DRegion,
  SearchHighlightTarget,
  StickyNoteItem,
  ViewerLabels,
} from '../types.js';
import { getHiddenOcgKey, normalizeVisibility } from '../visibility.js';

export interface LayeredPdfViewerProps {
  /** PDF URL string or binary `Uint8Array`. */
  source: Uint8Array | string;
  /** Controlled 1-indexed page number. Omit to use internal state starting at `defaultPage`. */
  pageNumber?: number;
  /** Initial page number when uncontrolled. @default 1 */
  defaultPage?: number;
  /** Zoom scale factor. @default 1.2 */
  scale?: number;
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
 * Single-page layered PDF viewer component (thin React adapter over `LayeredPdfPageView`).
 * Works out of the box with just `source`.
 *
 * @example
 * ```tsx
 * import '@hieudev89/pdf-layered-viewer/styles.css';
 * import { LayeredPdfViewer } from '@hieudev89/pdf-layered-viewer/react';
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
  const docRef = useRef<LayeredPdfDocument | null>(null);
  const numPagesRef = useRef<number>(0);
  const pageViewRef = useRef<LayeredPdfPageView | null>(null);
  const svgLayerRef = useRef<SvgOverlayLayer | null>(null);
  const popupLayerRef = useRef<Popup3DLayer | null>(null);
  const [internalPage, setInternalPage] = useState<number>(Math.max(1, defaultPage));
  const resolvedPage = pageNumber ?? internalPage;
  const prevPageRef = useRef<number>(resolvedPage);
  const [docReady, setDocReady] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const onTurnRef = useRef(onPageTurnRequest);
  onTurnRef.current = onPageTurnRequest;
  const onPageChangeRef = useRef(onPageChange);
  onPageChangeRef.current = onPageChange;
  const onDocLoadedRef = useRef(onDocumentLoaded);
  onDocLoadedRef.current = onDocumentLoaded;
  const isControlledPageRef = useRef(pageNumber !== undefined);
  isControlledPageRef.current = pageNumber !== undefined;

  // Stabilize normalized visibility across inline object/array renders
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

  // Mount page view + layer plugins once host container exists
  useEffect(() => {
    if (!hostRef.current) return;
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
    const pageView = new LayeredPdfPageView(hostRef.current, [svgLayer, popupLayer], {
      onPageTurnRequest: (dir) => {
        if (onTurnRef.current) {
          onTurnRef.current(dir);
          return;
        }
        if (!isControlledPageRef.current) {
          setInternalPage((prev) => {
            const maxPage = Math.max(1, numPagesRef.current);
            const next = dir === 'next' ? Math.min(maxPage, prev + 1) : Math.max(1, prev - 1);
            if (next !== prev) onPageChangeRef.current?.(next);
            return next;
          });
        }
      },
      dragNextPageTitle: labels?.dragNextPageTitle,
      dragPrevPageTitle: labels?.dragPrevPageTitle,
    });

    svgLayerRef.current = svgLayer;
    popupLayerRef.current = popupLayer;
    pageViewRef.current = pageView;

    return () => {
      pageView.destroy();
      pageViewRef.current = null;
      svgLayerRef.current = null;
      popupLayerRef.current = null;
    };
  }, []);

  // Re-render base canvas & TextLayer when page, scale, doc, or OCG visibility changes
  useEffect(() => {
    const doc = docRef.current;
    const pageView = pageViewRef.current;
    if (!doc || !pageView || docReady === 0) return;

    const clampedPage = Math.min(Math.max(1, resolvedPage), Math.max(1, doc.numPages));
    const prevPage = prevPageRef.current;
    prevPageRef.current = clampedPage;
    if (prevPage !== clampedPage) {
      const snap = pageView.captureSnapshot();
      if (snap) {
        pageView.playPageTurnAnimation(snap, clampedPage > prevPage ? 'next' : 'prev');
      }
    }

    const timer = window.setTimeout(() => {
      void pageView.render(doc, {
        pageNumber: clampedPage,
        scale,
        hiddenOcgIds: normalizedVisibility.hiddenOcgIds,
      });
    }, 45);

    return () => window.clearTimeout(timer);
  }, [docReady, resolvedPage, scale, hiddenOcgKey, normalizedVisibility]);

  // Keep imperative plugin callbacks fresh (avoid stale closures after initial mount)
  useEffect(() => {
    svgLayerRef.current?.setCallbacks(callbacks);
  }, [callbacks]);

  // Fast overlay updates without re-rendering PDF Canvas
  useEffect(() => {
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
      visibility: normalizedVisibility,
      tool,
      searchHighlight,
      labels,
    });
    popupLayerRef.current?.setBadgeFormatter(labels?.popup3dBadge);
    popupLayerRef.current?.setState(popup3dRegions, normalizedVisibility.popup3d);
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
  ]);

  if (error) {
    return (
      <div className={className} style={{ padding: 24, color: '#dc2626' }}>
        {labels?.loadErrorPrefix ?? 'Failed to load PDF:'} {error}
      </div>
    );
  }

  return <div ref={hostRef} className={className} style={{ width: '100%', padding: '16px 0' }} />;
};
