import { CoordinateMapper } from '../coordinates.js';
import type { NormRect, SearchHighlightTarget } from '../types.js';
import type { LayeredPdfDocument } from './LayeredPdfDocument.js';
import {
  canUseSearchWorker,
  runSearchInWorker,
  type IndexedPagePayload,
} from './searchWorker.js';

/** Minimal text item shape returned by `pdfjs-dist` `page.getTextContent()`. */
export interface SearchableTextItem {
  str: string;
  /** Optional normalized `[x0, y0, x1, y1]` rect (preferred when precomputed). */
  normRect?: NormRect;
  /** Optional `pdfjs-dist` transform `[a, b, c, d, tx, ty]` in unscaled PDF units. */
  transform?: number[];
  width?: number;
  height?: number;
}

export interface SearchablePage {
  page: number;
  /** Unscaled viewport width (PDF points at `scale: 1`). */
  width: number;
  /** Unscaled viewport height (PDF points at `scale: 1`). */
  height: number;
  items: SearchableTextItem[];
}

export interface PdfSearchOptions {
  /** Match using a regular expression pattern. @default false */
  regex?: boolean;
  /** Case-sensitive matching. @default false */
  caseSensitive?: boolean;
  /**
   * Ignore diacritics / tone marks (handles Vietnamese `đ`/`Đ` → `d`/`D`).
   * @default true
   */
  ignoreDiacritics?: boolean;
  /** Enable fuzzy word matching using edit distance when exact match is not required. @default false */
  fuzzy?: boolean;
  /** Maximum edit distance for fuzzy matches. @default 1 */
  maxDistance?: number;
  /** Maximum total matches returned across the document. @default 500 */
  maxResults?: number;
  /** Optional progress callback fired as pages are indexed. */
  onProgress?: (indexedPages: number, totalPages: number) => void;
  /**
   * Offloads text matching to a disposable inline Web Worker when supported by
   * the runtime (automatically falls back to the main thread in Node/SSR).
   * @default false
   */
  useWorker?: boolean;
  /**
   * Yields back to the browser event loop after every `N` pages when indexing
   * on the main thread to keep UI responsive on large PDFs.
   * @default 0 (no forced yield)
   */
  yieldEveryPages?: number;
}

export interface PdfSearchMatch {
  id: string;
  /** 1-indexed PDF page number. */
  page: number;
  /** Matched snippet from the page text. */
  text: string;
  /** Surrounding context snippet for search result lists. */
  context: string;
  /** Character start offset inside the flattened page string. */
  startOffset: number;
  /** Character end offset (exclusive) inside the flattened page string. */
  endOffset: number;
  /** Normalized `[x0, y0, x1, y1]` rects ready to draw on `SvgOverlayLayer`. */
  rects: NormRect[];
}

export interface PdfSearchDataSource {
  readonly numPages: number;
  getPageText(pageNumber: number): Promise<SearchablePage>;
}

/**
 * Strips Unicode combining marks and folds Vietnamese `đ`/`Đ` to `d`/`D`
 * so ASCII queries match accented Vietnamese text reliably.
 *
 * @example
 * ```ts
 * foldDiacritics('Đọc tài liệu tiếng Việt'); // 'Doc tai lieu tieng Viet'
 * ```
 */
export function foldDiacritics(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

function normalizeForSearch(
  input: string,
  ignoreDiacritics: boolean,
  caseSensitive: boolean,
): string {
  let out = ignoreDiacritics ? foldDiacritics(input) : input;
  if (!caseSensitive) out = out.toLowerCase();
  return out;
}

function levenshtein(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (curr[j] < rowMin) rowMin = curr[j];
    }
    if (rowMin > limit) return limit + 1;
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function itemToNormRect(
  item: SearchableTextItem,
  pageWidth: number,
  pageHeight: number,
): NormRect | null {
  if (item.normRect) return CoordinateMapper.clampNormRect(item.normRect);
  if (!item.transform || item.transform.length < 6 || pageWidth <= 0 || pageHeight <= 0) {
    return null;
  }
  const tx = item.transform[4] ?? 0;
  const ty = item.transform[5] ?? 0;
  const fontHeight =
    item.height && item.height > 0
      ? item.height
      : Math.hypot(item.transform[2] ?? 0, item.transform[3] ?? 0) || 10;
  const width = item.width && item.width > 0 ? item.width : Math.max(4, item.str.length * fontHeight * 0.5);

  const x0 = tx / pageWidth;
  const x1 = (tx + width) / pageWidth;
  const y0 = 1 - (ty + fontHeight) / pageHeight;
  const y1 = 1 - ty / pageHeight;
  return CoordinateMapper.clampNormRect([x0, y0, x1, y1]);
}

type IndexedPage = IndexedPagePayload;

/**
 * Framework-agnostic lazy full-text search engine for PDF documents.
 * Supports exact, regex, fuzzy, and Vietnamese diacritics-insensitive matching,
 * returning normalized `[0..1]` rectangles ready for `SvgOverlayLayer`.
 *
 * @example
 * ```ts
 * const search = PdfSearchController.fromDocument(layeredDoc);
 * const matches = await search.search('tai lieu'); // matches "tài liệu"
 * const target = search.toSearchHighlightTarget();
 * ```
 */
export class PdfSearchController {
  private source: PdfSearchDataSource;
  private cache = new Map<number, IndexedPage>();
  private _matches: PdfSearchMatch[] = [];
  private _currentIndex = -1;
  private _lastQuery = '';

  constructor(source: PdfSearchDataSource) {
    this.source = source;
  }

  /**
   * Adapts a `LayeredPdfDocument` into a lazy `PdfSearchController`.
   */
  static fromDocument(doc: LayeredPdfDocument): PdfSearchController {
    return new PdfSearchController({
      numPages: doc.numPages,
      async getPageText(pageNumber: number): Promise<SearchablePage> {
        const page = await doc.getPage(pageNumber);
        const vp = page.getViewport({ scale: 1 });
        const content = await page.getTextContent();
        const items: SearchableTextItem[] = [];
        for (const raw of content.items) {
          if (typeof raw === 'object' && raw !== null && 'str' in raw) {
            const t = raw as { str: string; transform?: number[]; width?: number; height?: number };
            items.push({
              str: t.str,
              transform: t.transform,
              width: t.width,
              height: t.height,
            });
          }
        }
        return { page: pageNumber, width: vp.width, height: vp.height, items };
      },
    });
  }

  get matches(): readonly PdfSearchMatch[] {
    return this._matches;
  }

  get currentIndex(): number {
    return this._currentIndex;
  }

  get currentMatch(): PdfSearchMatch | null {
    return this._currentIndex >= 0 && this._currentIndex < this._matches.length
      ? this._matches[this._currentIndex]
      : null;
  }

  /** Clears the cached per-page text index. */
  clearCache(): void {
    this.cache.clear();
  }

  /**
   * Pre-indexes all pages lazily into the in-memory cache so subsequent
   * searches (or Worker searches) execute instantaneously.
   */
  async indexAllPages(
    onProgress?: (indexedPages: number, totalPages: number) => void,
    yieldEveryPages = 0,
  ): Promise<number> {
    const total = this.source.numPages;
    for (let pageNum = 1; pageNum <= total; pageNum++) {
      await this.getIndexedPage(pageNum);
      onProgress?.(pageNum, total);
      if (yieldEveryPages > 0 && pageNum % yieldEveryPages === 0) {
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    return total;
  }

  /** Resets current search results and active match cursor. */
  reset(): void {
    this._matches = [];
    this._currentIndex = -1;
    this._lastQuery = '';
  }

  private async getIndexedPage(pageNumber: number): Promise<IndexedPage> {
    const existing = this.cache.get(pageNumber);
    if (existing) return existing;

    const raw = await this.source.getPageText(pageNumber);
    const parts: string[] = [];
    const spans: IndexedPage['spans'] = [];
    let cursor = 0;

    for (const item of raw.items) {
      if (!item.str) continue;
      if (cursor > 0 && !parts[parts.length - 1].endsWith(' ') && !item.str.startsWith(' ')) {
        parts.push(' ');
        cursor += 1;
      }
      const start = cursor;
      parts.push(item.str);
      cursor += item.str.length;
      spans.push({
        start,
        end: cursor,
        rect: itemToNormRect(item, raw.width, raw.height),
      });
    }

    const indexed: IndexedPage = { page: pageNumber, text: parts.join(''), spans };
    this.cache.set(pageNumber, indexed);
    return indexed;
  }

  /**
   * Executes a lazy search across all pages in the document.
   * Pages are extracted once and cached in memory.
   */
  async search(query: string, options: PdfSearchOptions = {}): Promise<PdfSearchMatch[]> {
    const trimmed = query.trim();
    this._lastQuery = trimmed;
    if (!trimmed) {
      this._matches = [];
      this._currentIndex = -1;
      return [];
    }

    const useRegex = options.regex ?? false;
    const caseSensitive = options.caseSensitive ?? false;
    const ignoreDiacritics = options.ignoreDiacritics ?? true;
    const fuzzy = options.fuzzy ?? false;
    const maxDistance = Math.max(1, options.maxDistance ?? 1);
    const maxResults = Math.max(1, options.maxResults ?? 500);
    const yieldEveryPages = Math.max(0, options.yieldEveryPages ?? 0);

    // Optional inline Web Worker path (browser only; falls back cleanly in Node/SSR)
    if (options.useWorker && canUseSearchWorker()) {
      await this.indexAllPages(options.onProgress, yieldEveryPages);
      const pages: IndexedPage[] = [];
      for (let pageNum = 1; pageNum <= this.source.numPages; pageNum++) {
        const cached = this.cache.get(pageNum);
        if (cached) pages.push(cached);
      }
      const workerResults = await runSearchInWorker({
        pages,
        query: trimmed,
        regex: useRegex,
        caseSensitive,
        ignoreDiacritics,
        fuzzy,
        maxDistance,
        maxResults,
      });
      this._matches = workerResults;
      this._currentIndex = workerResults.length > 0 ? 0 : -1;
      return workerResults;
    }

    const normQuery = normalizeForSearch(trimmed, ignoreDiacritics, caseSensitive);
    let compiledRegex: RegExp | null = null;
    if (useRegex) {
      const flags = caseSensitive ? 'g' : 'gi';
      compiledRegex = new RegExp(ignoreDiacritics ? foldDiacritics(trimmed) : trimmed, flags);
    }

    const results: PdfSearchMatch[] = [];
    const total = this.source.numPages;

    for (let pageNum = 1; pageNum <= total; pageNum++) {
      const indexed = await this.getIndexedPage(pageNum);
      options.onProgress?.(pageNum, total);
      if (yieldEveryPages > 0 && pageNum % yieldEveryPages === 0) {
        await new Promise((r) => setTimeout(r, 0));
      }

      const haystack = normalizeForSearch(indexed.text, ignoreDiacritics, caseSensitive);
      const ranges: Array<{ start: number; end: number }> = [];

      if (compiledRegex) {
        compiledRegex.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = compiledRegex.exec(haystack)) !== null) {
          if (m[0].length === 0) {
            compiledRegex.lastIndex += 1;
            continue;
          }
          ranges.push({ start: m.index, end: m.index + m[0].length });
          if (results.length + ranges.length >= maxResults) break;
        }
      } else {
        let pos = 0;
        while (pos <= haystack.length - normQuery.length) {
          const hit = haystack.indexOf(normQuery, pos);
          if (hit < 0) break;
          ranges.push({ start: hit, end: hit + normQuery.length });
          pos = hit + Math.max(1, normQuery.length);
          if (results.length + ranges.length >= maxResults) break;
        }

        if (fuzzy && ranges.length === 0 && normQuery.length >= 3 && !normQuery.includes(' ')) {
          const wordRe = /[\p{L}\p{N}_-]+/gu;
          let wm: RegExpExecArray | null;
          while ((wm = wordRe.exec(haystack)) !== null) {
            if (levenshtein(wm[0], normQuery, maxDistance) <= maxDistance) {
              ranges.push({ start: wm.index, end: wm.index + wm[0].length });
              if (results.length + ranges.length >= maxResults) break;
            }
          }
        }
      }

      for (let i = 0; i < ranges.length; i++) {
        const { start, end } = ranges[i];
        const ctxStart = Math.max(0, start - 28);
        const ctxEnd = Math.min(indexed.text.length, end + 28);
        const rects: NormRect[] = [];
        for (const sp of indexed.spans) {
          if (sp.end <= start) continue;
          if (sp.start >= end) break;
          if (sp.rect) rects.push(sp.rect);
        }
        results.push({
          id: `p${pageNum}-m${i}-${start}`,
          page: pageNum,
          text: indexed.text.slice(start, end),
          context: indexed.text.slice(ctxStart, ctxEnd),
          startOffset: start,
          endOffset: end,
          rects,
        });
        if (results.length >= maxResults) break;
      }

      if (results.length >= maxResults) break;
    }

    this._matches = results;
    this._currentIndex = results.length > 0 ? 0 : -1;
    return results;
  }

  /** Moves the active match cursor forward (wrapping around). */
  nextMatch(): PdfSearchMatch | null {
    if (this._matches.length === 0) return null;
    this._currentIndex = (this._currentIndex + 1) % this._matches.length;
    return this._matches[this._currentIndex];
  }

  /** Moves the active match cursor backward (wrapping around). */
  prevMatch(): PdfSearchMatch | null {
    if (this._matches.length === 0) return null;
    this._currentIndex = (this._currentIndex - 1 + this._matches.length) % this._matches.length;
    return this._matches[this._currentIndex];
  }

  /**
   * Converts the active (or provided) match into a `SearchHighlightTarget`
   * ready to pass to `<LayeredPdfViewer />`, `<ContinuousPdfViewer />`, or `SvgOverlayLayer`.
   */
  toSearchHighlightTarget(match?: PdfSearchMatch | null): SearchHighlightTarget | null {
    const target = match === undefined ? this.currentMatch : match;
    if (!target) return null;
    let blockNormRect: NormRect | undefined;
    if (target.rects.length > 0) {
      let x0 = Infinity;
      let y0 = Infinity;
      let x1 = -Infinity;
      let y1 = -Infinity;
      for (const r of target.rects) {
        if (r[0] < x0) x0 = r[0];
        if (r[1] < y0) y0 = r[1];
        if (r[2] > x1) x1 = r[2];
        if (r[3] > y1) y1 = r[3];
      }
      blockNormRect = CoordinateMapper.clampNormRect([x0, y0, x1, y1]);
    }
    return {
      page: target.page,
      query: target.text || this._lastQuery,
      ...(blockNormRect ? { blockNormRect } : {}),
    };
  }
}
