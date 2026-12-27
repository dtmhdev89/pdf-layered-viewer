import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import type { OcgLayerInfo, PdfOutlineNode } from '../types.js';

export interface PageDimensionInfo {
  page: number;
  width: number;
  height: number;
}

export interface LoadDocumentOptions {
  /** Binary PDF bytes. Takes precedence over `url` when both are provided. */
  data?: Uint8Array | ArrayBuffer;
  /** URL of the PDF file. */
  url?: string;
  /** Explicit URL to `pdf.worker.min.mjs`. */
  workerSrc?: string;
  /** Password for encrypted PDFs. */
  password?: string;
  /** Callback invoked when pdfjs-dist needs a password (or retries an incorrect password). */
  onPassword?: (updatePassword: (password: string) => void, reason: number) => void;
  /** Optional CMap directory URL for CJK / non-Latin PDF fonts. */
  cMapUrl?: string;
  /** Whether CMap files are packed (`.bcmap`). @default true when `cMapUrl` is set */
  cMapPacked?: boolean;
  /** Optional standard font data directory URL for pdfjs-dist. */
  standardFontDataUrl?: string;
  /** Custom HTTP headers sent when fetching `url`. */
  httpHeaders?: Record<string, string>;
  /** Include cookies/credentials when fetching `url` cross-origin. */
  withCredentials?: boolean;
  /** Download progress callback for remote PDFs. */
  onProgress?: (progress: { loaded: number; total: number }) => void;
}

/**
 * Facade over `pdfjs-dist` PDFDocumentProxy.
 * Exposes OCG layers (`getOptionalContentConfig`), page count, page dimensions,
 * document outline, and safe lifecycle cleanup.
 */
export class LayeredPdfDocument {
  readonly doc: PDFDocumentProxy;
  private optionalContentConfig: Awaited<
    ReturnType<PDFDocumentProxy['getOptionalContentConfig']>
  > | null = null;

  private constructor(doc: PDFDocumentProxy) {
    this.doc = doc;
  }

  static async load(options: LoadDocumentOptions): Promise<LayeredPdfDocument> {
    if (options.workerSrc) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = options.workerSrc;
    } else if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
        'pdfjs-dist/build/pdf.worker.min.mjs',
        import.meta.url,
      ).toString();
    }

    const params: Record<string, unknown> = options.data
      ? { data: options.data }
      : { url: options.url };

    if (options.password !== undefined) params.password = options.password;
    if (options.cMapUrl) {
      params.cMapUrl = options.cMapUrl;
      params.cMapPacked = options.cMapPacked ?? true;
    }
    if (options.standardFontDataUrl) params.standardFontDataUrl = options.standardFontDataUrl;
    if (options.httpHeaders) params.httpHeaders = options.httpHeaders;
    if (options.withCredentials !== undefined) params.withCredentials = options.withCredentials;

    const loadingTask = pdfjsLib.getDocument(params);
    if (options.onPassword) loadingTask.onPassword = options.onPassword;
    if (options.onProgress) loadingTask.onProgress = options.onProgress;

    const doc = await loadingTask.promise;
    const instance = new LayeredPdfDocument(doc);
    instance.optionalContentConfig = await doc.getOptionalContentConfig().catch(() => null);
    return instance;
  }

  get numPages(): number {
    return this.doc.numPages;
  }

  async getPage(pageNumber: number): Promise<PDFPageProxy> {
    return this.doc.getPage(pageNumber);
  }

  /**
   * Reads intrinsic display dimensions (`scale: 1`, respecting each page's rotation)
   * for all pages so virtualized viewers avoid scroll jumps on A4, landscape, or mixed PDFs.
   */
  async getPageDimensions(): Promise<PageDimensionInfo[]> {
    const dims: PageDimensionInfo[] = [];
    for (let p = 1; p <= this.doc.numPages; p++) {
      const page = await this.doc.getPage(p);
      const vp = page.getViewport({ scale: 1 });
      dims.push({ page: p, width: vp.width, height: vp.height });
    }
    return dims;
  }

  getOcgLayers(): OcgLayerInfo[] {
    if (!this.optionalContentConfig) return [];
    const groups = this.optionalContentConfig.getGroups() as Record<
      string,
      { name?: string; visible?: boolean }
    > | null;
    if (!groups) return [];
    return Object.entries(groups).map(([id, group]) => ({
      id,
      name: group.name ?? id,
      visible: Boolean(group.visible),
    }));
  }

  getOptionalContentConfigPromise(hiddenOcgIds: Iterable<string>): Promise<unknown> | undefined {
    if (!this.optionalContentConfig) return undefined;
    const hiddenSet = hiddenOcgIds instanceof Set ? hiddenOcgIds : new Set(hiddenOcgIds);
    const groups = this.optionalContentConfig.getGroups() as Record<
      string,
      { name?: string; visible?: boolean }
    > | null;
    if (groups) {
      for (const [id, group] of Object.entries(groups)) {
        group.visible = !hiddenSet.has(id);
      }
    }
    return Promise.resolve(this.optionalContentConfig);
  }

  async destroy(): Promise<void> {
    await this.doc.destroy();
  }

  async getOutline(): Promise<PdfOutlineNode[]> {
    const rawOutline = await this.doc.getOutline().catch(() => null);
    if (!rawOutline || rawOutline.length === 0) return [];
    const nodes: PdfOutlineNode[] = [];

    const walk = async (items: typeof rawOutline, level: number) => {
      for (const item of items) {
        let pageNum: number | null = null;
        try {
          let dest = item.dest;
          if (typeof dest === 'string') {
            dest = await this.doc.getDestination(dest);
          }
          if (Array.isArray(dest) && dest[0]) {
            const pageIdx = await this.doc.getPageIndex(dest[0] as never);
            pageNum = pageIdx + 1;
          }
        } catch {
          pageNum = null;
        }
        if (pageNum !== null) {
          nodes.push({ title: item.title, level, page: pageNum });
        }
        if (item.items && item.items.length > 0) {
          await walk(item.items, level + 1);
        }
      }
    };

    await walk(rawOutline, 1);
    return nodes;
  }
}
