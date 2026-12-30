import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_FACET_STYLES,
  extractSelectionNormRects,
  rectOverlapRatio,
  rectsOverlapList,
  resolveFacetStyle,
  SvgOverlayLayer,
} from './SvgOverlayLayer.js';
import type { LayerVisibilityState, NormRect, RhetoricalFacet } from '../types.js';

describe('SvgOverlayLayer helpers', () => {
  describe('rectOverlapRatio', () => {
    it('computes overlap ratio relative to the smaller rectangle', () => {
      const a: NormRect = [0.1, 0.1, 0.5, 0.5];
      const b: NormRect = [0.2, 0.2, 0.4, 0.4];
      expect(rectOverlapRatio(a, b)).toBeCloseTo(1.0, 5);

      const disjoint: NormRect = [0.6, 0.6, 0.8, 0.8];
      expect(rectOverlapRatio(a, disjoint)).toBe(0);
    });

    it('returns partial ratio accurately and 0 for touching edges', () => {
      const a: NormRect = [0, 0, 0.4, 0.2];
      const b: NormRect = [0.2, 0, 0.6, 0.2];
      expect(rectOverlapRatio(a, b)).toBeCloseTo(0.5, 5);

      const touching: NormRect = [0.4, 0, 0.8, 0.2];
      expect(rectOverlapRatio(a, touching)).toBe(0);
    });
  });

  describe('rectsOverlapList', () => {
    it('detects overlapping rect lists at >= 65% threshold', () => {
      const existing: NormRect[] = [[0.1, 0.1, 0.3, 0.2]];
      expect(rectsOverlapList([[0.1, 0.1, 0.25, 0.2]], existing)).toBe(true);
      expect(rectsOverlapList([[0.28, 0.1, 0.5, 0.2]], existing)).toBe(false);
    });

    it('returns false for empty candidate or existing lists', () => {
      expect(rectsOverlapList([], [[0.1, 0.1, 0.3, 0.2]])).toBe(false);
      expect(rectsOverlapList([[0.1, 0.1, 0.3, 0.2]], [])).toBe(false);
    });

    it('matches when any pair in multiple rects crosses 65%', () => {
      const existing: NormRect[] = [
        [0.0, 0.0, 0.1, 0.1],
        [0.5, 0.5, 0.7, 0.6],
      ];
      const candidate: NormRect[] = [
        [0.2, 0.2, 0.3, 0.3],
        [0.5, 0.5, 0.64, 0.6],
      ];
      expect(rectsOverlapList(candidate, existing)).toBe(true);
    });
  });

  describe('resolveFacetStyle', () => {
    it('exposes English defaults for all rhetorical facets', () => {
      const facets: RhetoricalFacet[] = [
        'definition',
        'warning',
        'mechanism',
        'example',
        'point',
      ];
      for (const facet of facets) {
        const style = DEFAULT_FACET_STYLES[facet];
        expect(style.label.length).toBeGreaterThan(0);
        expect(style.description.length).toBeGreaterThan(0);
        expect(style.accent.startsWith('#')).toBe(true);
      }
      expect(DEFAULT_FACET_STYLES.definition.label).toBe('Definition');
    });

    it('merges partial overrides without losing default fields', () => {
      const resolved = resolveFacetStyle('warning', {
        warning: { label: 'Caution' },
      });
      expect(resolved.label).toBe('Caution');
      expect(resolved.icon).toBe(DEFAULT_FACET_STYLES.warning.icon);
      expect(resolved.description).toBe(DEFAULT_FACET_STYLES.warning.description);
      expect(resolved.accent).toBe(DEFAULT_FACET_STYLES.warning.accent);
    });

    it('falls back to point style for unknown facet keys at runtime', () => {
      const resolved = resolveFacetStyle('unknown' as RhetoricalFacet);
      expect(resolved).toEqual(DEFAULT_FACET_STYLES.point);
    });
  });

  describe('extractSelectionNormRects', () => {
    it('returns null for null, collapsed, or whitespace-only selections', () => {
      const fakeEl = {} as HTMLElement;
      expect(extractSelectionNormRects(null, fakeEl)).toBeNull();
      expect(
        extractSelectionNormRects(
          { rangeCount: 0, isCollapsed: true } as unknown as Selection,
          fakeEl,
        ),
      ).toBeNull();
      expect(
        extractSelectionNormRects(
          {
            rangeCount: 1,
            isCollapsed: false,
            toString: () => '   \n\t  ',
          } as unknown as Selection,
          fakeEl,
        ),
      ).toBeNull();
    });

    it('returns null when selection lies outside the page element or page has zero size', () => {
      const selection = {
        rangeCount: 1,
        isCollapsed: false,
        toString: () => 'outside text',
        getRangeAt: () => ({
          commonAncestorContainer: {},
          getClientRects: () => [{ left: 10, top: 10, right: 50, bottom: 20, width: 40, height: 10 }],
        }),
      } as unknown as Selection;

      const outsideEl = {
        contains: () => false,
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 400 }),
      } as unknown as HTMLElement;
      expect(extractSelectionNormRects(selection, outsideEl)).toBeNull();

      const zeroBoxEl = {
        contains: () => true,
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 400 }),
      } as unknown as HTMLElement;
      expect(extractSelectionNormRects(selection, zeroBoxEl)).toBeNull();
    });

    it('merges same-line client rects, filters tiny rects, and clamps to [0..1]', () => {
      const selection = {
        rangeCount: 1,
        isCollapsed: false,
        toString: () => '  layered   pdf  viewer ',
        getRangeAt: () => ({
          commonAncestorContainer: {},
          getClientRects: () => [
            // Tiny noise rect (ignored)
            { left: 100, top: 100, right: 100.5, bottom: 110, width: 0.5, height: 10 },
            // Two rects on line 1 (merged)
            { left: 90, top: 100, right: 150, bottom: 120, width: 60, height: 20 },
            { left: 152, top: 102, right: 220, bottom: 122, width: 68, height: 20 },
            // Separate line 2 extending past right edge (clamped to 1)
            { left: 120, top: 160, right: 420, bottom: 180, width: 300, height: 20 },
          ],
        }),
      } as unknown as Selection;

      const pageEl = {
        contains: () => true,
        getBoundingClientRect: () => ({ left: 100, top: 50, width: 200, height: 200 }),
      } as unknown as HTMLElement;

      const result = extractSelectionNormRects(selection, pageEl);
      expect(result).not.toBeNull();
      expect(result!.term).toBe('layered pdf viewer');
      expect(result!.rects).toHaveLength(2);
      expect(result!.rects[0][0]).toBe(0); // clamped from -0.05
      expect(result!.rects[0][1]).toBeCloseTo(0.25, 5);
      expect(result!.rects[0][2]).toBeCloseTo(0.6, 5);
      expect(result!.rects[0][3]).toBeCloseTo(0.36, 5);
      expect(result!.rects[1][0]).toBeCloseTo(0.1, 5);
      expect(result!.rects[1][1]).toBeCloseTo(0.55, 5);
      expect(result!.rects[1][2]).toBe(1); // clamped from 1.6
      expect(result!.rects[1][3]).toBeCloseTo(0.65, 5);
    });
  });
});

describe('SvgOverlayLayer streaming diff updates', () => {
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
    type?: string;
    setAttribute: (k: string, v: string) => void;
    getAttribute: (k: string) => string | undefined;
    appendChild: (child: FakeEl) => FakeEl;
    remove: () => void;
    addEventListener: () => void;
    removeEventListener: () => void;
    querySelectorAll: () => FakeEl[];
    getBoundingClientRect: () => DOMRect;
  }

  function makeFakeEl(tagName: string): FakeEl {
    const classes = new Set<string>();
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
      addEventListener() {},
      removeEventListener() {},
      querySelectorAll() {
        return [];
      },
      getBoundingClientRect() {
        return { left: 0, top: 0, right: 600, bottom: 800, width: 600, height: 800 } as DOMRect;
      },
    };
    return el;
  }

  const DEFAULT_VIS: LayerVisibilityState = {
    semanticHighlights: true,
    stickyNotes: true,
    inkStrokes: true,
    popup3d: true,
    hiddenOcgIds: new Set(),
  };

  const origDoc = globalThis.document;

  beforeEach(() => {
    (globalThis as unknown as { document: unknown }).document = {
      createElement: (tag: string) => makeFakeEl(tag),
      createElementNS: (_ns: string, tag: string) => makeFakeEl(tag),
    };
  });

  afterEach(() => {
    (globalThis as unknown as { document: unknown }).document = origDoc;
  });

  it('keeps unchanged highlight and gloss DOM nodes intact during upsert streaming', () => {
    const pageEl = makeFakeEl('div');
    const layer = new SvgOverlayLayer({
      highlights: [{ id: 'hl-1', page: 1, rects: [[0.1, 0.1, 0.4, 0.14]] }],
      notes: [],
      inks: [],
      paragraphGlosses: [],
      visibility: DEFAULT_VIS,
      tool: 'select',
    });

    layer.mount({
      pageNumber: 1,
      pageElement: pageEl as unknown as HTMLElement,
      viewportWidth: 600,
      viewportHeight: 800,
      scale: 1,
    });

    const svgEl = pageEl.children[0];
    const notesEl = pageEl.children[1];
    const initialHlNode = svgEl.children.find((c) => c.dataset.overlayId === 'hl-1');
    expect(initialHlNode).toBeDefined();

    // Stream a new paragraph gloss — existing highlight DOM node MUST NOT be recreated
    layer.upsertParagraphGloss({
      id: 'g-1',
      page: 1,
      blockId: 'b1',
      facet: 'definition',
      rheme: 'First chunk',
      anchorY: 0.25,
      blockRect: [0.1, 0.2, 0.8, 0.3],
    });
    expect(svgEl.children.find((c) => c.dataset.overlayId === 'hl-1')).toBe(initialHlNode);
    const g1Btn = notesEl.children.find((c) => c.dataset.overlayId === 'g-1');
    expect(g1Btn).toBeDefined();
    expect(g1Btn?.title).toContain('First chunk');

    // Stream an update to g-1 — only g-1 button updates, hl-1 still untouched
    layer.upsertParagraphGloss({
      id: 'g-1',
      page: 1,
      blockId: 'b1',
      facet: 'definition',
      rheme: 'First chunk completed',
      anchorY: 0.25,
      blockRect: [0.1, 0.2, 0.8, 0.3],
    });
    expect(svgEl.children.find((c) => c.dataset.overlayId === 'hl-1')).toBe(initialHlNode);
    const g1BtnUpdated = notesEl.children.find((c) => c.dataset.overlayId === 'g-1');
    expect(g1BtnUpdated).not.toBe(g1Btn);
    expect(g1BtnUpdated?.title).toContain('First chunk completed');

    // Stream a keyword & remove it cleanly
    layer.upsertPageKeyword({
      id: 'kw-1',
      page: 1,
      term: 'attention',
      rects: [[0.5, 0.5, 0.7, 0.54]],
    });
    expect(svgEl.children.find((c) => c.dataset.overlayId === 'kw-1')).toBeDefined();

    layer.removeOverlayItem('keyword', 'kw-1');
    expect(svgEl.children.find((c) => c.dataset.overlayId === 'kw-1')).toBeUndefined();
    expect(svgEl.children.find((c) => c.dataset.overlayId === 'hl-1')).toBe(initialHlNode);

    layer.unmount();
    expect(pageEl.children).toHaveLength(0);
  });
});
