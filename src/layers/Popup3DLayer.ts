import { CoordinateMapper } from '../coordinates.js';
import type { LayerPlugin, PageLayerContext, Popup3DRegion } from '../types.js';

export interface Popup3DCallbacks {
  onRegionClick?: (region: Popup3DRegion, croppedDataUrl?: string) => void;
}

/**
 * Isolated 2.5D CSS Perspective Pop-up Sibling Layer.
 * Lazily crops the actual figure bitmap from `context.sourceCanvas` on first
 * hover/click so illustrations physically lift out of the page without wrapping
 * Base Canvas or TextLayer in `preserve-3d` and without eager PNG encoding overhead.
 */
export class Popup3DLayer implements LayerPlugin {
  readonly id = 'popup-3d-layer';
  private containerEl: HTMLDivElement | null = null;
  private context: PageLayerContext | null = null;
  private regions: Popup3DRegion[] = [];
  private visible = true;
  private callbacks: Popup3DCallbacks;
  private badgeFormatter?: (title: string) => string;

  constructor(
    regions: Popup3DRegion[] = [],
    visible = true,
    callbacks: Popup3DCallbacks = {},
    badgeFormatter?: (title: string) => string,
  ) {
    this.regions = regions;
    this.visible = visible;
    this.callbacks = callbacks;
    this.badgeFormatter = badgeFormatter;
  }

  setState(regions: Popup3DRegion[], visible: boolean): void {
    this.regions = regions;
    this.visible = visible;
    this.render();
  }

  setBadgeFormatter(formatter?: (title: string) => string): void {
    this.badgeFormatter = formatter;
    this.render();
  }

  mount(context: PageLayerContext): void {
    this.context = context;
    const div = document.createElement('div');
    div.classList.add('cr-pdf-popup3d-layer');
    Object.assign(div.style, {
      position: 'absolute',
      inset: '0',
      width: '100%',
      height: '100%',
      zIndex: '5',
      pointerEvents: 'none',
      perspective: '1200px',
    });
    context.pageElement.appendChild(div);
    this.containerEl = div;
    this.render();
  }

  update(context: PageLayerContext): void {
    this.context = context;
    this.render();
  }

  unmount(): void {
    this.containerEl?.remove();
    this.containerEl = null;
    this.context = null;
  }

  private render(): void {
    if (!this.containerEl || !this.context) return;
    this.containerEl.innerHTML = '';
    if (!this.visible) return;

    const { pageNumber, sourceCanvas } = this.context;
    for (const reg of this.regions) {
      if (reg.page !== pageNumber) continue;
      const [x0, y0, x1, y1] = CoordinateMapper.clampNormRect(reg.normRect);

      const card = document.createElement('div');
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');
      card.setAttribute('aria-label', `3D figure pop-up: ${reg.title}`);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          this.callbacks.onRegionClick?.(reg, getCroppedDataUrl());
        }
      });
      Object.assign(card.style, {
        position: 'absolute',
        left: `${(x0 * 100).toFixed(3)}%`,
        top: `${(y0 * 100).toFixed(3)}%`,
        width: `${((x1 - x0) * 100).toFixed(3)}%`,
        height: `${((y1 - y0) * 100).toFixed(3)}%`,
        pointerEvents: 'auto',
        cursor: 'pointer',
        border: '1px solid rgba(56, 189, 248, 0.45)',
        borderRadius: '6px',
        background: 'transparent',
        transformStyle: 'preserve-3d',
        transformOrigin: 'bottom center',
        transition:
          'transform 240ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 240ms ease, border-color 240ms ease',
        overflow: 'hidden',
      });

      // Lazily crop figure pixels from Base Canvas only on first hover/click
      let cropCanvas: HTMLCanvasElement | null = null;
      let cachedDataUrl: string | undefined;
      let dataUrlComputed = false;

      const ensureCroppedCanvas = (): HTMLCanvasElement | null => {
        if (cropCanvas) return cropCanvas;
        if (!sourceCanvas || sourceCanvas.width <= 0 || sourceCanvas.height <= 0) return null;

        const sx = Math.floor(x0 * sourceCanvas.width);
        const sy = Math.floor(y0 * sourceCanvas.height);
        const sw = Math.max(1, Math.floor((x1 - x0) * sourceCanvas.width));
        const sh = Math.max(1, Math.floor((y1 - y0) * sourceCanvas.height));

        const canvas = document.createElement('canvas');
        canvas.width = sw;
        canvas.height = sh;
        Object.assign(canvas.style, {
          width: '100%',
          height: '100%',
          display: 'block',
          opacity: '0',
          transition: 'opacity 180ms ease',
          background: '#ffffff',
        });

        const cropCtx = canvas.getContext('2d');
        if (cropCtx) {
          cropCtx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
        }
        card.insertBefore(canvas, card.firstChild);
        cropCanvas = canvas;
        return canvas;
      };

      const getCroppedDataUrl = (): string | undefined => {
        if (dataUrlComputed) return cachedDataUrl;
        dataUrlComputed = true;
        const canvas = ensureCroppedCanvas();
        if (!canvas) return undefined;
        try {
          cachedDataUrl = canvas.toDataURL('image/png');
        } catch {
          cachedDataUrl = undefined;
        }
        return cachedDataUrl;
      };

      if (sourceCanvas && sourceCanvas.width > 0 && sourceCanvas.height > 0) {
        const elev = reg.elevationPx ?? 28;
        card.addEventListener('mouseenter', () => {
          const canvas = ensureCroppedCanvas();
          if (canvas) canvas.style.opacity = '1';
          card.style.borderColor = 'rgba(2, 132, 199, 0.9)';
          card.style.transform = `translateZ(${elev}px) scale(1.03) rotateX(3deg)`;
          card.style.boxShadow = '0 18px 34px rgba(15, 23, 42, 0.28)';
        });
        card.addEventListener('mouseleave', () => {
          if (cropCanvas) cropCanvas.style.opacity = '0';
          card.style.borderColor = 'rgba(56, 189, 248, 0.45)';
          card.style.transform = 'translateZ(0px) scale(1) rotateX(0deg)';
          card.style.boxShadow = 'none';
        });
      }

      const badge = document.createElement('span');
      badge.textContent = this.badgeFormatter
        ? this.badgeFormatter(reg.title)
        : `🧊 3D: ${reg.title}`;
      Object.assign(badge.style, {
        position: 'absolute',
        top: '4px',
        right: '4px',
        fontSize: '10px',
        fontWeight: '600',
        padding: '2px 6px',
        borderRadius: '4px',
        background: 'rgba(15, 23, 42, 0.82)',
        color: '#e0f2fe',
        pointerEvents: 'none',
      });
      card.appendChild(badge);

      card.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onRegionClick?.(reg, getCroppedDataUrl());
      });

      this.containerEl.appendChild(card);
    }
  }
}
