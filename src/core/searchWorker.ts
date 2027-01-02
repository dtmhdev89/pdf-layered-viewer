import type { NormRect } from '../types.js';

export interface IndexedPagePayload {
  page: number;
  text: string;
  spans: Array<{ start: number; end: number; rect: NormRect | null }>;
}

export interface WorkerSearchRequest {
  pages: IndexedPagePayload[];
  query: string;
  regex: boolean;
  caseSensitive: boolean;
  ignoreDiacritics: boolean;
  fuzzy: boolean;
  maxDistance: number;
  maxResults: number;
}

export interface WorkerRawMatch {
  id: string;
  page: number;
  text: string;
  context: string;
  startOffset: number;
  endOffset: number;
  rects: NormRect[];
}

const WORKER_SCRIPT = `
function foldDiacritics(input) {
  return input
    .normalize('NFD')
    .replace(/[\\u0300-\\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}
function normalizeForSearch(input, ignoreDiacritics, caseSensitive) {
  let out = ignoreDiacritics ? foldDiacritics(input) : input;
  if (!caseSensitive) out = out.toLowerCase();
  return out;
}
function levenshtein(a, b, limit) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  const prev = new Array(b.length + 1);
  const curr = new Array(b.length + 1);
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
self.onmessage = function (ev) {
  try {
  const req = ev.data;
  const normQuery = normalizeForSearch(req.query, req.ignoreDiacritics, req.caseSensitive);
  let compiledRegex = null;
  if (req.regex) {
    const flags = req.caseSensitive ? 'g' : 'gi';
    compiledRegex = new RegExp(req.ignoreDiacritics ? foldDiacritics(req.query) : req.query, flags);
  }
  const results = [];
  for (const indexed of req.pages) {
    const haystack = normalizeForSearch(indexed.text, req.ignoreDiacritics, req.caseSensitive);
    const ranges = [];
    if (compiledRegex) {
      compiledRegex.lastIndex = 0;
      let m;
      while ((m = compiledRegex.exec(haystack)) !== null) {
        if (m[0].length === 0) { compiledRegex.lastIndex += 1; continue; }
        ranges.push({ start: m.index, end: m.index + m[0].length });
        if (results.length + ranges.length >= req.maxResults) break;
      }
    } else {
      let pos = 0;
      while (pos <= haystack.length - normQuery.length) {
        const hit = haystack.indexOf(normQuery, pos);
        if (hit < 0) break;
        ranges.push({ start: hit, end: hit + normQuery.length });
        pos = hit + Math.max(1, normQuery.length);
        if (results.length + ranges.length >= req.maxResults) break;
      }
      if (req.fuzzy && ranges.length === 0 && normQuery.length >= 3 && !normQuery.includes(' ')) {
        const wordRe = /[\\p{L}\\p{N}_-]+/gu;
        let wm;
        while ((wm = wordRe.exec(haystack)) !== null) {
          if (levenshtein(wm[0], normQuery, req.maxDistance) <= req.maxDistance) {
            ranges.push({ start: wm.index, end: wm.index + wm[0].length });
            if (results.length + ranges.length >= req.maxResults) break;
          }
        }
      }
    }
    for (let i = 0; i < ranges.length; i++) {
      const r = ranges[i];
      const ctxStart = Math.max(0, r.start - 28);
      const ctxEnd = Math.min(indexed.text.length, r.end + 28);
      const rects = [];
      for (const sp of indexed.spans) {
        if (sp.end <= r.start) continue;
        if (sp.start >= r.end) break;
        if (sp.rect) rects.push(sp.rect);
      }
      results.push({
        id: 'p' + indexed.page + '-m' + i + '-' + r.start,
        page: indexed.page,
        text: indexed.text.slice(r.start, r.end),
        context: indexed.text.slice(ctxStart, ctxEnd),
        startOffset: r.start,
        endOffset: r.end,
        rects,
      });
      if (results.length >= req.maxResults) break;
    }
    if (results.length >= req.maxResults) break;
  }
  self.postMessage({ ok: true, results });
  } catch (err) {
    self.postMessage({ ok: false, error: err && err.message ? err.message : String(err) });
  }
};
`;

/**
 * Checks whether inline Blob Web Workers are supported in the current runtime.
 */
export function canUseSearchWorker(): boolean {
  return (
    typeof Worker !== 'undefined' &&
    typeof Blob !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  );
}

/**
 * Executes text matching inside a disposable inline Web Worker (zero external
 * worker asset required). Automatically revokes the Blob URL and terminates
 * the worker once finished.
 */
export function runSearchInWorker(request: WorkerSearchRequest): Promise<WorkerRawMatch[]> {
  return new Promise((resolve, reject) => {
    const blob = new Blob([WORKER_SCRIPT], { type: 'application/javascript' });
    const workerUrl = URL.createObjectURL(blob);
    let worker: Worker;
    try {
      worker = new Worker(workerUrl);
    } catch (err) {
      URL.revokeObjectURL(workerUrl);
      reject(err instanceof Error ? err : new Error(String(err)));
      return;
    }

    const cleanup = () => {
      worker.terminate();
      URL.revokeObjectURL(workerUrl);
    };

    worker.onmessage = (ev: MessageEvent<{ ok: boolean; results?: WorkerRawMatch[]; error?: string }>) => {
      cleanup();
      if (ev.data?.ok && ev.data.results) {
        resolve(ev.data.results);
      } else {
        reject(new Error(ev.data?.error ?? 'Search worker failed'));
      }
    };
    worker.onerror = (err) => {
      cleanup();
      reject(new Error(err.message || 'Search worker crashed'));
    };

    worker.postMessage(request);
  });
}
