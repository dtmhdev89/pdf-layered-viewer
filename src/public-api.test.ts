import { describe, expectTypeOf, it } from 'vitest';
import type {
  AnnotationExportMode,
  AnnotationSnapshot,
  CoordinateMapper,
  ExportAnnotationsInput,
  HighlightItem,
  LayerVisibilityInput,
  LayerVisibilityState,
  NormPoint,
  NormRect,
  PageOverlayData,
  PageRotation,
  PageSpreadMode,
  PdfSearchMatch,
  ReaderTheme,
  RedactionItem,
  ScaleMode,
  StampItem,
  W3CAnnotation,
} from './index.js';
import {
  AnnotationExporter,
  AnnotationHistory,
  computeEffectiveScale,
  createLayeredPdfViewer,
  createThumbnailView,
  foldDiacritics,
  getHiddenOcgKey,
  getSpreadPages,
  isSafeExternalUrl,
  LayerPluginRegistry,
  LruBitmapCache,
  normalizeVisibility,
  PdfSearchController,
  SvgOverlayLayer,
  W3CAnnotationAdapter,
} from './index.js';
import type { PdfSearchOptions } from './index.js';
import {
  computeMinimapRatio,
  createMinimap,
  RedactionLayer,
  StampLayer,
  type MinimapController,
} from './plugins/index.js';
import type {
  ContinuousPdfViewerProps,
  LayeredPdfViewerProps,
  PdfToolbarProps,
  PdfViewerProps,
  UsePdfViewerResult,
} from './react/index.js';
import { usePdfViewer } from './react/index.js';

describe('Public API type contracts (Go-style backwards-compatibility guard)', () => {
  it('keeps HighlightItem minimal and backwards compatible', () => {
    const minimal: HighlightItem = {
      id: 'hl-1',
      page: 1,
      rects: [[0.1, 0.2, 0.5, 0.24]],
    };
    expectTypeOf(minimal).toMatchTypeOf<HighlightItem>();
    expectTypeOf<HighlightItem['conceptId']>().toEqualTypeOf<string | undefined>();
    expectTypeOf<HighlightItem['label']>().toEqualTypeOf<string | undefined>();
    expectTypeOf<NormRect>().toEqualTypeOf<[number, number, number, number]>();
    expectTypeOf<NormPoint>().toEqualTypeOf<[number, number]>();
  });

  it('keeps LayerVisibilityInput ergonomic for arrays and Sets', () => {
    const fromArray: LayerVisibilityInput = { hiddenOcgIds: ['draft'] };
    const fromSet: LayerVisibilityInput = { popup3d: false, hiddenOcgIds: new Set(['draft']) };
    expectTypeOf(fromArray).toMatchTypeOf<LayerVisibilityInput>();
    expectTypeOf(fromSet).toMatchTypeOf<LayerVisibilityInput>();
    expectTypeOf(normalizeVisibility).returns.toEqualTypeOf<LayerVisibilityState>();
    expectTypeOf(getHiddenOcgKey).returns.toEqualTypeOf<string>();
  });

  it('keeps PageOverlayData unified with popup3dRegions and deprecated figures alias', () => {
    expectTypeOf<PageOverlayData['popup3dRegions']>().toEqualTypeOf<
      ContinuousPdfViewerProps['overlaysByPage'] extends Record<number, infer P> | undefined
        ? P extends { popup3dRegions?: infer R }
          ? R
          : never
        : never
    >();
    expectTypeOf<PageRotation>().toEqualTypeOf<0 | 90 | 180 | 270>();
  });

  it('locks core factory, exporter, W3C adapter, and link helper signatures', () => {
    expectTypeOf<AnnotationExportMode>().toEqualTypeOf<'flatten' | 'native' | 'both'>();
    expectTypeOf<ExportAnnotationsInput['mode']>().toEqualTypeOf<
      AnnotationExportMode | undefined
    >();
    expectTypeOf(AnnotationExporter.exportAnnotatedPdf).returns.toEqualTypeOf<
      Promise<Uint8Array>
    >();
    expectTypeOf(W3CAnnotationAdapter.toW3C).returns.toEqualTypeOf<W3CAnnotation[]>();
    expectTypeOf(W3CAnnotationAdapter.toMarkdown).returns.toEqualTypeOf<string>();
    expectTypeOf(isSafeExternalUrl).returns.toEqualTypeOf<boolean>();
    expectTypeOf(createLayeredPdfViewer).toBeFunction();
    expectTypeOf<typeof CoordinateMapper.normToPdfCropBoxSpace>().toBeFunction();
  });

  it('locks React zero-config props, PdfViewer union, hook, and toolbar types', () => {
    const zeroConfigPage: PdfViewerProps = { source: '/sample.pdf' };
    const zeroConfigContinuous: PdfViewerProps = { mode: 'continuous', source: '/sample.pdf' };
    expectTypeOf(zeroConfigPage).toMatchTypeOf<PdfViewerProps>();
    expectTypeOf(zeroConfigContinuous).toMatchTypeOf<PdfViewerProps>();
    expectTypeOf<LayeredPdfViewerProps['source']>().toEqualTypeOf<Uint8Array | string>();
    expectTypeOf<LayeredPdfViewerProps['pageNumber']>().toEqualTypeOf<number | undefined>();
    expectTypeOf<ContinuousPdfViewerProps['overlaysByPage']>().not.toBeUndefined();
    expectTypeOf(usePdfViewer).returns.toEqualTypeOf<UsePdfViewerResult>();
    expectTypeOf<PdfToolbarProps['viewer']>().toEqualTypeOf<UsePdfViewerResult>();
  });

  it('locks v0.4.0 additive types (history, LRU cache, layout, thumbnails, themes)', () => {
    expectTypeOf<ScaleMode>().toEqualTypeOf<number | 'fit-width' | 'fit-page' | 'auto'>();
    expectTypeOf<ReaderTheme>().toEqualTypeOf<'light' | 'sepia' | 'dark' | 'midnight'>();
    expectTypeOf<PageSpreadMode>().toEqualTypeOf<'single' | 'two-page'>();
    expectTypeOf<AnnotationHistory['current']>().toEqualTypeOf<AnnotationSnapshot>();
    expectTypeOf(computeEffectiveScale).returns.toEqualTypeOf<number>();
    expectTypeOf(getSpreadPages).returns.toEqualTypeOf<number[]>();
    expectTypeOf(createThumbnailView).returns.toEqualTypeOf<Promise<HTMLCanvasElement>>();
    expectTypeOf<LruBitmapCache<string, HTMLCanvasElement>['size']>().toEqualTypeOf<number>();
    expectTypeOf<LayeredPdfViewerProps['theme']>().toEqualTypeOf<ReaderTheme | undefined>();
    expectTypeOf<LayeredPdfViewerProps['spread']>().toEqualTypeOf<PageSpreadMode | undefined>();
    expectTypeOf<ContinuousPdfViewerProps['scaleMode']>().toEqualTypeOf<ScaleMode | undefined>();
  });

  it('locks v0.5.0 additive APIs (streaming diff, search, plugins)', () => {
    expectTypeOf(foldDiacritics).returns.toEqualTypeOf<string>();
    expectTypeOf<PdfSearchController['search']>().returns.toEqualTypeOf<Promise<PdfSearchMatch[]>>();
    expectTypeOf<PdfSearchController['nextMatch']>().returns.toEqualTypeOf<PdfSearchMatch | null>();
    expectTypeOf<PdfSearchController['prevMatch']>().returns.toEqualTypeOf<PdfSearchMatch | null>();
    expectTypeOf<SvgOverlayLayer['upsertHighlight']>().toBeFunction();
    expectTypeOf<SvgOverlayLayer['upsertPageKeyword']>().toBeFunction();
    expectTypeOf<SvgOverlayLayer['upsertParagraphGloss']>().toBeFunction();
    expectTypeOf<SvgOverlayLayer['removeOverlayItem']>().toBeFunction();
    expectTypeOf<ExportAnnotationsInput['redactions']>().toEqualTypeOf<RedactionItem[] | undefined>();
    expectTypeOf<RedactionItem['confirmed']>().toEqualTypeOf<boolean | undefined>();
    expectTypeOf<StampItem['kind']>().toEqualTypeOf<'stamp' | 'signature' | undefined>();
    expectTypeOf<RedactionLayer['id']>().toEqualTypeOf<string>();
    expectTypeOf<StampLayer['id']>().toEqualTypeOf<string>();
    expectTypeOf(computeMinimapRatio).returns.toEqualTypeOf<number>();
    expectTypeOf(createMinimap).returns.toEqualTypeOf<MinimapController>();
    expectTypeOf<LayerPluginRegistry['getActivePlugins']>().toBeFunction();
    expectTypeOf<PdfSearchController['indexAllPages']>().returns.toEqualTypeOf<Promise<number>>();
    expectTypeOf<PdfSearchOptions['useWorker']>().toEqualTypeOf<boolean | undefined>();
    expectTypeOf<PdfSearchOptions['yieldEveryPages']>().toEqualTypeOf<number | undefined>();
  });
});
