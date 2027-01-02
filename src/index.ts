export * from './types.js';
export * from './coordinates.js';
export {
  DEFAULT_VISIBILITY,
  getHiddenOcgKey,
  normalizeVisibility,
} from './visibility.js';
export {
  LayeredPdfDocument,
  type LoadDocumentOptions,
  type PageDimensionInfo,
} from './core/LayeredPdfDocument.js';
export {
  LayeredPdfPageView,
  type EdgePeelCallbacks,
  type LayeredPageOptions,
} from './core/LayeredPdfPageView.js';
export {
  LayerPluginRegistry,
  type LayerPluginEntry,
  type RegisterPluginOptions,
} from './core/LayerPluginRegistry.js';
export {
  createLayeredPdfViewer,
  type CreateLayeredPdfViewerOptions,
  type LayeredPdfViewerController,
} from './core/createViewer.js';
export {
  AnnotationHistory,
  type AnnotationHistoryOptions,
  type AnnotationSnapshot,
} from './core/AnnotationHistory.js';
export {
  LruBitmapCache,
  type LruBitmapCacheOptions,
} from './core/LruBitmapCache.js';
export {
  computeEffectiveScale,
  getSpreadPages,
  type ComputeEffectiveScaleInput,
} from './core/layout.js';
export {
  createThumbnailView,
  type ThumbnailViewOptions,
} from './core/thumbnails.js';
export {
  PdfSearchController,
  foldDiacritics,
  type PdfSearchDataSource,
  type PdfSearchMatch,
  type PdfSearchOptions,
  type SearchablePage,
  type SearchableTextItem,
} from './core/PdfSearchController.js';
export {
  SvgOverlayLayer,
  DEFAULT_FACET_STYLES,
  extractSelectionNormRects,
  rectOverlapRatio,
  rectsOverlapList,
  resolveFacetStyle,
  type SvgOverlayCallbacks,
  type SvgOverlayData,
} from './layers/SvgOverlayLayer.js';
export { Popup3DLayer, type Popup3DCallbacks } from './layers/Popup3DLayer.js';
export {
  LinkLayer,
  isSafeExternalUrl,
  type LinkLayerOptions,
  type PdfLinkAnnotation,
} from './layers/LinkLayer.js';
export {
  AnnotationExporter,
  sanitizeWinAnsiText,
  type AnnotationExportMode,
  type ExportAnnotationsInput,
} from './export/AnnotationExporter.js';
export {
  W3CAnnotationAdapter,
  W3C_ANNOTATION_CONTEXT,
  type MarkdownExportInput,
  type W3CAnnotation,
  type W3CAnnotationBody,
  type W3CExportInput,
  type W3CFragmentSelector,
  type W3CPdfRectsSelector,
  type W3CSelector,
  type W3CTextQuoteSelector,
} from './export/W3CAnnotationAdapter.js';
