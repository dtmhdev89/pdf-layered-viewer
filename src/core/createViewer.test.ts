import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  renderSpy: vi.fn(async () => undefined),
  destroyViewSpy: vi.fn(),
  destroyDocSpy: vi.fn(async () => undefined),
  loadSpy: vi.fn(),
  svgSetDataSpy: vi.fn(),
  popupSetStateSpy: vi.fn(),
}));

vi.mock('./LayeredPdfDocument.js', () => ({
  LayeredPdfDocument: {
    load: mocks.loadSpy,
  },
}));

vi.mock('./LayeredPdfPageView.js', () => ({
  LayeredPdfPageView: class {
    render = mocks.renderSpy;
    destroy = mocks.destroyViewSpy;
  },
}));

vi.mock('../layers/SvgOverlayLayer.js', () => ({
  SvgOverlayLayer: class {
    setData = mocks.svgSetDataSpy;
  },
}));

vi.mock('../layers/Popup3DLayer.js', () => ({
  Popup3DLayer: class {
    setState = mocks.popupSetStateSpy;
  },
}));

import { createLayeredPdfViewer } from './createViewer.js';

describe('createLayeredPdfViewer factory contracts', () => {
  const origDoc = globalThis.document;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.loadSpy.mockResolvedValue({
      numPages: 4,
      getOcgLayers: () => [{ id: 'g1', name: 'Draft', visible: true }],
      getOutline: async () => [{ title: 'Intro', level: 1, page: 1 }],
      destroy: mocks.destroyDocSpy,
    });
    (globalThis as unknown as { document: unknown }).document = {
      querySelector: vi.fn((sel: string) => (sel === '#missing' ? null : ({ id: sel } as HTMLElement))),
    };
  });

  afterEach(() => {
    (globalThis as unknown as { document: unknown }).document = origDoc;
  });

  it('throws a clear error when host selector is not found', async () => {
    await expect(
      createLayeredPdfViewer('#missing', { source: '/doc.pdf' }),
    ).rejects.toThrow('host element not found');
  });

  it('clamps page numbers, supports deprecated figures fallback, re-renders only on OCG changes, and destroys cleanly', async () => {
    const viewer = await createLayeredPdfViewer('#host', {
      source: '/doc.pdf',
      pageNumber: 99,
      overlays: {
        figures: [{ id: 'fig-1', page: 1, normRect: [0.1, 0.1, 0.3, 0.3], title: 'Fig 1' }],
      },
    });

    // Clamped initial page 99 -> 4
    expect(viewer.numPages).toBe(4);
    expect(mocks.renderSpy).toHaveBeenCalledTimes(1);
    expect(mocks.renderSpy.mock.calls[0][1]).toMatchObject({ pageNumber: 4, scale: 1.2 });
    expect(await viewer.getOutline()).toEqual([{ title: 'Intro', level: 1, page: 1 }]);

    // setPage clamps lower/upper bounds
    await viewer.setPage(0);
    expect(mocks.renderSpy.mock.calls[1][1]).toMatchObject({ pageNumber: 1 });

    // setScale re-renders at new scale
    await viewer.setScale(2);
    expect(mocks.renderSpy.mock.calls[2][1]).toMatchObject({ pageNumber: 1, scale: 2 });

    // Toggling non-OCG visibility does NOT trigger full canvas re-render
    await viewer.setVisibility({ popup3d: false });
    expect(mocks.renderSpy).toHaveBeenCalledTimes(3);
    expect(mocks.svgSetDataSpy).toHaveBeenCalledTimes(1);
    expect(mocks.popupSetStateSpy).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ id: 'fig-1' })]),
      false,
    );

    // Changing hiddenOcgIds DOES trigger canvas re-render
    await viewer.setVisibility({ popup3d: false, hiddenOcgIds: ['g1'] });
    expect(mocks.renderSpy).toHaveBeenCalledTimes(4);

    // setOverlays prefers popup3dRegions over deprecated figures
    viewer.setOverlays({
      popup3dRegions: [{ id: 'pop-2', page: 1, normRect: [0.2, 0.2, 0.4, 0.4], title: 'Pop 2' }],
      figures: [{ id: 'legacy', page: 1, normRect: [0, 0, 0.1, 0.1], title: 'Legacy' }],
    });
    expect(mocks.popupSetStateSpy).toHaveBeenLastCalledWith(
      [expect.objectContaining({ id: 'pop-2' })],
      false,
    );

    // setTool updates overlay layer without re-rendering canvas
    viewer.setTool('ink');
    expect(mocks.renderSpy).toHaveBeenCalledTimes(4);

    // destroy cleans up both page view and PDF document
    await viewer.destroy();
    expect(mocks.destroyViewSpy).toHaveBeenCalledOnce();
    expect(mocks.destroyDocSpy).toHaveBeenCalledOnce();
  });
});
