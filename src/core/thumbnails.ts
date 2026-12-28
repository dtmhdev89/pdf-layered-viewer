import type { LayeredPdfDocument } from './LayeredPdfDocument.js';
import type { LruBitmapCache } from './LruBitmapCache.js';

export interface ThumbnailViewOptions {
  /** Target CSS width in pixels. @default 140 */
  width?: number;
  /** Optional explicit clockwise rotation override. */
  rotation?: number;
  /** Optional LRU cache to reuse already-rendered thumbnails across sidebar scrolls. */
  cache?: LruBitmapCache<string, HTMLCanvasElement>;
}

/**
 * Renders a crisp lightweight thumbnail `<canvas>` for a single PDF page,
 * optionally backed by an `LruBitmapCache` for large documents.
 */
export async function createThumbnailView(
  doc: LayeredPdfDocument,
  pageNumber: number,
  options: ThumbnailViewOptions = {},
): Promise<HTMLCanvasElement> {
  const targetWidth = Math.max(24, options.width ?? 140);
  const cacheKey = `${pageNumber}:${targetWidth}:${options.rotation ?? 'auto'}`;

  const cached = options.cache?.get(cacheKey);
  if (cached) return cached;

  const page = await doc.getPage(pageNumber);
  const baseVp = page.getViewport({
    scale: 1,
    ...(options.rotation !== undefined ? { rotation: options.rotation } : {}),
  });
  const scale = targetWidth / Math.max(1, baseVp.width);
  const vp = page.getViewport({
    scale,
    ...(options.rotation !== undefined ? { rotation: options.rotation } : {}),
  });
  const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;

  const canvas = document.createElement('canvas');
  canvas.classList.add('cr-pdf-thumbnail');
  canvas.width = Math.max(1, Math.floor(vp.width * dpr));
  canvas.height = Math.max(1, Math.floor(vp.height * dpr));
  canvas.style.width = `${Math.round(vp.width)}px`;
  canvas.style.height = `${Math.round(vp.height)}px`;

  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
  }

  options.cache?.set(cacheKey, canvas);
  return canvas;
}
