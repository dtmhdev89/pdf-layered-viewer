import { CoordinateMapper } from '../coordinates.js';
import type { LayerPlugin, PageLayerContext, Popup3DRegion } from '../types.js';

export interface Popup3DCallbacks {
  onRegionClick?: (region: Popup3DRegion) => void;
}

/**
 * Isolated 2.5D CSS Perspective Pop-up Sibling Layer.
 * Never wraps Base Canvas or TextLayer in `preserve-3d` so page typography remains crisp.
 */
export class Popup3DLayer implements LayerPlugin {
  readonly id = 'popup-3d-layer';
  private containerEl: HTMLDivElement | null = null;
  private context: PageLayerContext | null = null;
  private regions: Popup3DRegion[] = [];
  private visible = true;
  private callbacks: Popup3DCallbacks;

  constructor(regions: Popup3DRegion[] = [], visible = true, callbacks: Popup3DCallbacks = {}) {
    this.regions = regions;
    this.visible = visible;
    this.callbacks = callbacks;
  }

  setState(regions: Popup3DRegion[], visible: boolean): void {
    this.regions = regions;
    this.visible = visible;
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
      perspective: '1000px',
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

    const { pageNumber } = this.context;
    for (const reg of this.regions) {
      if (reg.page !== pageNumber) continue;
      const [x0, y0, x1, y1] = CoordinateMapper.clampNormRect(reg.normRect);

      const card = document.createElement('div');
      Object.assign(card.style, {
        position: 'absolute',
        left: `${(x0 * 100).toFixed(3)}%`,
        top: `${(y0 * 100).toFixed(3)}%`,
        width: `${((x1 - x0) * 100).toFixed(3)}%`,
        height: `${((y1 - y0) * 100).toFixed(3)}%`,
        pointerEvents: 'auto',
        cursor: 'pointer',
        border: '1.5px dashed rgba(56, 189, 248, 0.75)',
        borderRadius: '6px',
        background: 'rgba(56, 189, 248, 0.06)',
        transformStyle: 'preserve-3d',
        transformOrigin: 'bottom center',
        transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 220ms ease',
      });

      const badge = document.createElement('span');
      badge.textContent = `3D Pop-up: ${reg.title}`;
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

      const elev = reg.elevationPx ?? 22;
      card.addEventListener('mouseenter', () => {
        card.style.transform = `translateZ(${elev}px) rotateX(4deg)`;
        card.style.boxShadow = '0 14px 28px rgba(15, 23, 42, 0.22)';
      });
      card.addEventListener('mouseleave', () => {
        card.style.transform = 'translateZ(0px) rotateX(0deg)';
        card.style.boxShadow = 'none';
      });
      card.addEventListener('click', (e) => {
        e.stopPropagation();
        this.callbacks.onRegionClick?.(reg);
      });

      this.containerEl.appendChild(card);
    }
  }
}
