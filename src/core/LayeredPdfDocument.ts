import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import type { OcgLayerInfo, PdfOutlineNode } from '../types.js';

export interface LoadDocumentOptions {
  data?: Uint8Array | ArrayBuffer;
  url?: string;
  workerSrc?: string;
}

/**
 * Facade over `pdfjs-dist` PDFDocumentProxy.
 * Exposes OCG layers (`getOptionalContentConfig`), page count, and safe lifecycle cleanup.
 */
export class LayeredPdfDocument {
  readonly doc: PDFDocumentProxy;
  private optionalContentConfig: Awaited<ReturnType<PDFDocumentProxy['getOptionalContentConfig']>> | null = null;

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

    const loadingTask = pdfjsLib.getDocument(
      options.data ? { data: options.data } : { url: options.url },
    );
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
