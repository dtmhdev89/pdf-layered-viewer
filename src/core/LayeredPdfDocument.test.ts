import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getDocument: vi.fn(),
  GlobalWorkerOptions: { workerSrc: '' },
}));

vi.mock('pdfjs-dist', () => ({
  getDocument: mocks.getDocument,
  GlobalWorkerOptions: mocks.GlobalWorkerOptions,
}));

import { LayeredPdfDocument } from './LayeredPdfDocument.js';

function createMockProxy(overrides: Record<string, unknown> = {}) {
  const groups: Record<string, { name?: string; visible?: boolean }> = {
    layer1: { name: 'Annotations', visible: true },
    layer2: { visible: false },
  };
  return {
    numPages: 5,
    getPage: vi.fn(async (n: number) => ({ pageNumber: n })),
    getOptionalContentConfig: vi.fn(async () => ({
      getGroups: () => groups,
    })),
    getOutline: vi.fn(async () => []),
    getDestination: vi.fn(async () => null),
    getPageIndex: vi.fn(async () => 0),
    destroy: vi.fn(async () => undefined),
    _groups: groups,
    ...overrides,
  };
}

describe('LayeredPdfDocument', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.GlobalWorkerOptions.workerSrc = '';
  });

  it('loads PDF from binary data with explicit workerSrc and exposes page access', async () => {
    const proxy = createMockProxy();
    mocks.getDocument.mockReturnValue({ promise: Promise.resolve(proxy) });

    const bytes = new Uint8Array([1, 2, 3]);
    const doc = await LayeredPdfDocument.load({
      data: bytes,
      workerSrc: '/custom/pdf.worker.min.mjs',
    });

    expect(mocks.GlobalWorkerOptions.workerSrc).toBe('/custom/pdf.worker.min.mjs');
    expect(mocks.getDocument).toHaveBeenCalledWith({ data: bytes });
    expect(doc.numPages).toBe(5);
    expect(await doc.getPage(2)).toEqual({ pageNumber: 2 });

    await doc.destroy();
    expect(proxy.destroy).toHaveBeenCalledOnce();
  });

  it('loads PDF from URL and sets default workerSrc when none is configured', async () => {
    const proxy = createMockProxy();
    mocks.getDocument.mockReturnValue({ promise: Promise.resolve(proxy) });

    await LayeredPdfDocument.load({ url: '/sample.pdf' });

    expect(mocks.getDocument).toHaveBeenCalledWith({ url: '/sample.pdf' });
    expect(mocks.GlobalWorkerOptions.workerSrc).toContain('pdf.worker.min.mjs');
  });

  it('extracts OCG layers and toggles visibility via hiddenOcgIds', async () => {
    const proxy = createMockProxy();
    mocks.getDocument.mockReturnValue({ promise: Promise.resolve(proxy) });

    const doc = await LayeredPdfDocument.load({ url: '/ocg.pdf' });
    expect(doc.getOcgLayers()).toEqual([
      { id: 'layer1', name: 'Annotations', visible: true },
      { id: 'layer2', name: 'layer2', visible: false },
    ]);

    const config = (await doc.getOptionalContentConfigPromise(
      new Set(['layer1']),
    )) as { getGroups: () => Record<string, { visible?: boolean }> };
    expect(config.getGroups().layer1.visible).toBe(false);
    expect(config.getGroups().layer2.visible).toBe(true);

    // Also supports plain Iterable<string> such as string[]
    const configFromArray = (await doc.getOptionalContentConfigPromise([
      'layer2',
    ])) as { getGroups: () => Record<string, { visible?: boolean }> };
    expect(configFromArray.getGroups().layer1.visible).toBe(true);
    expect(configFromArray.getGroups().layer2.visible).toBe(false);
  });

  it('returns empty OCG list and undefined promise when OCG config is unavailable', async () => {
    const proxy = createMockProxy({
      getOptionalContentConfig: vi.fn(async () => {
        throw new Error('no OCG');
      }),
    });
    mocks.getDocument.mockReturnValue({ promise: Promise.resolve(proxy) });

    const doc = await LayeredPdfDocument.load({ url: '/plain.pdf' });
    expect(doc.getOcgLayers()).toEqual([]);
    expect(doc.getOptionalContentConfigPromise(new Set(['layer1']))).toBeUndefined();
  });

  it('walks nested PDF outlines, resolves string destinations, and skips broken entries', async () => {
    const refIntro = { num: 1 };
    const refSub = { num: 2 };
    const proxy = createMockProxy({
      getOutline: vi.fn(async () => [
        {
          title: 'Chapter 1',
          dest: [refIntro],
          items: [
            { title: 'Section 1.1', dest: 'named-sec-1-1', items: [] },
            { title: 'Broken Entry', dest: 'missing-dest', items: [] },
          ],
        },
        {
          title: 'Throwing Entry',
          dest: [{ num: 99 }],
          items: [],
        },
      ]),
      getDestination: vi.fn(async (name: string) =>
        name === 'named-sec-1-1' ? [refSub] : null,
      ),
      getPageIndex: vi.fn(async (ref: { num: number }) => {
        if (ref === refIntro) return 0;
        if (ref === refSub) return 3;
        throw new Error('invalid ref');
      }),
    });
    mocks.getDocument.mockReturnValue({ promise: Promise.resolve(proxy) });

    const doc = await LayeredPdfDocument.load({ url: '/book.pdf' });
    expect(await doc.getOutline()).toEqual([
      { title: 'Chapter 1', level: 1, page: 1 },
      { title: 'Section 1.1', level: 2, page: 4 },
    ]);
  });

  it('returns empty outline array when getOutline fails or is null', async () => {
    const proxy = createMockProxy({
      getOutline: vi.fn(async () => {
        throw new Error('no outline');
      }),
    });
    mocks.getDocument.mockReturnValue({ promise: Promise.resolve(proxy) });

    const doc = await LayeredPdfDocument.load({ url: '/no-toc.pdf' });
    expect(await doc.getOutline()).toEqual([]);
  });

  it('forwards advanced load options and callbacks to pdfjs-dist getDocument', async () => {
    const proxy = createMockProxy();
    const loadingTask: Record<string, unknown> = { promise: Promise.resolve(proxy) };
    mocks.getDocument.mockReturnValue(loadingTask);

    const onPassword = vi.fn();
    const onProgress = vi.fn();

    await LayeredPdfDocument.load({
      url: '/protected.pdf',
      password: 'secret',
      cMapUrl: '/cmaps/',
      standardFontDataUrl: '/standard_fonts/',
      httpHeaders: { Authorization: 'Bearer token' },
      withCredentials: true,
      onPassword,
      onProgress,
    });

    expect(mocks.getDocument).toHaveBeenCalledWith({
      url: '/protected.pdf',
      password: 'secret',
      cMapUrl: '/cmaps/',
      cMapPacked: true,
      standardFontDataUrl: '/standard_fonts/',
      httpHeaders: { Authorization: 'Bearer token' },
      withCredentials: true,
    });
    expect(loadingTask.onPassword).toBe(onPassword);
    expect(loadingTask.onProgress).toBe(onProgress);
  });

  it('reads intrinsic per-page display dimensions via getPageDimensions()', async () => {
    const proxy = createMockProxy({
      numPages: 2,
      getPage: vi.fn(async (n: number) => ({
        getViewport: () => (n === 1 ? { width: 595, height: 842 } : { width: 842, height: 595 }),
      })),
    });
    mocks.getDocument.mockReturnValue({ promise: Promise.resolve(proxy) });

    const doc = await LayeredPdfDocument.load({ url: '/mixed.pdf' });
    expect(await doc.getPageDimensions()).toEqual([
      { page: 1, width: 595, height: 842 },
      { page: 2, width: 842, height: 595 },
    ]);
  });

  it('preserves existing GlobalWorkerOptions.workerSrc when workerSrc option is omitted', async () => {
    mocks.GlobalWorkerOptions.workerSrc = '/preconfigured/worker.mjs';
    const proxy = createMockProxy();
    mocks.getDocument.mockReturnValue({ promise: Promise.resolve(proxy) });

    await LayeredPdfDocument.load({ url: '/doc.pdf' });
    expect(mocks.GlobalWorkerOptions.workerSrc).toBe('/preconfigured/worker.mjs');
  });

  it('handles null OCG groups and null outline safely (pdfjs-dist v6 resilience)', async () => {
    const proxy = createMockProxy({
      getOptionalContentConfig: vi.fn(async () => ({ getGroups: () => null })),
      getOutline: vi.fn(async () => null),
    });
    mocks.getDocument.mockReturnValue({ promise: Promise.resolve(proxy) });

    const doc = await LayeredPdfDocument.load({ url: '/minimal.pdf' });
    expect(doc.getOcgLayers()).toEqual([]);
    expect(await doc.getOutline()).toEqual([]);
    expect(await doc.getOptionalContentConfigPromise(['x'])).toBeDefined();
  });
});
