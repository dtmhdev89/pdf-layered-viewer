import { CoordinateMapper } from '../coordinates.js';
import type { LayerPlugin, NormRect, PageLayerContext, StampItem } from '../types.js';

export interface StampLayerOptions {
  /** Stamps and signatures across the document (filtered per page automatically). */
  stamps: StampItem[];
  /** Called when a user clicks a stamp or signature. */
  onStampClick?: (item: StampItem) => void;
  /** Called after a user drags a stamp or signature to a new normalized bounding box. */
  onStampMove?: (item: StampItem, newNormRect: NormRect) => void;
}

/**
 * Optional standalone `LayerPlugin` (exported from `pdf-layered-viewer/plugins`)
 * that renders approval stamps and handwritten/image signatures as draggable
 * sibling overlays (`z-index: 7`) without modifying `.textLayer`.
 *
 * @example
 * ```ts
 * import { StampLayer } from 'pdf-layered-viewer/plugins';
 * const stamps = new StampLayer({ stamps: [{ id: 's1', page: 1, normRect: [0.6, 0.8, 0.9, 0.88], label: 'APPROVED' }] });
 * ```
 */
export class StampLayer implements LayerPlugin {
  readonly id = 'pdf-stamp-layer';
  private containerEl: HTMLDivElement | null = null;
  private context: PageLayerContext | null = null;
  private options: StampLayerOptions;

  constructor(options: StampLayerOptions) {
    this.options = options;
  }

  /** Updates stamps list or callbacks and re-renders. */
  setOptions(options: Partial<StampLayerOptions>): void {
    this.options = { ...this.options, ...options };
    this.render();
  }

  mount(context: PageLayerContext): void {
    this.context = context;
    const div = document.createElement('div');
    div.classList.add('cr-pdf-stamp-layer');
    Object.assign(div.style, {
      position: 'absolute',
      inset: '0',
      width: '100%',
      height: '100%',
      zIndex: '7',
      pointerEvents: 'none',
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
    const { pageNumber } = this.context;

    for (const item of this.options.stamps) {
      if (item.page !== pageNumber) continue;
      const [x0, y0, x1, y1] = CoordinateMapper.clampNormRect(item.normRect);
      const widthNorm = Math.max(0.02, x1 - x0);
      const heightNorm = Math.max(0.015, y1 - y0);
      const accent = item.color ?? '#dc2626';
      const isSignature = item.kind === 'signature';

      const el = document.createElement('div');
      el.classList.add('cr-pdf-stamp-item');
      el.dataset.stampId = item.id;
      el.setAttribute('role', 'button');
      el.setAttribute('tabindex', '0');
      const ariaParts = [isSignature ? 'Signature' : 'Stamp'];
      if (item.label) ariaParts.push(item.label);
      if (item.signer) ariaParts.push(`by ${item.signer}`);
      if (item.signedAt) ariaParts.push(`on ${item.signedAt}`);
      const ariaText = ariaParts.join(' ');
      el.setAttribute('aria-label', ariaText);
      el.title = ariaText;

      Object.assign(el.style, {
        position: 'absolute',
        left: `${(x0 * 100).toFixed(3)}%`,
        top: `${(y0 * 100).toFixed(3)}%`,
        width: `${(widthNorm * 100).toFixed(3)}%`,
        height: `${(heightNorm * 100).toFixed(3)}%`,
        pointerEvents: 'auto',
        cursor: this.options.onStampMove ? 'grab' : 'pointer',
        touchAction: 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        userSelect: 'none',
        boxSizing: 'border-box',
        transform: item.rotationDeg ? `rotate(${item.rotationDeg}deg)` : 'none',
        transformOrigin: 'center center',
        border: isSignature ? '1px dashed rgba(30, 41, 59, 0.35)' : `2px solid ${accent}`,
        borderRadius: isSignature ? '4px' : '6px',
        color: accent,
        background: isSignature ? 'rgba(255, 255, 255, 0.65)' : 'rgba(255, 255, 255, 0.12)',
        fontWeight: isSignature ? '500' : '700',
        letterSpacing: isSignature ? '0.01em' : '0.08em',
        fontSize: isSignature ? '13px' : '11px',
        overflow: 'hidden',
      });

      if (item.imageUrl) {
        const img = document.createElement('img');
        img.src = item.imageUrl;
        img.alt = item.label ?? (isSignature ? 'Signature' : 'Stamp');
        img.draggable = false;
        Object.assign(img.style, {
          width: '100%',
          height: '100%',
          objectFit: 'contain',
          pointerEvents: 'none',
        });
        el.appendChild(img);
      } else {
        el.textContent = item.label ?? (isSignature ? 'Signed' : 'STAMP');
      }

      let dragState: { startX: number; startY: number; moved: boolean; rect: NormRect } | null = null;
      el.addEventListener('pointerdown', (ev) => {
        ev.stopPropagation();
        el.setPointerCapture(ev.pointerId);
        dragState = {
          startX: ev.clientX,
          startY: ev.clientY,
          moved: false,
          rect: [x0, y0, x0 + widthNorm, y0 + heightNorm],
        };
        if (this.options.onStampMove) el.style.cursor = 'grabbing';
      });
      el.addEventListener('pointermove', (ev) => {
        if (!dragState || !this.options.onStampMove || !this.containerEl) return;
        const box = this.containerEl.getBoundingClientRect();
        if (box.width <= 0 || box.height <= 0) return;
        if (
          !dragState.moved &&
          Math.hypot(ev.clientX - dragState.startX, ev.clientY - dragState.startY) > 3
        ) {
          dragState.moved = true;
        }
        if (dragState.moved) {
          const dx = (ev.clientX - dragState.startX) / box.width;
          const dy = (ev.clientY - dragState.startY) / box.height;
          const nx0 = CoordinateMapper.clamp01(Math.min(1 - widthNorm, x0 + dx));
          const ny0 = CoordinateMapper.clamp01(Math.min(1 - heightNorm, y0 + dy));
          dragState.rect = [nx0, ny0, nx0 + widthNorm, ny0 + heightNorm];
          el.style.left = `${(nx0 * 100).toFixed(3)}%`;
          el.style.top = `${(ny0 * 100).toFixed(3)}%`;
        }
      });
      el.addEventListener('pointerup', (ev) => {
        ev.stopPropagation();
        if (this.options.onStampMove) el.style.cursor = 'grab';
        if (!dragState) return;
        const { moved, rect } = dragState;
        dragState = null;
        if (moved) {
          this.options.onStampMove?.(item, rect);
        } else {
          this.options.onStampClick?.(item);
        }
      });
      el.addEventListener('pointercancel', () => {
        if (this.options.onStampMove) el.style.cursor = 'grab';
        dragState = null;
      });
      el.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          ev.stopPropagation();
          this.options.onStampClick?.(item);
        }
      });

      this.containerEl.appendChild(el);
    }
  }
}
