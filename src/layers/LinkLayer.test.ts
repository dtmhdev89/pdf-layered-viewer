import { afterEach, describe, expect, it, vi } from 'vitest';
import { isSafeExternalUrl, LinkLayer } from './LinkLayer.js';

interface FakeNode {
  tagName: string;
  href: string;
  target: string;
  rel: string;
  style: Record<string, string>;
  attrs: Record<string, string>;
  children: FakeNode[];
  innerHTML: string;
  classList: { add: (...cls: string[]) => void };
  setAttribute: (k: string, v: string) => void;
  appendChild: (c: FakeNode) => FakeNode;
  addEventListener: (ev: string, fn: (e: unknown) => void) => void;
  click: () => void;
  remove: () => void;
}

function createFakeNode(tag: string): FakeNode {
  const listeners = new Map<string, Array<(e: unknown) => void>>();
  const node: FakeNode = {
    tagName: tag,
    href: '',
    target: '',
    rel: '',
    style: {},
    attrs: {},
    children: [],
    set innerHTML(_v: string) {
      this.children = [];
    },
    get innerHTML() {
      return '';
    },
    classList: { add: () => undefined },
    setAttribute(k: string, v: string) {
      this.attrs[k] = v;
    },
    appendChild(c: FakeNode) {
      this.children.push(c);
      return c;
    },
    addEventListener(ev: string, fn: (e: unknown) => void) {
      const list = listeners.get(ev) ?? [];
      list.push(fn);
      listeners.set(ev, list);
    },
    click() {
      for (const fn of listeners.get('click') ?? []) {
        fn({ preventDefault: () => undefined });
      }
    },
    remove() {
      this.children = [];
    },
  };
  return node;
}

describe('LinkLayer', () => {
  const originalDocument = globalThis.document;

  afterEach(() => {
    globalThis.document = originalDocument;
  });

  it('allows only safe external URL protocols', () => {
    expect(isSafeExternalUrl('https://github.com/dtmhdev89/pdf-layered-viewer')).toBe(true);
    expect(isSafeExternalUrl('http://example.com')).toBe(true);
    expect(isSafeExternalUrl('mailto:dev@example.com')).toBe(true);
    expect(isSafeExternalUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeExternalUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeExternalUrl('not-a-url')).toBe(false);
  });

  it('renders safe external links and internal page links while skipping unsafe URLs', async () => {
    globalThis.document = {
      createElement: (tag: string) => createFakeNode(tag),
    } as unknown as Document;

    const pageEl = createFakeNode('div');
    const onNavigatePage = vi.fn();
    const onOpenExternalUrl = vi.fn();

    const layer = new LinkLayer({
      getLinks: async () => [
        { rect: [0.1, 0.1, 0.4, 0.15], url: 'https://example.com' },
        { rect: [0.1, 0.2, 0.4, 0.25], url: 'javascript:alert(1)' },
        { rect: [0.1, 0.3, 0.4, 0.35], destPage: 5 },
      ],
      onNavigatePage,
      onOpenExternalUrl,
    });

    layer.mount({
      pageNumber: 1,
      pageElement: pageEl as unknown as HTMLElement,
      viewportWidth: 600,
      viewportHeight: 800,
      scale: 1,
    });

    await new Promise((r) => setTimeout(r, 10));

    const container = pageEl.children[0];
    expect(container.children).toHaveLength(2); // unsafe javascript: link dropped

    const extAnchor = container.children[0];
    expect(extAnchor.href).toBe('https://example.com');
    expect(extAnchor.rel).toBe('noopener noreferrer');
    extAnchor.click();
    expect(onOpenExternalUrl).toHaveBeenCalledWith('https://example.com');

    const intAnchor = container.children[1];
    expect(intAnchor.href).toBe('#page=5');
    intAnchor.click();
    expect(onNavigatePage).toHaveBeenCalledWith(5);

    layer.unmount();
  });
});
