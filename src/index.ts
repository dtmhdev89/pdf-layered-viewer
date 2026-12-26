export * from './types.js';
export * from './coordinates.js';
export { LayeredPdfDocument, type LoadDocumentOptions } from './core/LayeredPdfDocument.js';
export {
  LayeredPdfPageView,
  type EdgePeelCallbacks,
  type LayeredPageOptions,
} from './core/LayeredPdfPageView.js';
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
export { AnnotationExporter, type ExportAnnotationsInput } from './export/AnnotationExporter.js';
