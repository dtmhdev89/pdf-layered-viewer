import * as pdfjsLib from 'pdfjs-dist';
import type { PDFPageProxy, RenderTask } from 'pdfjs-dist';
import type { LayerPlugin, PageLayerContext } from '../types.js';
import type { LayeredPdfDocument } from './LayeredPdfDocument.js';

export interface LayeredPageOptions {
  pageNumber: number;
  scale: number;
  hiddenOcgIds?: Set<string>;
  plugins?: LayerPlugin[];
}

/**
 * Imperative PDF page controller managing:
 * - Layer 0: HiDPI Base Canvas (`canvas.width = vp.width * dpr`)
 * - Layer 1: Native `pdfjs-dist` TextLayer synced via `--scale-factor`
 * - Layer 2+: Pluggable Strategy overlays (`LayerPlugin[]`)
 * Kept outside React's reconciliation loop for crisp 60fps zoom.
 */
export class LayeredPdfPageView {
  readonly containerEl: HTMLDivElement;
  private canvasEl: HTMLCanvasElement;
  private textLayerEl: HTMLDivElement;
  private plugins: LayerPlugin[] = [];
  private renderTask: RenderTask | null = null;
  private textLayerTask: pdfjsLib.TextLayer | null = null;
  private currentContext: PageLayerContext | null = null;

  constructor(parentEl: HTMLElement, plugins: LayerPlugin[] = []) {
    const container = document.createElement('div');
    container.classList.add('cr-pdf-page');
    Object.assign(container.style, {
      position: 'relative',
      margin: '0 auto 16px auto',
      background: '#ffffff',
      boxShadow: '0 4px 18px rgba(15, 23, 42, 0.14)',
      overflow: 'visible',
      userSelect: 'text',
    });

    const canvas = document.createElement('canvas');
    canvas.classList.add('cr-pdf-canvas');
    Object.assign(canvas.style, {
      display: 'block',
      position: 'relative',
      zIndex: '1',
    });

    const textLayer = document.createElement('div');
    textLayer.classList.add('textLayer', 'cr-pdf-text-layer');
    Object.assign(textLayer.style, {
      position: 'absolute',
      inset: '0',
      zIndex: '2',
      overflow: 'hidden',
      lineHeight: '1',
      opacity: '1',
    });

    container.appendChild(canvas);
    container.appendChild(textLayer);
    parentEl.appendChild(container);

    this.containerEl = container;
    this.canvasEl = canvas;
    this.textLayerEl = textLayer;
    this.plugins = plugins;
  }

  async render(doc: LayeredPdfDocument, options: LayeredPageOptions): Promise<void> {
    this.cancelTasks();

    const page: PDFPageProxy = await doc.getPage(options.pageNumber);
    const viewport = page.getViewport({ scale: options.scale });
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;

    // Sync CSS container & --scale-factor for zero-drift TextLayer
    this.containerEl.style.width = `${viewport.width}px`;
    this.containerEl.style.height = `${viewport.height}px`;
    this.containerEl.style.setProperty('--scale-factor', String(options.scale));

    this.canvasEl.width = Math.floor(viewport.width * dpr);
    this.canvasEl.height = Math.floor(viewport.height * dpr);
    this.canvasEl.style.width = `${viewport.width}px`;
    this.canvasEl.style.height = `${viewport.height}px`;

    const ctx = this.canvasEl.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const ocgPromise = doc.getOptionalContentConfigPromise(options.hiddenOcgIds ?? new Set());
    this.renderTask = page.render({
      canvasContext: ctx,
      viewport,
      ...(ocgPromise ? { optionalContentConfigPromise: ocgPromise as never } : {}),
    });

    try {
      await this.renderTask.promise;
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'RenderingCancelledException') return;
      throw err;
    }

    // Render clean TextLayer (never inject custom <mark> spans)
    this.textLayerEl.innerHTML = '';
    const textContent = await page.getTextContent();
    this.textLayerTask = new pdfjsLib.TextLayer({
      textContentSource: textContent,
      container: this.textLayerEl,
      viewport,
    });
    await this.textLayerTask.render();

    const context: PageLayerContext = {
      pageNumber: options.pageNumber,
      pageElement: this.containerEl,
      viewportWidth: viewport.width,
      viewportHeight: viewport.height,
      scale: options.scale,
    };

    if (!this.currentContext) {
      for (const plugin of this.plugins) {
        plugin.mount(context);
      }
    } else {
      for (const plugin of this.plugins) {
        plugin.update(context);
      }
    }
    this.currentContext = context;
  }

  cancelTasks(): void {
    this.renderTask?.cancel();
    this.renderTask = null;
    this.textLayerTask?.cancel();
    this.textLayerTask = null;
  }

  destroy(): void {
    this.cancelTasks();
    for (const plugin of this.plugins) {
      plugin.unmount();
    }
    this.containerEl.remove();
  }
}
