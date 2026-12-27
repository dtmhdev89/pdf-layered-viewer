import * as pdfjsLib from 'pdfjs-dist';
import type { PDFPageProxy, RenderTask } from 'pdfjs-dist';
import type { LayerPlugin, PageLayerContext } from '../types.js';
import type { LayeredPdfDocument } from './LayeredPdfDocument.js';

export interface LayeredPageOptions {
  /** 1-indexed PDF page number. */
  pageNumber: number;
  /** Zoom scale factor (e.g. `1.25`). */
  scale: number;
  /** Optional explicit clockwise rotation in degrees (`0 | 90 | 180 | 270`). Defaults to page's intrinsic rotation. */
  rotation?: number;
  /** OCG layer IDs to hide when rendering the base canvas. */
  hiddenOcgIds?: Iterable<string>;
  plugins?: LayerPlugin[];
}

export interface EdgePeelCallbacks {
  onPageTurnRequest?: (direction: 'next' | 'prev') => void;
  dragNextPageTitle?: string;
  dragPrevPageTitle?: string;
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
  private edgeCallbacks: EdgePeelCallbacks;

  constructor(
    parentEl: HTMLElement,
    plugins: LayerPlugin[] = [],
    edgeCallbacks: EdgePeelCallbacks = {},
  ) {
    this.edgeCallbacks = edgeCallbacks;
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
      left: '0',
      top: '0',
      zIndex: '2',
      overflow: 'hidden',
      lineHeight: '1',
      opacity: '1',
      transformOrigin: '0 0',
    });

    container.appendChild(canvas);
    container.appendChild(textLayer);
    this.mountEdgePeelZones(container);
    parentEl.appendChild(container);

    this.containerEl = container;
    this.canvasEl = canvas;
    this.textLayerEl = textLayer;
    this.plugins = plugins;
  }

  /**
   * Captures current Base Canvas pixels for 2.5D Double-Buffer Page Turn transitions.
   */
  captureSnapshot(): HTMLCanvasElement | null {
    if (this.canvasEl.width === 0 || this.canvasEl.height === 0) return null;
    const snap = document.createElement('canvas');
    snap.width = this.canvasEl.width;
    snap.height = this.canvasEl.height;
    snap.style.width = this.canvasEl.style.width;
    snap.style.height = this.canvasEl.style.height;
    const ctx = snap.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(this.canvasEl, 0, 0);
    return snap;
  }

  /**
   * Animates a tactile 2.5D page turn (600ms) with dynamic spine shadow
   * over the newly rendered page without blurring TextLayer.
   */
  playPageTurnAnimation(snapshot: HTMLCanvasElement, direction: 'next' | 'prev'): void {
    const stage = document.createElement('div');
    Object.assign(stage.style, {
      position: 'absolute',
      inset: '0',
      zIndex: '20',
      pointerEvents: 'none',
      perspective: '1800px',
      overflow: 'visible',
    });

    const sheet = document.createElement('div');
    Object.assign(sheet.style, {
      position: 'relative',
      width: '100%',
      height: '100%',
      transformStyle: 'preserve-3d',
      transformOrigin: direction === 'next' ? 'left center' : 'right center',
      transform: 'rotateY(0deg)',
      boxShadow: '0 16px 40px rgba(15, 23, 42, 0.32)',
      transition:
        'transform 600ms cubic-bezier(0.22, 0.75, 0.25, 1), opacity 600ms ease',
    });

    Object.assign(snapshot.style, {
      display: 'block',
      width: '100%',
      height: '100%',
      backfaceVisibility: 'hidden',
    });

    // Dynamic spine shadow gradient overlay
    const spineShadow = document.createElement('div');
    Object.assign(spineShadow.style, {
      position: 'absolute',
      inset: '0',
      background:
        direction === 'next'
          ? 'linear-gradient(to right, rgba(15,23,42,0.22) 0%, rgba(15,23,42,0.04) 22%, rgba(255,255,255,0.12) 100%)'
          : 'linear-gradient(to left, rgba(15,23,42,0.22) 0%, rgba(15,23,42,0.04) 22%, rgba(255,255,255,0.12) 100%)',
      opacity: '0',
      transition: 'opacity 300ms ease',
      pointerEvents: 'none',
    });

    sheet.appendChild(snapshot);
    sheet.appendChild(spineShadow);
    stage.appendChild(sheet);
    this.containerEl.appendChild(stage);

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        spineShadow.style.opacity = '1';
        sheet.style.transform =
          direction === 'next' ? 'rotateY(-135deg)' : 'rotateY(135deg)';
        sheet.style.opacity = '0.2';
      });
    });

    window.setTimeout(() => {
      stage.remove();
    }, 620);
  }

  private mountEdgePeelZones(container: HTMLElement): void {
    const createZone = (side: 'left' | 'right') => {
      const zone = document.createElement('div');
      Object.assign(zone.style, {
        position: 'absolute',
        top: '0',
        bottom: '0',
        [side]: '0',
        width: '9%',
        minWidth: '28px',
        maxWidth: '64px',
        zIndex: '6',
        cursor: side === 'right' ? 'grab' : 'grab',
      });
      zone.title =
        side === 'right'
          ? (this.edgeCallbacks.dragNextPageTitle ?? 'Drag left for next page')
          : (this.edgeCallbacks.dragPrevPageTitle ?? 'Drag right for previous page');

      let startX: number | null = null;
      zone.addEventListener('pointerdown', (ev) => {
        if (!this.edgeCallbacks.onPageTurnRequest) return;
        startX = ev.clientX;
        zone.setPointerCapture(ev.pointerId);
      });
      zone.addEventListener('pointerup', (ev) => {
        if (startX === null) return;
        const dx = ev.clientX - startX;
        startX = null;
        const threshold = Math.max(36, this.containerEl.clientWidth * 0.08);
        if (side === 'right' && dx < -threshold) {
          this.edgeCallbacks.onPageTurnRequest?.('next');
        } else if (side === 'left' && dx > threshold) {
          this.edgeCallbacks.onPageTurnRequest?.('prev');
        }
      });
      zone.addEventListener('pointercancel', () => {
        startX = null;
      });
      return zone;
    };

    container.appendChild(createZone('left'));
    container.appendChild(createZone('right'));
  }

  async render(doc: LayeredPdfDocument, options: LayeredPageOptions): Promise<void> {
    this.cancelTasks();

    const page: PDFPageProxy = await doc.getPage(options.pageNumber);
    const viewport = page.getViewport({
      scale: options.scale,
      ...(options.rotation !== undefined ? { rotation: options.rotation } : {}),
    });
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
      sourceCanvas: this.canvasEl,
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
