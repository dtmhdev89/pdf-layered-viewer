import { Popup3DLayer, type Popup3DCallbacks } from '../layers/Popup3DLayer.js';
import { SvgOverlayLayer, type SvgOverlayCallbacks } from '../layers/SvgOverlayLayer.js';
import type {
  HighlightDensityMode,
  InteractionTool,
  LayerPlugin,
  LayerVisibilityInput,
  OcgLayerInfo,
  PageOverlayData,
  PdfOutlineNode,
  SearchHighlightTarget,
  ViewerLabels,
} from '../types.js';
import { normalizeVisibility } from '../visibility.js';
import { LayeredPdfDocument } from './LayeredPdfDocument.js';
import { LayeredPdfPageView } from './LayeredPdfPageView.js';

/**
 * Options for the zero-boilerplate `createLayeredPdfViewer()` factory.
 */
export interface CreateLayeredPdfViewerOptions {
  /** PDF URL string or binary buffer (`Uint8Array` / `ArrayBuffer`). */
  source: string | Uint8Array | ArrayBuffer;
  /** Initial 1-indexed page number. @default 1 */
  pageNumber?: number;
  /** Initial zoom scale factor. @default 1.2 */
  scale?: number;
  /** Explicit URL to `pdf.worker.min.mjs`. */
  workerSrc?: string;
  /** Optional partial layer visibility state (`hiddenOcgIds` accepts any `Iterable<string>`). */
  visibility?: LayerVisibilityInput;
  /** Optional overlay items for highlights, notes, ink, keywords, glosses, and 2.5D pop-ups. */
  overlays?: PageOverlayData;
  /** Highlight density mode. @default 'minimal' */
  highlightDensity?: HighlightDensityMode;
  /** Active interaction tool. @default 'select' */
  tool?: InteractionTool;
  /** Optional search highlight target. */
  searchHighlight?: SearchHighlightTarget | null;
  /** Optional callback bundle for SVG overlay and 2.5D popup events. */
  callbacks?: SvgOverlayCallbacks & Popup3DCallbacks;
  /** Optional localization labels. */
  labels?: ViewerLabels;
  /** Additional custom `LayerPlugin` instances mounted after built-in layers. */
  plugins?: LayerPlugin[];
  /** Called when the user drags an edge-peel zone to turn pages. */
  onPageTurnRequest?: (direction: 'next' | 'prev') => void;
}

/**
 * Controller returned by `createLayeredPdfViewer()`.
 * Call `destroy()` when tearing down the host element to release PDF.js worker resources.
 */
export interface LayeredPdfViewerController {
  readonly document: LayeredPdfDocument;
  readonly pageView: LayeredPdfPageView;
  readonly svgLayer: SvgOverlayLayer;
  readonly popupLayer: Popup3DLayer;
  readonly numPages: number;
  readonly ocgLayers: OcgLayerInfo[];
  getOutline(): Promise<PdfOutlineNode[]>;
  setPage(pageNumber: number): Promise<void>;
  setScale(scale: number): Promise<void>;
  setOverlays(overlays: PageOverlayData): void;
  setVisibility(visibility: LayerVisibilityInput): Promise<void>;
  setTool(tool: InteractionTool): void;
  destroy(): Promise<void>;
}

/**
 * One-call framework-agnostic factory that loads a PDF document, mounts the
 * HiDPI canvas, native `TextLayer`, `SvgOverlayLayer`, and `Popup3DLayer`, and
 * renders the initial page.
 *
 * @example
 * ```ts
 * import { createLayeredPdfViewer } from '@hieudev89/pdf-layered-viewer';
 * import '@hieudev89/pdf-layered-viewer/styles.css';
 *
 * const viewer = await createLayeredPdfViewer('#pdf-host', {
 *   source: '/sample.pdf',
 * });
 *
 * await viewer.setPage(2);
 * await viewer.destroy();
 * ```
 */
export async function createLayeredPdfViewer(
  target: string | HTMLElement,
  options: CreateLayeredPdfViewerOptions,
): Promise<LayeredPdfViewerController> {
  const host = typeof target === 'string' ? document.querySelector<HTMLElement>(target) : target;
  if (!host) {
    throw new Error(
      `createLayeredPdfViewer: host element not found${typeof target === 'string' ? ` for selector "${target}"` : ''}.`,
    );
  }

  let currentPage = Math.max(1, options.pageNumber ?? 1);
  let currentScale = options.scale ?? 1.2;
  let currentTool: InteractionTool = options.tool ?? 'select';
  let currentVisibility = normalizeVisibility(options.visibility);
  let currentOverlays: PageOverlayData = options.overlays ?? {};
  const callbacks = options.callbacks ?? {};

  const doc = await LayeredPdfDocument.load(
    typeof options.source === 'string'
      ? { url: options.source, workerSrc: options.workerSrc }
      : { data: new Uint8Array(options.source), workerSrc: options.workerSrc },
  );

  currentPage = Math.min(currentPage, Math.max(1, doc.numPages));

  const getRegions = (ov: PageOverlayData) => ov.popup3dRegions ?? ov.figures ?? [];

  const svgLayer = new SvgOverlayLayer(
    {
      highlights: currentOverlays.highlights ?? [],
      notes: currentOverlays.notes ?? [],
      inks: currentOverlays.inks ?? [],
      pageKeywords: currentOverlays.pageKeywords ?? [],
      paragraphGlosses: currentOverlays.paragraphGlosses ?? [],
      highlightDensity: options.highlightDensity ?? 'minimal',
      visibility: currentVisibility,
      tool: currentTool,
      searchHighlight: options.searchHighlight ?? null,
      labels: options.labels,
    },
    callbacks,
  );

  const popupLayer = new Popup3DLayer(
    getRegions(currentOverlays),
    currentVisibility.popup3d,
    callbacks,
    options.labels?.popup3dBadge,
  );

  const pageView = new LayeredPdfPageView(
    host,
    [svgLayer, popupLayer, ...(options.plugins ?? [])],
    {
      onPageTurnRequest: options.onPageTurnRequest,
      dragNextPageTitle: options.labels?.dragNextPageTitle,
      dragPrevPageTitle: options.labels?.dragPrevPageTitle,
    },
  );

  const syncOverlays = () => {
    svgLayer.setData({
      highlights: currentOverlays.highlights ?? [],
      notes: currentOverlays.notes ?? [],
      inks: currentOverlays.inks ?? [],
      pageKeywords: currentOverlays.pageKeywords ?? [],
      paragraphGlosses: currentOverlays.paragraphGlosses ?? [],
      highlightDensity: options.highlightDensity ?? 'minimal',
      visibility: currentVisibility,
      tool: currentTool,
      searchHighlight: options.searchHighlight ?? null,
      labels: options.labels,
    });
    popupLayer.setState(getRegions(currentOverlays), currentVisibility.popup3d);
  };

  await pageView.render(doc, {
    pageNumber: currentPage,
    scale: currentScale,
    hiddenOcgIds: currentVisibility.hiddenOcgIds,
  });

  return {
    document: doc,
    pageView,
    svgLayer,
    popupLayer,
    numPages: doc.numPages,
    ocgLayers: doc.getOcgLayers(),
    getOutline: () => doc.getOutline(),
    async setPage(pageNumber: number) {
      const clamped = Math.min(Math.max(1, pageNumber), Math.max(1, doc.numPages));
      currentPage = clamped;
      await pageView.render(doc, {
        pageNumber: currentPage,
        scale: currentScale,
        hiddenOcgIds: currentVisibility.hiddenOcgIds,
      });
    },
    async setScale(scale: number) {
      currentScale = scale;
      await pageView.render(doc, {
        pageNumber: currentPage,
        scale: currentScale,
        hiddenOcgIds: currentVisibility.hiddenOcgIds,
      });
    },
    setOverlays(overlays: PageOverlayData) {
      currentOverlays = overlays;
      syncOverlays();
    },
    async setVisibility(visibility: LayerVisibilityInput) {
      const prevOcg = Array.from(currentVisibility.hiddenOcgIds).sort().join(',');
      currentVisibility = normalizeVisibility(visibility);
      const nextOcg = Array.from(currentVisibility.hiddenOcgIds).sort().join(',');
      syncOverlays();
      if (prevOcg !== nextOcg) {
        await pageView.render(doc, {
          pageNumber: currentPage,
          scale: currentScale,
          hiddenOcgIds: currentVisibility.hiddenOcgIds,
        });
      }
    },
    setTool(tool: InteractionTool) {
      currentTool = tool;
      syncOverlays();
    },
    async destroy() {
      pageView.destroy();
      await doc.destroy();
    },
  };
}
