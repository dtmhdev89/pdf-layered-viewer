import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  textLayerInstances: [] as Array<{
    args: Record<string, unknown>;
    render: ReturnType<typeof vi.fn>;
    cancel: ReturnType<typeof vi.fn>;
  }>,
}));

vi.mock('pdfjs-dist', () => {
  class FakeTextLayer {
    args: Record<string, unknown>;
    render = vi.fn(async () => undefined);
    cancel = vi.fn();
    constructor(args: Record<string, unknown>) {
      this.args = args;
      mocks.textLayerInstances.push(this);
    }
  }
  return {
    TextLayer: FakeTextLayer,
    GlobalWorkerOptions: { workerSrc: '' },
    getDocument: vi.fn(),
  };
});

import type { LayerPlugin } from '../types.js';
import type { LayeredPdfDocument } from './LayeredPdfDocument.js';
import { LayeredPdfPageView } from './LayeredPdfPageView.js';
import { LruBitmapCache } from './LruBitmapCache.js';
import { createThumbnailView } from './thumbnails.js';

interface FakeEl {
  tagName: string;
  dataset: Record<string, string>;
  style: Record<string, string> & { setProperty: (k: string, v: string) => void; getPropertyValue: (k: string) => string };
  classList: { add: (c: string) => void; contains: (c: string) => boolean };
  attrs: Record<string, string>;
  children: FakeEl[];
  parent: FakeEl | null;
  width: number;
  height: number;
  innerHTML: string;
  title: string;
  setAttribute: (k: string, v: string) => void;
  appendChild: (child: FakeEl) => FakeEl;
  remove: () => void;
  addEventListener: () => void;
  getContext: () => { setTransform: ReturnType<typeof vi.fn>; drawImage: ReturnType<typeof vi.fn> };
}

function makeFakeEl(tagName: string): FakeEl {
  const classes = new Set<string>();
  const customProps = new Map<string, string>();
  const ctx = { setTransform: vi.fn(), drawImage: vi.fn() };
  const style = Object.assign({} as Record<string, string>, {
    setProperty(k: string, v: string) {
      customProps.set(k, v);
    },
    getPropertyValue(k: string) {
      return customProps.get(k) ?? '';
    },
  });
  let html = '';
  const el: FakeEl = {
    tagName,
    dataset: {},
    style,
    classList: {
      add: (c) => classes.add(c),
      contains: (c) => classes.has(c),
    },
    attrs: {},
    children: [],
    parent: null,
    width: 0,
    height: 0,
    get innerHTML() {
      return html;
    },
    set innerHTML(v: string) {
      html = v;
      if (v === '') el.children = [];
    },
    title: '',
    setAttribute(k, v) {
      el.attrs[k] = v;
    },
    appendChild(child) {
      child.parent = el;
      el.children.push(child);
      return child;
    },
    remove() {
      if (!el.parent) return;
      el.parent.children = el.parent.children.filter((c) => c !== el);
      el.parent = null;
    },
    addEventListener() {},
    getContext: () => ctx,
  };
  return el;
}

function makeMockDoc(pageOverrides: Record<string, unknown> = {}) {
  const renderCancel = vi.fn();
  const pageRender = vi.fn(() => ({ promise: Promise.resolve(), cancel: renderCancel }));
  const getTextContent = vi.fn(async () => ({ items: [] }));
  const getViewport = vi.fn(({ scale = 1, rotation = 0 }: { scale?: number; rotation?: number }) =>
    rotation === 90 || rotation === 270
      ? { width: 800 * scale, height: 600 * scale, scale, rotation }
      : { width: 600 * scale, height: 800 * scale, scale, rotation },
  );
  const page = { getViewport, render: pageRender, getTextContent, ...pageOverrides };
  const ocgPromise = Promise.resolve({ getGroups: () => ({}) });
  const doc = {
    numPages: 3,
    getPage: vi.fn(async () => page),
    getOptionalContentConfigPromise: vi.fn(() => ocgPromise),
  } as unknown as LayeredPdfDocument;
  return { doc, page, pageRender, renderCancel, getTextContent, getViewport, ocgPromise };
}

describe('LayeredPdfPageView & pdfjs-dist v1.0.0 contract guards', () => {
  const origDoc = globalThis.document;
  const origWin = globalThis.window;

  beforeEach(() => {
    mocks.textLayerInstances.length = 0;
    (globalThis as unknown as { document: unknown }).document = {
      createElement: (tag: string) => makeFakeEl(tag),
    };
    (globalThis as unknown as { window: unknown }).window = { devicePixelRatio: 2 };
  });

  afterEach(() => {
    (globalThis as unknown as { document: unknown }).document = origDoc;
    (globalThis as unknown as { window: unknown }).window = origWin;
  });

  it('calls page.render, syncs HiDPI canvas & scale var, renders TextLayer, and manages plugin lifecycle', async () => {
    const host = makeFakeEl('div');
    const plugin: LayerPlugin = {
      id: 'test-plugin',
      mount: vi.fn(),
      update: vi.fn(),
      unmount: vi.fn(),
    };
    const { doc, pageRender, renderCancel, ocgPromise } = makeMockDoc();
    const view = new LayeredPdfPageView(host as unknown as HTMLElement, [plugin]);

    await view.render(doc, { pageNumber: 1, scale: 1.5, rotation: 90, hiddenOcgIds: ['draft'] });

    // Viewport rotated 90°: width = 800 * 1.5 = 1200, height = 600 * 1.5 = 900
    expect(host.children).toHaveLength(1);
    const container = host.children[0];
    expect(container.style.width).toBe('1200px');
    expect(container.style.height).toBe('900px');
    expect(container.style.getPropertyValue('--scale-factor')).toBe('1.5');

    // HiDPI backing buffer (dpr = 2)
    const canvas = container.children[0];
    expect(canvas.width).toBe(2400);
    expect(canvas.height).toBe(1800);

    // page.render contract (in v1.0.0 pdfjs-dist@6, canvas property becomes required)
    expect(pageRender).toHaveBeenCalledOnce();
    const renderArg = pageRender.mock.calls[0][0] as Record<string, unknown>;
    expect(renderArg.canvasContext).toBeDefined();
    expect(renderArg.viewport).toMatchObject({ width: 1200, height: 900, rotation: 90 });
    expect(renderArg.optionalContentConfigPromise).toBe(ocgPromise);

    // TextLayer contract
    expect(mocks.textLayerInstances).toHaveLength(1);
    expect(mocks.textLayerInstances[0].render).toHaveBeenCalledOnce();
    expect(mocks.textLayerInstances[0].args.container).toBe(container.children[1]);

    // Plugin mount called on first render
    expect(plugin.mount).toHaveBeenCalledOnce();
    expect(plugin.update).not.toHaveBeenCalled();

    // Second render cancels previous tasks and calls plugin.update (not mount)
    await view.render(doc, { pageNumber: 2, scale: 1 });
    expect(renderCancel).toHaveBeenCalledOnce();
    expect(mocks.textLayerInstances[0].cancel).toHaveBeenCalledOnce();
    expect(plugin.mount).toHaveBeenCalledOnce();
    expect(plugin.update).toHaveBeenCalledOnce();

    // destroy() unmounts plugin and removes container
    view.destroy();
    expect(plugin.unmount).toHaveBeenCalledOnce();
    expect(host.children).toHaveLength(0);
  });

  it('swallows RenderingCancelledException without throwing or mounting plugins', async () => {
    const host = makeFakeEl('div');
    const plugin: LayerPlugin = {
      id: 'cancel-guard',
      mount: vi.fn(),
      update: vi.fn(),
      unmount: vi.fn(),
    };
    const cancelledErr = Object.assign(new Error('Cancelled'), {
      name: 'RenderingCancelledException',
    });
    const { doc } = makeMockDoc({
      render: vi.fn(() => ({ promise: Promise.reject(cancelledErr), cancel: vi.fn() })),
    });
    const view = new LayeredPdfPageView(host as unknown as HTMLElement, [plugin]);

    await expect(view.render(doc, { pageNumber: 1, scale: 1 })).resolves.toBeUndefined();
    expect(plugin.mount).not.toHaveBeenCalled();
    expect(mocks.textLayerInstances).toHaveLength(0);
  });

  it('rethrows unexpected page.render errors', async () => {
    const host = makeFakeEl('div');
    const { doc } = makeMockDoc({
      render: vi.fn(() => ({ promise: Promise.reject(new Error('GPU failure')), cancel: vi.fn() })),
    });
    const view = new LayeredPdfPageView(host as unknown as HTMLElement, []);

    await expect(view.render(doc, { pageNumber: 1, scale: 1 })).rejects.toThrow('GPU failure');
  });

  it('createThumbnailView scales proportionally to width with HiDPI cap and reuses LRU cache', async () => {
    const { doc, pageRender } = makeMockDoc();
    const cache = new LruBitmapCache<string, HTMLCanvasElement>({ maxEntries: 4 });
    // dpr = 2 in test setup, target width = 150 -> backing buffer 300x400
    const canvas = await createThumbnailView(doc, 1, { width: 150, rotation: 0, cache });
    expect(canvas.width).toBe(300);
    expect(canvas.height).toBe(400);
    expect(pageRender).toHaveBeenCalledOnce();

    // Cached call returns exact same canvas without re-rendering
    const cachedCanvas = await createThumbnailView(doc, 1, { width: 150, rotation: 0, cache });
    expect(cachedCanvas).toBe(canvas);
    expect(pageRender).toHaveBeenCalledOnce();
  });
});

describe('viewer.css TextLayer rotation & theme contract (BUG-02 / v1.0.0 guard)', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/styles/viewer.css'), 'utf8');

  it('keeps .cr-pdf-text-layer anchored with left/top (not inset: 0) and defines rotation transforms', () => {
    const tlMatch = css.match(/\.cr-pdf-text-layer\s*\{[\s\S]*?\}/);
    expect(tlMatch).not.toBeNull();
    expect(tlMatch![0]).toContain('left: 0');
    expect(tlMatch![0]).toContain('top: 0');
    expect(tlMatch![0]).not.toContain('inset: 0');

    expect(css).toContain('.cr-pdf-text-layer[data-main-rotation="90"]');
    expect(css).toContain('.cr-pdf-text-layer[data-main-rotation="180"]');
    expect(css).toContain('.cr-pdf-text-layer[data-main-rotation="270"]');
  });

  it('preserves Zotero-style smart dark mode double-invert rule for lifted 2.5D figures', () => {
    expect(css).toContain('[data-pdf-theme="dark"][data-pdf-preserve-images="true"]');
    expect(css).toContain('[data-pdf-theme="midnight"][data-pdf-preserve-images="true"]');
  });
});
