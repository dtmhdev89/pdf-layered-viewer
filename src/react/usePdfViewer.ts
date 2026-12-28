import { useCallback, useMemo, useState } from 'react';
import type {
  InteractionTool,
  LayerVisibilityState,
  OcgLayerInfo,
  PdfOutlineNode,
  ReaderTheme,
  ScaleMode,
} from '../types.js';
import { normalizeVisibility } from '../visibility.js';

export interface UsePdfViewerOptions {
  /** Initial 1-indexed page number. @default 1 */
  initialPage?: number;
  /** Initial zoom scale factor. @default 1.2 */
  initialScale?: number;
  /** Initial responsive scale mode. @default initialScale */
  initialScaleMode?: ScaleMode;
  /** Initial explicit rotation in degrees (`0 | 90 | 180 | 270`). */
  initialRotation?: number;
  /** Initial reader appearance theme. @default 'light' */
  initialTheme?: ReaderTheme;
  /** Minimum zoom scale factor. @default 0.5 */
  minScale?: number;
  /** Maximum zoom scale factor. @default 4.0 */
  maxScale?: number;
  /** Zoom step increment. @default 0.15 */
  scaleStep?: number;
  /** Initial interaction tool. @default 'select' */
  initialTool?: InteractionTool;
}

export interface UsePdfViewerResult {
  pageNumber: number;
  numPages: number;
  scale: number;
  scaleMode: ScaleMode;
  rotation: number | undefined;
  theme: ReaderTheme;
  tool: InteractionTool;
  visibility: LayerVisibilityState;
  ocgLayers: OcgLayerInfo[];
  outline: PdfOutlineNode[];
  goToPage: (page: number) => void;
  nextPage: () => void;
  prevPage: () => void;
  handlePageTurnRequest: (direction: 'next' | 'prev') => void;
  setScale: (scale: number) => void;
  setScaleMode: (mode: ScaleMode) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  resetZoom: () => void;
  rotateCw: () => void;
  rotateCcw: () => void;
  resetRotation: () => void;
  setTheme: (theme: ReaderTheme) => void;
  setTool: (tool: InteractionTool) => void;
  toggleLayer: (layer: 'semanticHighlights' | 'stickyNotes' | 'inkStrokes' | 'popup3d') => void;
  toggleOcgLayer: (ocgId: string) => void;
  onDocumentLoaded: (info: {
    numPages: number;
    ocgLayers: OcgLayerInfo[];
    outline: PdfOutlineNode[];
  }) => void;
}

/**
 * Headless React hook managing common PDF viewer state (page, zoom, tool,
 * visibility/OCG layers, outline) so apps can wire `<PdfViewer />` and
 * `<PdfToolbar />` in just a few lines.
 *
 * @example
 * ```tsx
 * import { PdfViewer, PdfToolbar, usePdfViewer } from 'pdf-layered-viewer/react';
 *
 * export function Reader({ source }: { source: string }) {
 *   const viewer = usePdfViewer();
 *   return (
 *     <>
 *       <PdfToolbar viewer={viewer} />
 *       <PdfViewer
 *         source={source}
 *         pageNumber={viewer.pageNumber}
 *         scale={viewer.scale}
 *         tool={viewer.tool}
 *         visibility={viewer.visibility}
 *         onPageTurnRequest={viewer.handlePageTurnRequest}
 *         onDocumentLoaded={viewer.onDocumentLoaded}
 *       />
 *     </>
 *   );
 * }
 * ```
 */
export function usePdfViewer(options: UsePdfViewerOptions = {}): UsePdfViewerResult {
  const initialPage = Math.max(1, options.initialPage ?? 1);
  const initialScale = options.initialScale ?? 1.2;
  const minScale = options.minScale ?? 0.5;
  const maxScale = options.maxScale ?? 4.0;
  const scaleStep = options.scaleStep ?? 0.15;

  const [pageNumber, setPageNumber] = useState(initialPage);
  const [numPages, setNumPages] = useState(0);
  const [scale, setScaleRaw] = useState(initialScale);
  const [scaleMode, setScaleMode] = useState<ScaleMode>(options.initialScaleMode ?? initialScale);
  const [rotation, setRotation] = useState<number | undefined>(options.initialRotation);
  const [theme, setTheme] = useState<ReaderTheme>(options.initialTheme ?? 'light');
  const [tool, setTool] = useState<InteractionTool>(options.initialTool ?? 'select');
  const [visibility, setVisibility] = useState<LayerVisibilityState>(() => normalizeVisibility());
  const [ocgLayers, setOcgLayers] = useState<OcgLayerInfo[]>([]);
  const [outline, setOutline] = useState<PdfOutlineNode[]>([]);

  const clampPage = useCallback(
    (page: number) => {
      const upper = numPages > 0 ? numPages : Math.max(1, page);
      return Math.min(Math.max(1, Math.round(page)), upper);
    },
    [numPages],
  );

  const clampScale = useCallback(
    (next: number) => Math.min(maxScale, Math.max(minScale, +next.toFixed(2))),
    [minScale, maxScale],
  );

  const goToPage = useCallback((page: number) => setPageNumber(clampPage(page)), [clampPage]);
  const nextPage = useCallback(() => setPageNumber((p) => clampPage(p + 1)), [clampPage]);
  const prevPage = useCallback(() => setPageNumber((p) => clampPage(p - 1)), [clampPage]);
  const handlePageTurnRequest = useCallback(
    (direction: 'next' | 'prev') => {
      if (direction === 'next') nextPage();
      else prevPage();
    },
    [nextPage, prevPage],
  );

  const setScale = useCallback(
    (next: number) => {
      const clamped = clampScale(next);
      setScaleRaw(clamped);
      setScaleMode(clamped);
    },
    [clampScale],
  );
  const zoomIn = useCallback(
    () =>
      setScaleRaw((s) => {
        const next = clampScale(s + scaleStep);
        setScaleMode(next);
        return next;
      }),
    [clampScale, scaleStep],
  );
  const zoomOut = useCallback(
    () =>
      setScaleRaw((s) => {
        const next = clampScale(s - scaleStep);
        setScaleMode(next);
        return next;
      }),
    [clampScale, scaleStep],
  );
  const resetZoom = useCallback(() => {
    const next = clampScale(initialScale);
    setScaleRaw(next);
    setScaleMode(options.initialScaleMode ?? next);
  }, [clampScale, initialScale, options.initialScaleMode]);

  const rotateCw = useCallback(
    () => setRotation((prev) => ((((prev ?? 0) + 90) % 360) + 360) % 360),
    [],
  );
  const rotateCcw = useCallback(
    () => setRotation((prev) => ((((prev ?? 0) - 90) % 360) + 360) % 360),
    [],
  );
  const resetRotation = useCallback(() => setRotation(undefined), []);

  const toggleLayer = useCallback(
    (layer: 'semanticHighlights' | 'stickyNotes' | 'inkStrokes' | 'popup3d') => {
      setVisibility((prev) => ({
        ...prev,
        [layer]: !prev[layer],
      }));
    },
    [],
  );

  const toggleOcgLayer = useCallback((ocgId: string) => {
    setVisibility((prev) => {
      const nextHidden = new Set(prev.hiddenOcgIds);
      if (nextHidden.has(ocgId)) nextHidden.delete(ocgId);
      else nextHidden.add(ocgId);
      return { ...prev, hiddenOcgIds: nextHidden };
    });
  }, []);

  const onDocumentLoaded = useCallback(
    (info: { numPages: number; ocgLayers: OcgLayerInfo[]; outline: PdfOutlineNode[] }) => {
      setNumPages(info.numPages);
      setOcgLayers(info.ocgLayers);
      setOutline(info.outline);
      setPageNumber((p) => Math.min(Math.max(1, p), Math.max(1, info.numPages)));
    },
    [],
  );

  return useMemo(
    () => ({
      pageNumber,
      numPages,
      scale,
      scaleMode,
      rotation,
      theme,
      tool,
      visibility,
      ocgLayers,
      outline,
      goToPage,
      nextPage,
      prevPage,
      handlePageTurnRequest,
      setScale,
      setScaleMode,
      zoomIn,
      zoomOut,
      resetZoom,
      rotateCw,
      rotateCcw,
      resetRotation,
      setTheme,
      setTool,
      toggleLayer,
      toggleOcgLayer,
      onDocumentLoaded,
    }),
    [
      pageNumber,
      numPages,
      scale,
      scaleMode,
      rotation,
      theme,
      tool,
      visibility,
      ocgLayers,
      outline,
      goToPage,
      nextPage,
      prevPage,
      handlePageTurnRequest,
      setScale,
      zoomIn,
      zoomOut,
      resetZoom,
      rotateCw,
      rotateCcw,
      resetRotation,
      toggleLayer,
      toggleOcgLayer,
      onDocumentLoaded,
    ],
  );
}
