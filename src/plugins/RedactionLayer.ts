import { CoordinateMapper } from '../coordinates.js';
import type { LayerPlugin, NormPoint, NormRect, PageLayerContext, RedactionItem } from '../types.js';

export interface RedactionLayerOptions {
  /** Redaction items across the document (filtered per page automatically). */
  redactions: RedactionItem[];
  /** When `true`, allows dragging on the page to create new redaction boxes. @default false */
  drawing?: boolean;
  /** Called when a user clicks an existing redaction box. */
  onRedactionClick?: (item: RedactionItem) => void;
  /** Called when a user finishes drawing a new redaction marquee. */
  onRedactionCreate?: (page: number, normRect: NormRect) => void;
}

/**
 * Optional standalone `LayerPlugin` (exported from `pdf-layered-viewer/plugins`)
 * that renders redaction preview/confirmed overlays on an isolated sibling layer (`z-index: 9`)
 * without modifying `.textLayer`.
 *
 * @example
 * ```ts
 * import { RedactionLayer } from 'pdf-layered-viewer/plugins';
 * const redactions = new RedactionLayer({ redactions: items });
 * ```
 */
export class RedactionLayer implements LayerPlugin {
  readonly id = 'pdf-redaction-layer';
  private containerEl: HTMLDivElement | null = null;
  private context: PageLayerContext | null = null;
  private options: RedactionLayerOptions;
  private dragStart: NormPoint | null = null;
  private previewEl: HTMLDivElement | null = null;

  constructor(options: RedactionLayerOptions) {
    this.options = options;
  }

  /** Updates redactions or drawing options and re-renders. */
  setOptions(options: Partial<RedactionLayerOptions>): void {
    this.options = { ...this.options, ...options };
    this.render();
  }

  mount(context: PageLayerContext): void {
    this.context = context;
    const div = document.createElement('div');
    div.classList.add('cr-pdf-redaction-layer');
    Object.assign(div.style, {
      position: 'absolute',
      inset: '0',
      width: '100%',
      height: '100%',
      zIndex: '9',
      pointerEvents: 'none',
    });
    this.attachDrawingListeners(div);
    context.pageElement.appendChild(div);
    this.containerEl = div;
    this.render();
  }

  update(context: PageLayerContext): void {
    this.context = context;
    this.render();
  }

  unmount(): void {
    this.previewEl?.remove();
    this.previewEl = null;
    this.dragStart = null;
    this.containerEl?.remove();
    this.containerEl = null;
    this.context = null;
  }

  private attachDrawingListeners(container: HTMLDivElement): void {
    container.addEventListener('pointerdown', (ev) => {
      if (!this.options.drawing || !this.context) return;
      ev.stopPropagation();
      container.setPointerCapture(ev.pointerId);
      const pt = CoordinateMapper.clientPointToNorm(
        ev.clientX,
        ev.clientY,
        container.getBoundingClientRect(),
      );
      this.dragStart = pt;
      const box = document.createElement('div');
      box.classList.add('cr-pdf-redaction-preview');
      Object.assign(box.style, {
        position: 'absolute',
        left: `${(pt[0] * 100).toFixed(3)}%`,
        top: `${(pt[1] * 100).toFixed(3)}%`,
        width: '0%',
        height: '0%',
        pointerEvents: 'none',
        border: '1.5px dashed #dc2626',
        background: 'rgba(15, 23, 42, 0.35)',
      });
      container.appendChild(box);
      this.previewEl = box;
    });

    container.addEventListener('pointermove', (ev) => {
      if (!this.dragStart || !this.previewEl) return;
      const pt = CoordinateMapper.clientPointToNorm(
        ev.clientX,
        ev.clientY,
        container.getBoundingClientRect(),
      );
      const [x0, y0, x1, y1] = CoordinateMapper.clampNormRect([
        this.dragStart[0],
        this.dragStart[1],
        pt[0],
        pt[1],
      ]);
      this.previewEl.style.left = `${(x0 * 100).toFixed(3)}%`;
      this.previewEl.style.top = `${(y0 * 100).toFixed(3)}%`;
      this.previewEl.style.width = `${((x1 - x0) * 100).toFixed(3)}%`;
      this.previewEl.style.height = `${((y1 - y0) * 100).toFixed(3)}%`;
    });

    const finish = (ev: PointerEvent) => {
      if (!this.dragStart || !this.context) return;
      const pt = CoordinateMapper.clientPointToNorm(
        ev.clientX,
        ev.clientY,
        container.getBoundingClientRect(),
      );
      const rect = CoordinateMapper.clampNormRect([
        this.dragStart[0],
        this.dragStart[1],
        pt[0],
        pt[1],
      ]);
      this.previewEl?.remove();
      this.previewEl = null;
      this.dragStart = null;
      if (rect[2] - rect[0] >= 0.015 && rect[3] - rect[1] >= 0.01) {
        this.options.onRedactionCreate?.(this.context.pageNumber, rect);
      }
    };

    container.addEventListener('pointerup', finish);
    container.addEventListener('pointercancel', finish);
  }

  private render(): void {
    if (!this.containerEl || !this.context) return;
    const isDrawing = Boolean(this.options.drawing);
    this.containerEl.style.pointerEvents = isDrawing ? 'auto' : 'none';
    this.containerEl.style.touchAction = isDrawing ? 'none' : 'auto';
    this.containerEl.style.cursor = isDrawing ? 'crosshair' : 'default';

    this.containerEl.innerHTML = '';
    const { pageNumber } = this.context;

    for (const item of this.options.redactions) {
      if (item.page !== pageNumber) continue;
      const fill = item.color ?? '#0f172a';
      const confirmed = Boolean(item.confirmed);

      for (const nr of item.rects) {
        const [x0, y0, x1, y1] = CoordinateMapper.clampNormRect(nr);
        const el = document.createElement('div');
        el.classList.add('cr-pdf-redaction-box');
        if (confirmed) el.classList.add('is-confirmed');
        el.dataset.redactionId = item.id;
        el.setAttribute('role', 'button');
        el.setAttribute('tabindex', '0');
        el.setAttribute(
          'aria-label',
          item.reason ? `Redaction (${item.reason})` : 'Redaction region',
        );
        if (item.reason) el.title = item.reason;

        Object.assign(el.style, {
          position: 'absolute',
          left: `${(x0 * 100).toFixed(3)}%`,
          top: `${(y0 * 100).toFixed(3)}%`,
          width: `${Math.max(0.2, (x1 - x0) * 100).toFixed(3)}%`,
          height: `${Math.max(0.2, (y1 - y0) * 100).toFixed(3)}%`,
          pointerEvents: isDrawing ? 'none' : 'auto',
          cursor: 'pointer',
          background: confirmed ? fill : 'rgba(15, 23, 42, 0.72)',
          border: confirmed ? 'none' : '1.5px dashed #ef4444',
          color: '#f8fafc',
          fontSize: '10px',
          fontWeight: '600',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          userSelect: 'none',
        });

        if (item.reason) {
          el.textContent = item.reason;
        }

        const trigger = (ev: Event) => {
          ev.stopPropagation();
          this.options.onRedactionClick?.(item);
        };
        el.addEventListener('click', trigger);
        el.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            trigger(ev);
          }
        });

        this.containerEl.appendChild(el);
      }
    }
  }
}
