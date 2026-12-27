import { describe, expect, it } from 'vitest';
import {
  W3C_ANNOTATION_CONTEXT,
  W3CAnnotationAdapter,
  type W3CAnnotation,
} from './W3CAnnotationAdapter.js';

describe('W3CAnnotationAdapter', () => {
  it('round-trips highlights, sticky notes, and paragraph glosses via W3C JSON-LD', () => {
    const highlights = [
      {
        id: 'hl-1',
        page: 2,
        rects: [[0.1, 0.2, 0.5, 0.25] as [number, number, number, number]],
        color: '#facc15',
        conceptId: 'ocg',
        label: 'Optional Content Group',
        nodeKind: 'concept' as const,
      },
    ];
    const notes = [
      {
        id: 'note-1',
        page: 2,
        position: [0.6, 0.25] as [number, number],
        text: 'Great explanation',
        color: '#fef08a',
        createdAt: '2026-12-27T10:00:00Z',
      },
    ];
    const glosses = [
      {
        id: 'g-1',
        page: 1,
        blockId: 'blk-1',
        facet: 'definition' as const,
        rheme: 'Defines zero-drift coordinates',
        anchorY: 0.3,
        blockRect: [0.08, 0.3, 0.9, 0.42] as [number, number, number, number],
        topicSentence: 'Normalized coordinates avoid zoom drift.',
      },
    ];

    const w3c = W3CAnnotationAdapter.toW3C({
      source: 'paper.pdf',
      highlights,
      notes,
      glosses,
      quotesByHighlightId: {
        'hl-1': {
          exact: 'Optional Content Group',
          prefix: 'toggle an ',
          suffix: ' layer.',
        },
      },
    });

    expect(w3c).toHaveLength(3);
    expect(w3c[0]['@context']).toBe(W3C_ANNOTATION_CONTEXT);
    expect(w3c[0].target.selector[0]).toEqual({
      type: 'TextQuoteSelector',
      exact: 'Optional Content Group',
      prefix: 'toggle an ',
      suffix: ' layer.',
    });
    expect(w3c[0].target.selector[1]).toEqual({
      type: 'FragmentSelector',
      conformsTo: 'https://www.w3.org/TR/media-frags/',
      value: 'xywh=percent:10,20,40,5',
    });

    const restored = W3CAnnotationAdapter.fromW3C(w3c);
    expect(restored.highlights).toEqual(highlights);
    expect(restored.notes).toEqual(notes);
    expect(restored.glosses[0].facet).toBe('definition');
    expect(restored.glosses[0].rheme).toBe('Defines zero-drift coordinates');
    expect(restored.glosses[0].topicSentence).toBe('Normalized coordinates avoid zoom drift.');
  });

  it('imports pure external W3C annotations lacking custom metadata using FragmentSelector', () => {
    const external: W3CAnnotation[] = [
      {
        '@context': W3C_ANNOTATION_CONTEXT,
        id: 'ext-1',
        type: 'Annotation',
        motivation: 'highlighting',
        body: { type: 'TextualBody', value: 'External quote' },
        target: {
          source: 'doc.pdf',
          selector: [
            {
              type: 'FragmentSelector',
              conformsTo: 'https://www.w3.org/TR/media-frags/',
              value: 'xywh=percent:25,50,50,10',
            },
          ],
        },
      },
    ];

    const restored = W3CAnnotationAdapter.fromW3C(external);
    expect(restored.highlights).toHaveLength(1);
    expect(restored.highlights[0].label).toBe('External quote');
    expect(restored.highlights[0].rects[0][0]).toBeCloseTo(0.25, 5);
    expect(restored.highlights[0].rects[0][1]).toBeCloseTo(0.5, 5);
    expect(restored.highlights[0].rects[0][2]).toBeCloseTo(0.75, 5);
    expect(restored.highlights[0].rects[0][3]).toBeCloseTo(0.6, 5);
  });

  it('exports annotations grouped by page into clean Markdown and handles empty input', () => {
    expect(W3CAnnotationAdapter.toMarkdown({ title: 'Empty' })).toContain('_No annotations yet._');

    const md = W3CAnnotationAdapter.toMarkdown({
      title: 'Research Notes',
      highlights: [
        {
          id: 'hl-1',
          page: 1,
          rects: [[0.1, 0.12, 0.5, 0.16]],
          label: 'Same-page quote',
        },
        {
          id: 'hl-2',
          page: 3,
          rects: [[0.1, 0.1, 0.5, 0.15]],
          label: 'Zero-drift space',
          nodeKind: 'mechanism',
        },
      ],
      notes: [
        {
          id: 'n-1',
          page: 1,
          position: [0.2, 0.2],
          text: 'Revisit intro',
          createdAt: '2026-12-27T00:00:00Z',
        },
      ],
      glosses: [
        {
          id: 'g-1',
          page: 1,
          blockId: 'b1',
          facet: 'warning',
          rheme: 'Watch CropBox offset',
          anchorY: 0.2,
          blockRect: [0.1, 0.2, 0.9, 0.3],
          topicSentence: 'Always honor CropBox.',
        },
      ],
    });

    expect(md).toContain('# Research Notes');
    expect(md.indexOf('## Page 1')).toBeLessThan(md.indexOf('## Page 3'));
    expect(md).toContain('- **[warning]** Watch CropBox offset');
    expect(md).toContain('  > Always honor CropBox.');
    // Ensure blank line separates gloss bullet from subsequent highlight blockquote on same page
    expect(md).toContain('  > Always honor CropBox.\n\n> Same-page quote');
    expect(md).toContain('- **Note:** Revisit intro');
    expect(md).toContain('> Zero-drift space `#mechanism`');
  });
});
