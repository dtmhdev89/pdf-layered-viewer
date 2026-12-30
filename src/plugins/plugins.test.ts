import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { AnnotationExporter } from '../export/AnnotationExporter.js';
import {
  computeMinimapRatio,
  createMinimap,
  RedactionLayer,
  StampLayer,
} from './index.js';

interface FakeEl {
  tagName: string;
  dataset: Record<string, string>;
  style: Record<string, string>;
  classList: { add: (c: string) => void; contains: (c: string) => boolean };
  attrs: Record<string, string>;
  children: FakeEl[];
  parent: FakeEl | null;
  textContent: string;
  title: string;
  innerHTML: string;
  src?: string;
  alt?: string;
  draggable?: boolean;
  listeners: Record<string, Array<(ev: unknown) => void>>;
  setAttribute: (k: string, v: string) => void;
  getAttribute: (k: string) => string | undefined;
  appendChild: (child: FakeEl) => FakeEl;
  remove: () => void;
  addEventListener: (name: string, fn: (ev: unknown) => void) => void;
  removeEventListener: (name: string, fn: (ev: unknown) => void) => void;
  getBoundingClientRect: () => DOMRect;
}

function makeFakeEl(tagName: string): FakeEl {
  const classes = new Set<string>();
  const listeners: Record<string, Array<(ev: unknown) => void>> = {};
  let html = '';
  const el: FakeEl = {
    tagName,
    dataset: {},
    style: {},
    classList: {
      add: (c) => classes.add(c),
      contains: (c) => classes.has(c),
    },
    attrs: {},
    children: [],
    parent: null,
    textContent: '',
    title: '',
    get innerHTML() {
      return html;
    },
    set innerHTML(val: string) {
      html = val;
      if (val === '') el.children = [];
    },
    listeners,
    setAttribute(k, v) {
      el.attrs[k] = v;
    },
    getAttribute(k) {
      return el.attrs[k];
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
    addEventListener(name, fn) {
      (listeners[name] ??= []).push(fn);
    },
    removeEventListener(name, fn) {
      listeners[name] = (listeners[name] ?? []).filter((f) => f !== fn);
    },
    getBoundingClientRect() {
      return { left: 0, top: 0, right: 14, bottom: 200, width: 14, height: 200 } as DOMRect;
    },
  };
  return el;
}

describe('v0.5.0 optional plugins (pdf-layered-viewer/plugins)', () => {
  const origDoc = globalThis.document;

  beforeEach(() => {
    (globalThis as unknown as { document: unknown }).document = {
      createElement: (tag: string) => makeFakeEl(tag),
    };
  });

  afterEach(() => {
    (globalThis as unknown as { document: unknown }).document = origDoc;
  });

  it('RedactionLayer mounts boxes with ARIA labels and unmounts cleanly', () => {
    const pageEl = makeFakeEl('div');
    const onClick = vi.fn();
    const layer = new RedactionLayer({
      redactions: [
        { id: 'r1', page: 1, rects: [[0.1, 0.2, 0.4, 0.25]], reason: 'PII', confirmed: true },
        { id: 'r2', page: 2, rects: [[0.1, 0.2, 0.4, 0.25]], reason: 'Other page' },
      ],
      onRedactionClick: onClick,
    });

    layer.mount({
      pageNumber: 1,
      pageElement: pageEl as unknown as HTMLElement,
      viewportWidth: 600,
      viewportHeight: 800,
      scale: 1,
    });

    const host = pageEl.children[0];
    expect(host.classList.contains('cr-pdf-redaction-layer')).toBe(true);
    expect(host.children).toHaveLength(1);
    const box = host.children[0];
    expect(box.getAttribute('role')).toBe('button');
    expect(box.getAttribute('aria-label')).toBe('Redaction (PII)');
    expect(box.classList.contains('is-confirmed')).toBe(true);

    layer.unmount();
    expect(pageEl.children).toHaveLength(0);
  });

  it('StampLayer renders text stamps and image signatures with accessible metadata', () => {
    const pageEl = makeFakeEl('div');
    const layer = new StampLayer({
      stamps: [
        {
          id: 'st-1',
          page: 1,
          normRect: [0.6, 0.75, 0.9, 0.85],
          kind: 'stamp',
          label: 'APPROVED',
          signer: 'Alice',
        },
        {
          id: 'sig-1',
          page: 1,
          normRect: [0.1, 0.8, 0.4, 0.9],
          kind: 'signature',
          imageUrl: 'data:image/png;base64,iVBORw0KGgo=',
          label: 'Bob Signature',
        },
      ],
    });

    layer.mount({
      pageNumber: 1,
      pageElement: pageEl as unknown as HTMLElement,
      viewportWidth: 600,
      viewportHeight: 800,
      scale: 1,
    });

    const host = pageEl.children[0];
    expect(host.children).toHaveLength(2);
    expect(host.children[0].textContent).toBe('APPROVED');
    expect(host.children[0].getAttribute('aria-label')).toContain('by Alice');
    expect(host.children[1].children[0].tagName).toBe('img');

    layer.unmount();
    expect(pageEl.children).toHaveLength(0);
  });

  it('Minimap computes ratios, renders markers, and jumps to clicked page', () => {
    expect(computeMinimapRatio(1, 10, 0)).toBeCloseTo(0, 5);
    expect(computeMinimapRatio(10, 10, 1)).toBeCloseTo(1, 5);
    expect(computeMinimapRatio(3, 4, 0.5)).toBeCloseTo(0.625, 5);

    const host = makeFakeEl('div');
    const onJump = vi.fn();
    const minimap = createMinimap(host as unknown as HTMLElement, {
      numPages: 10,
      activePage: 2,
      markers: [
        { page: 1, kind: 'highlight', y: 0.2 },
        { page: 5, kind: 'search', y: 0.5 },
        { page: 15, kind: 'note' }, // out of range, ignored
      ],
      onJumpToPage: onJump,
    });

    const root = host.children[0];
    expect(root.getAttribute('role')).toBe('navigation');
    expect(root.children[1].children).toHaveLength(2);

    // Click halfway down (y = 100 on height 200 -> ratio 0.5 -> page 6)
    root.listeners.click[0]({ clientY: 100 });
    expect(onJump).toHaveBeenCalledWith(6);

    minimap.setMarkers([{ page: 9, kind: 'redaction' }]);
    expect(root.children[1].children).toHaveLength(1);
    minimap.setActivePage(8);
    expect(root.children[0].style.top).toBe('70.000%');

    minimap.destroy();
    expect(host.children).toHaveLength(0);
  });

  it('AnnotationExporter burns redactions as opaque rectangles when supplied', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([400, 600]);
    const origBytes = await doc.save();

    const exported = await AnnotationExporter.exportAnnotatedPdf({
      originalPdfBytes: origBytes,
      highlights: [],
      notes: [],
      inks: [],
      redactions: [
        { id: 'r1', page: 1, rects: [[0.1, 0.2, 0.5, 0.3]], color: '#000000', confirmed: true },
      ],
    });

    expect(exported.byteLength).toBeGreaterThan(origBytes.byteLength);
  });
});
