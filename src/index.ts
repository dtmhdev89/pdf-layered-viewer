export * from './types.js';
export * from './coordinates.js';
export { LayeredPdfDocument, type LoadDocumentOptions } from './core/LayeredPdfDocument.js';
export { LayeredPdfPageView, type LayeredPageOptions } from './core/LayeredPdfPageView.js';
export {
  SvgOverlayLayer,
  extractSelectionNormRects,
  type SvgOverlayCallbacks,
  type SvgOverlayData,
} from './layers/SvgOverlayLayer.js';
export { Popup3DLayer, type Popup3DCallbacks } from './layers/Popup3DLayer.js';
export { AnnotationExporter, type ExportAnnotationsInput } from './export/AnnotationExporter.js';
