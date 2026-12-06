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
} from '../types.js';

export interface LayeredPdfViewerProps {
  source: Uint8Array | string;
  pageNumber: number;
  scale: number;
  workerSrc?: string;
  highlights?: HighlightItem[];
  notes?: StickyNoteItem[];
  inks?: InkStrokeItem[];
  pageKeywords?: PageKeywordItem[];
  paragraphGlosses?: ParagraphGlossItem[];
  activeGlossId?: string | null;
  activeKeywordId?: string | null;
  activeConceptId?: string | null;
  highlightDensity?: HighlightDensityMode;
  showAllTopicSentences?: boolean;
  popup3dRegions?: Popup3DRegion[];
  searchHighlight?: SearchHighlightTarget | null;
  visibility: LayerVisibilityState;
  tool?: InteractionTool;
  callbacks?: SvgOverlayCallbacks & Popup3DCallbacks;
  onPageTurnRequest?: (direction: 'next' | 'prev') => void;
  onDocumentLoaded?: (info: {
    numPages: number;
    ocgLayers: OcgLayerInfo[];
    outline: PdfOutlineNode[];
  }) => void;
  className?: string;
}

/**
 * Thin React adapter over the imperative LayeredPdfPageView & pdfjs-dist engine.
 */
export const LayeredPdfViewer: React.FC<LayeredPdfViewerProps> = ({
  source,
  pageNumber,
  scale,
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
  onPageTurnRequest,
  onDocumentLoaded,
  className,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const docRef = useRef<LayeredPdfDocument | null>(null);
  const pageViewRef = useRef<LayeredPdfPageView | null>(null);
  const svgLayerRef = useRef<SvgOverlayLayer | null>(null);
  const popupLayerRef = useRef<Popup3DLayer | null>(null);
  const prevPageRef = useRef<number>(pageNumber);
  const onTurnRef = useRef(onPageTurnRequest);
  onTurnRef.current = onPageTurnRequest;
  const [docReady, setDocReady] = useState(0);
  const [error, setError] = useState<string | null>(null);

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
        const outline = await doc.getOutline();
        if (cancelled) return;
        onDocumentLoaded?.({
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
        visibility,
        tool,
        searchHighlight,
      },
      callbacks,
    );
    const popupLayer = new Popup3DLayer(popup3dRegions, visibility.popup3d, callbacks);
    const pageView = new LayeredPdfPageView(
      hostRef.current,
      [svgLayer, popupLayer],
      { onPageTurnRequest: (dir) => onTurnRef.current?.(dir) },
    );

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
  const hiddenOcgKey = Array.from(visibility.hiddenOcgIds).sort().join(',');
  useEffect(() => {
    const doc = docRef.current;
    const pageView = pageViewRef.current;
    if (!doc || !pageView || docReady === 0) return;

    const prevPage = prevPageRef.current;
    prevPageRef.current = pageNumber;
    if (prevPage !== pageNumber) {
      const snap = pageView.captureSnapshot();
      if (snap) {
        pageView.playPageTurnAnimation(snap, pageNumber > prevPage ? 'next' : 'prev');
      }
    }

    const timer = window.setTimeout(() => {
      void pageView.render(doc, {
        pageNumber,
        scale,
        hiddenOcgIds: visibility.hiddenOcgIds,
      });
    }, 45);

    return () => window.clearTimeout(timer);
  }, [docReady, pageNumber, scale, hiddenOcgKey]);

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
      visibility,
      tool,
      searchHighlight,
    });
    popupLayerRef.current?.setState(popup3dRegions, visibility.popup3d);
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
    visibility,
    tool,
    searchHighlight,
  ]);

  if (error) {
    return (
      <div className={className} style={{ padding: 24, color: '#dc2626' }}>
        Lỗi tải PDF: {error}
      </div>
    );
  }

  return <div ref={hostRef} className={className} style={{ width: '100%', padding: '16px 0' }} />;
};
