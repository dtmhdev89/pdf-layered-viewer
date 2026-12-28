import { afterEach, describe, expect, it, vi } from 'vitest';
import { Popup3DLayer } from './Popup3DLayer.js';

interface FakeEl {
  tagName: string;
  style: Record<string, string>;
  children: FakeEl[];
  firstChild: FakeEl | null;
  textContent: string;
  innerHTML: string;
  width: number;
  height: number;
  classList: { add: (...cls: string[]) => void };
  attrs: Record<string, string>;
  setAttribute: (k: string, v: string) => void;
  appendChild: (child: FakeEl) => FakeEl;
  insertBefore: (child: FakeEl, ref: FakeEl | null) => FakeEl;
  addEventListener: (ev: string, fn: (e: unknown) => void) => void;
  trigger: (ev: string, payload?: unknown) => void;
  getContext: () => { drawImage: ReturnType<typeof vi.fn> };
  toDataURL: ReturnType<typeof vi.fn>;
  remove: () => void;
}

function makeEl(tag: string, tracker: { createdCanvases: number; toDataUrlCalls: number }): FakeEl {
  const listeners = new Map<string, Array<(e: unknown) => void>>();
  const drawImage = vi.fn();
  const toDataURL = vi.fn(() => {
    tracker.toDataUrlCalls += 1;
    return 'data:image/png;base64,fake';
  });
  if (tag === 'canvas') tracker.createdCanvases += 1;

  const el: FakeEl = {
    tagName: tag,
    style: {},
    children: [],
    get firstChild() {
      return this.children[0] ?? null;
    },
    textContent: '',
    set innerHTML(_val: string) {
      this.children = [];
    },
    get innerHTML() {
      return '';
    },
    width: 0,
    height: 0,
    classList: { add: () => undefined },
    attrs: {},
    setAttribute(k: string, v: string) {
      this.attrs[k] = v;
    },
    appendChild(child: FakeEl) {
      this.children.push(child);
      return child;
    },
    insertBefore(child: FakeEl, _ref: FakeEl | null) {
      this.children.unshift(child);
      return child;
    },
    addEventListener(ev: string, fn: (e: unknown) => void) {
      const list = listeners.get(ev) ?? [];
      list.push(fn);
      listeners.set(ev, list);
    },
    trigger(ev: string, payload: unknown = { stopPropagation: () => undefined }) {
      for (const fn of listeners.get(ev) ?? []) fn(payload);
    },
    getContext: () => ({ drawImage }),
    toDataURL,
    remove() {
      this.children = [];
    },
  };
  return el;
}

describe('Popup3DLayer lazy bitmap crop', () => {
  const originalDocument = globalThis.document;

  afterEach(() => {
    globalThis.document = originalDocument;
  });

  it('defers canvas creation and toDataURL() until first hover or click', () => {
    const tracker = { createdCanvases: 0, toDataUrlCalls: 0 };
    globalThis.document = {
      createElement: (tag: string) => makeEl(tag, tracker),
    } as unknown as Document;

    const pageEl = makeEl('div', tracker);
    const sourceCanvas = { width: 800, height: 1000 } as HTMLCanvasElement;
    const onRegionClick = vi.fn();

    const layer = new Popup3DLayer(
      [{ id: 'fig-1', page: 1, normRect: [0.1, 0.2, 0.6, 0.5], title: 'Fig 1' }],
      true,
      { onRegionClick },
    );

    layer.mount({
      pageNumber: 1,
      pageElement: pageEl as unknown as HTMLElement,
      sourceCanvas,
      viewportWidth: 800,
      viewportHeight: 1000,
      scale: 1,
    });

    // Neither canvas crop nor PNG encoding should run eagerly on mount
    expect(tracker.createdCanvases).toBe(0);
    expect(tracker.toDataUrlCalls).toBe(0);

    const container = pageEl.children[0];
    const card = container.children[0];
    expect(card.attrs.role).toBe('button');
    expect(card.attrs.tabindex).toBe('0');
    expect(card.attrs['aria-label']).toContain('Fig 1');

    // Hover creates cropped canvas but does NOT encode PNG base64
    card.trigger('mouseenter');
    expect(tracker.createdCanvases).toBe(1);
    expect(tracker.toDataUrlCalls).toBe(0);

    // First click encodes PNG once; second click reuses cached dataUrl
    card.trigger('click');
    card.trigger('click');
    expect(tracker.createdCanvases).toBe(1);
    expect(tracker.toDataUrlCalls).toBe(1);
    expect(onRegionClick).toHaveBeenCalledTimes(2);
    expect(onRegionClick).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'fig-1' }),
      'data:image/png;base64,fake',
    );
  });
});
