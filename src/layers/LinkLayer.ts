import type { LayerPlugin, PageLayerContext } from '../types.js';

export interface PdfLinkAnnotation {
  subtype?: string;
  rect?: [number, number, number, number];
  url?: string;
  unsafeUrl?: string;
  dest?: string | unknown[];
}

export interface LinkLayerOptions {
  /** Provides display-space PDF link annotations for a page (e.g. from `page.getAnnotations()`). */
  getLinks: (pageNumber: number) => Promise<Array<{
    /** Normalized `[x0, y0, x1, y1]` display rect in `[0..1]` space. */
    rect: [number, number, number, number];
    /** Optional safe external URL. */
    url?: string;
    /** Optional resolved 1-indexed destination page for internal links. */
    destPage?: number;
  }>>;
  /** Called when a user clicks an internal link pointing to another PDF page. */
  onNavigatePage?: (pageNumber: number) => void;
  /** Called when a user clicks an external link (defaults to opening in a new tab). */
  onOpenExternalUrl?: (url: string) => void;
}

/**
 * Validates that an external link uses a safe protocol (`http:`, `https:`, or `mailto:`).
 * Blocks `javascript:`, `data:`, `vbscript:`, and malformed URLs.
 */
export function isSafeExternalUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:';
  } catch {
    return false;
  }
}

/**
 * Optional standalone `LayerPlugin` that renders clickable internal PDF links
 * (table of contents, footnotes, cross-references) and safe external URLs as an
 * isolated sibling overlay (`z-index: 4`) without modifying `.textLayer`.
 */
export class LinkLayer implements LayerPlugin {
  readonly id = 'pdf-link-layer';
  private containerEl: HTMLDivElement | null = null;
  private context: PageLayerContext | null = null;
  private options: LinkLayerOptions;
  private renderToken = 0;

  constructor(options: LinkLayerOptions) {
    this.options = options;
  }

  mount(context: PageLayerContext): void {
    this.context = context;
    const div = document.createElement('div');
    div.classList.add('cr-pdf-link-layer');
    Object.assign(div.style, {
      position: 'absolute',
      inset: '0',
      width: '100%',
      height: '100%',
      zIndex: '4',
      pointerEvents: 'none',
    });
    context.pageElement.appendChild(div);
    this.containerEl = div;
    void this.render();
  }

  update(context: PageLayerContext): void {
    this.context = context;
    void this.render();
  }

  unmount(): void {
    this.renderToken += 1;
    this.containerEl?.remove();
    this.containerEl = null;
    this.context = null;
  }

  private async render(): Promise<void> {
    if (!this.containerEl || !this.context) return;
    const token = ++this.renderToken;
    const links = await this.options.getLinks(this.context.pageNumber);
    if (token !== this.renderToken || !this.containerEl) return;

    this.containerEl.innerHTML = '';
    for (const link of links) {
      const [x0, y0, x1, y1] = link.rect;
      const safeUrl = link.url && isSafeExternalUrl(link.url) ? link.url : undefined;
      if (!safeUrl && !link.destPage) continue;

      const anchor = document.createElement('a');
      anchor.setAttribute('aria-label', safeUrl ? `Open link ${safeUrl}` : `Go to page ${link.destPage}`);
      Object.assign(anchor.style, {
        position: 'absolute',
        left: `${(Math.max(0, Math.min(1, x0)) * 100).toFixed(3)}%`,
        top: `${(Math.max(0, Math.min(1, y0)) * 100).toFixed(3)}%`,
        width: `${(Math.max(0, Math.min(1, x1 - x0)) * 100).toFixed(3)}%`,
        height: `${(Math.max(0, Math.min(1, y1 - y0)) * 100).toFixed(3)}%`,
        pointerEvents: 'auto',
        cursor: 'pointer',
        display: 'block',
        borderRadius: '2px',
      });

      if (safeUrl) {
        anchor.href = safeUrl;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        if (this.options.onOpenExternalUrl) {
          anchor.addEventListener('click', (ev) => {
            ev.preventDefault();
            this.options.onOpenExternalUrl?.(safeUrl);
          });
        }
      } else if (link.destPage) {
        anchor.href = `#page=${link.destPage}`;
        anchor.addEventListener('click', (ev) => {
          ev.preventDefault();
          this.options.onNavigatePage?.(link.destPage!);
        });
      }

      this.containerEl.appendChild(anchor);
    }
  }
}
