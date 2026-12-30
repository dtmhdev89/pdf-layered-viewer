export interface MinimapMarker {
  /** 1-indexed PDF page number. */
  page: number;
  /** Optional vertical position `[0..1]` within the page. @default 0.5 */
  y?: number;
  /** Marker category for default color coding. */
  kind: 'highlight' | 'note' | 'search' | 'redaction' | 'stamp';
}

export interface MinimapOptions {
  /** Total number of pages in the PDF document. */
  numPages: number;
  /** Currently active 1-indexed page. @default 1 */
  activePage?: number;
  /** Annotation and search markers distributed across the document. */
  markers?: MinimapMarker[];
  /** Called when the user clicks or scrubs to a page on the minimap. */
  onJumpToPage?: (page: number) => void;
  /** Accessible label for the minimap navigation landmark. @default 'Document annotation minimap' */
  ariaLabel?: string;
}

export interface MinimapController {
  /** Updates the currently highlighted page indicator. */
  setActivePage(page: number): void;
  /** Updates markers (highlights, notes, search hits, redactions, stamps). */
  setMarkers(markers: MinimapMarker[]): void;
  /** Updates total page count and re-renders. */
  setNumPages(numPages: number): void;
  /** Removes DOM nodes and listeners. */
  destroy(): void;
}

const MARKER_COLORS: Record<MinimapMarker['kind'], string> = {
  highlight: '#f59e0b',
  note: '#eab308',
  search: '#f97316',
  redaction: '#0f172a',
  stamp: '#dc2626',
};

/**
 * Computes normalized vertical position `[0..1]` along the full document minimap.
 */
export function computeMinimapRatio(page: number, numPages: number, y = 0.5): number {
  const safeTotal = Math.max(1, numPages);
  const clampedPage = Math.max(1, Math.min(safeTotal, page));
  const clampedY = Math.max(0, Math.min(1, y));
  return (clampedPage - 1 + clampedY) / safeTotal;
}

/**
 * Mounts a lightweight document-wide density minimap rail (exported from
 * `pdf-layered-viewer/plugins`) showing highlights, sticky notes, search hits,
 * redactions, and stamps across long PDFs.
 *
 * @example
 * ```ts
 * import { createMinimap } from 'pdf-layered-viewer/plugins';
 * const minimap = createMinimap(railEl, {
 *   numPages: 120,
 *   activePage: 12,
 *   markers: [{ page: 42, kind: 'search' }],
 *   onJumpToPage: (p) => viewer.goToPage(p),
 * });
 * ```
 */
export function createMinimap(
  container: HTMLElement,
  options: MinimapOptions,
): MinimapController {
  let numPages = Math.max(1, options.numPages);
  let activePage = Math.max(1, Math.min(numPages, options.activePage ?? 1));
  let markers: MinimapMarker[] = options.markers ?? [];

  const root = document.createElement('div');
  root.classList.add('cr-pdf-minimap');
  root.setAttribute('role', 'navigation');
  root.setAttribute('aria-label', options.ariaLabel ?? 'Document annotation minimap');

  const viewportIndicator = document.createElement('div');
  viewportIndicator.classList.add('cr-pdf-minimap-viewport');
  root.appendChild(viewportIndicator);

  const markersHost = document.createElement('div');
  markersHost.classList.add('cr-pdf-minimap-markers');
  root.appendChild(markersHost);

  const renderViewport = () => {
    const heightPct = Math.max(2, 100 / numPages);
    const topPct = Math.min(100 - heightPct, ((activePage - 1) / numPages) * 100);
    viewportIndicator.style.top = `${topPct.toFixed(3)}%`;
    viewportIndicator.style.height = `${heightPct.toFixed(3)}%`;
  };

  const renderMarkers = () => {
    markersHost.innerHTML = '';
    for (const marker of markers) {
      if (marker.page < 1 || marker.page > numPages) continue;
      const dot = document.createElement('span');
      dot.classList.add('cr-pdf-minimap-marker', `is-${marker.kind}`);
      const ratio = computeMinimapRatio(marker.page, numPages, marker.y ?? 0.5);
      dot.style.top = `${(ratio * 100).toFixed(3)}%`;
      dot.style.background = MARKER_COLORS[marker.kind];
      dot.title = `${marker.kind} — Page ${marker.page}`;
      markersHost.appendChild(dot);
    }
  };

  const jumpFromClientY = (clientY: number) => {
    const rect = root.getBoundingClientRect();
    if (rect.height <= 0) return;
    const ratio = Math.max(0, Math.min(0.9999, (clientY - rect.top) / rect.height));
    const page = Math.max(1, Math.min(numPages, Math.floor(ratio * numPages) + 1));
    if (page !== activePage) {
      activePage = page;
      renderViewport();
    }
    options.onJumpToPage?.(page);
  };

  const onClick = (ev: MouseEvent) => {
    jumpFromClientY(ev.clientY);
  };

  root.addEventListener('click', onClick);
  container.appendChild(root);
  renderViewport();
  renderMarkers();

  return {
    setActivePage(page: number) {
      activePage = Math.max(1, Math.min(numPages, page));
      renderViewport();
    },
    setMarkers(next: MinimapMarker[]) {
      markers = next;
      renderMarkers();
    },
    setNumPages(next: number) {
      numPages = Math.max(1, next);
      activePage = Math.max(1, Math.min(numPages, activePage));
      renderViewport();
      renderMarkers();
    },
    destroy() {
      root.removeEventListener('click', onClick);
      root.remove();
    },
  };
}
