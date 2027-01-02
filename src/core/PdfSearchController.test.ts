import { describe, expect, it, vi } from 'vitest';
import {
  foldDiacritics,
  PdfSearchController,
  type PdfSearchDataSource,
  type SearchablePage,
} from './PdfSearchController.js';

function makeSource(pages: SearchablePage[]): PdfSearchDataSource & { calls: number[] } {
  const calls: number[] = [];
  return {
    calls,
    numPages: pages.length,
    async getPageText(pageNumber: number) {
      calls.push(pageNumber);
      return pages[pageNumber - 1];
    },
  };
}

describe('foldDiacritics', () => {
  it('strips Vietnamese combining marks and folds đ/Đ', () => {
    expect(foldDiacritics('Đọc tài liệu tiếng Việt')).toBe('Doc tai lieu tieng Viet');
    expect(foldDiacritics('đường dẫn hệ thống')).toBe('duong dan he thong');
    expect(foldDiacritics('café naïve résumé')).toBe('cafe naive resume');
  });
});

describe('PdfSearchController', () => {
  const samplePages: SearchablePage[] = [
    {
      page: 1,
      width: 600,
      height: 800,
      items: [
        { str: 'Hệ thống đọc tài liệu', transform: [1, 0, 0, 1, 60, 700], width: 240, height: 16 },
        { str: 'hỗ trợ tiếng Việt không dấu.', transform: [1, 0, 0, 1, 60, 670], width: 260, height: 16 },
      ],
    },
    {
      page: 2,
      width: 600,
      height: 800,
      items: [
        { str: 'Zero-drift overlays on PDF page 2.', normRect: [0.1, 0.2, 0.6, 0.24] },
        { str: 'Semantic highlights and annotations.', normRect: [0.1, 0.3, 0.65, 0.34] },
      ],
    },
  ];

  it('matches accented Vietnamese text with ASCII queries and caches extracted pages', async () => {
    const src = makeSource(samplePages);
    const controller = new PdfSearchController(src);
    const progress = vi.fn();

    const matches = await controller.search('doc tai lieu', { onProgress: progress });
    expect(matches).toHaveLength(1);
    expect(matches[0].page).toBe(1);
    expect(matches[0].text).toBe('đọc tài liệu');
    expect(matches[0].rects).toHaveLength(1);
    expect(matches[0].rects[0][0]).toBeCloseTo(0.1, 3);
    expect(progress).toHaveBeenCalledTimes(2);
    expect(src.calls).toEqual([1, 2]);

    // Second search reuses cached page text without calling getPageText again
    const second = await controller.search('tieng viet');
    expect(second).toHaveLength(1);
    expect(src.calls).toEqual([1, 2]);
  });

  it('supports regex, case sensitivity, and fuzzy fallback', async () => {
    const controller = new PdfSearchController(makeSource(samplePages));

    const regexHits = await controller.search('page \\d+', { regex: true });
    expect(regexHits).toHaveLength(1);
    expect(regexHits[0].page).toBe(2);

    const caseMiss = await controller.search('semantic', { caseSensitive: true });
    expect(caseMiss).toHaveLength(0);

    const fuzzyHits = await controller.search('semantc', { fuzzy: true, maxDistance: 1 });
    expect(fuzzyHits).toHaveLength(1);
    expect(fuzzyHits[0].text.toLowerCase()).toBe('semantic');
  });

  it('cycles matches with nextMatch/prevMatch and builds SearchHighlightTarget', async () => {
    const controller = new PdfSearchController(makeSource(samplePages));
    const matches = await controller.search('a', { ignoreDiacritics: true });
    expect(matches.length).toBeGreaterThan(2);
    expect(controller.currentIndex).toBe(0);

    const prev = controller.prevMatch();
    expect(prev?.id).toBe(matches[matches.length - 1].id);

    const next = controller.nextMatch();
    expect(next?.id).toBe(matches[0].id);

    const target = controller.toSearchHighlightTarget();
    expect(target?.page).toBe(matches[0].page);
    expect(target?.blockNormRect).toBeDefined();

    controller.reset();
    expect(controller.matches).toHaveLength(0);
    expect(controller.currentMatch).toBeNull();
  });

  it('respects maxResults and empty query', async () => {
    const controller = new PdfSearchController(makeSource(samplePages));
    expect(await controller.search('   ')).toEqual([]);

    const capped = await controller.search('a', { maxResults: 2 });
    expect(capped).toHaveLength(2);
  });

  it('supports indexAllPages, yieldEveryPages, and safe useWorker fallback in Node/SSR', async () => {
    const src = makeSource(samplePages);
    const controller = new PdfSearchController(src);
    const progress = vi.fn();

    const count = await controller.indexAllPages(progress, 1);
    expect(count).toBe(2);
    expect(progress).toHaveBeenCalledTimes(2);
    expect(src.calls).toEqual([1, 2]);

    // useWorker gracefully falls back to main thread when Worker is unavailable in Node
    const hits = await controller.search('zero-drift', { useWorker: true, yieldEveryPages: 1 });
    expect(hits).toHaveLength(1);
    expect(hits[0].page).toBe(2);
    expect(src.calls).toEqual([1, 2]); // cache reused
  });
});
