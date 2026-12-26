# @hieudev89/pdf-layered-viewer

[![npm version](https://img.shields.io/npm/v/@hieudev89/pdf-layered-viewer)](https://www.npmjs.com/package/@hieudev89/pdf-layered-viewer)
[![CI](https://github.com/dtmhdev89/pdf-layered-viewer/actions/workflows/ci.yml/badge.svg)](https://github.com/dtmhdev89/pdf-layered-viewer/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-blue.svg)](./LICENSE)

Framework-agnostic and React-ready layered PDF viewer built directly on `pdfjs-dist`, featuring zero-drift `[0..1]` normalized SVG overlays, Optional Content Groups (OCG) toggling, isolated 2.5D figure pop-ups, and non-destructive `pdf-lib` annotation export.

## Architecture Overview

![@hieudev89/pdf-layered-viewer multi-layer architecture](https://raw.githubusercontent.com/dtmhdev89/pdf-layered-viewer/develop/docs/architecture.svg)

## Features

- **Layered architecture**
  - **Layer 0:** HiDPI base canvas rendered with `pdfjs-dist`
  - **Layer 1:** Native selectable `TextLayer` synchronized via `--scale-factor`
  - **Layer 2+:** Extensible `LayerPlugin` overlays (`SvgOverlayLayer`, `Popup3DLayer`, or your own custom plugins)
- **Zero-drift `[0..1]` coordinate system** (`CoordinateMapper`) normalized relative to the PDF CropBox across 50%–400% zoom, DPR changes, and window resizes.
- **Interactive overlays** (`SvgOverlayLayer`): semantic highlights (`minimal`, `clean`, `full`), keyword underlines, paragraph comprehension markers with topic-sentence spotlights, draggable sticky notes, freehand ink strokes, marquee 3D selection, and search highlights.
- **2.5D pop-up figures** (`Popup3DLayer`) cropped directly from the rendered page canvas.
- **Non-destructive PDF export** (`AnnotationExporter`) using `pdf-lib`.
- **React adapters** (`@hieudev89/pdf-layered-viewer/react`): single-page `LayeredPdfViewer` and virtualized `ContinuousPdfViewer`.
- **Localization-ready:** English defaults with optional `ViewerLabels` overrides.

## Installation

```bash
npm install @hieudev89/pdf-layered-viewer
```

`pdfjs-dist` and `pdf-lib` are included as dependencies. `react` and `react-dom` (`>=18.0.0`) are optional peer dependencies required only when importing `@hieudev89/pdf-layered-viewer/react`.

## Worker Configuration (Important for Bundlers)

When `workerSrc` is omitted, `LayeredPdfDocument.load()` defaults to:

```ts
new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()
```

### Vite

Pass the worker URL explicitly via `?url`:

```ts
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
```

And if you rely on the automatic worker resolution instead, exclude this package from Vite's dependency pre-bundling in `vite.config.ts`:

```ts
export default defineConfig({
  optimizeDeps: {
    exclude: ['@hieudev89/pdf-layered-viewer'],
  },
});
```

## Quick Start

### React (Single Page)

```tsx
import { useState } from 'react';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { LayeredPdfViewer } from '@hieudev89/pdf-layered-viewer/react';

export function PdfPage({ source }: { source: Uint8Array | string }) {
  const [pageNumber, setPageNumber] = useState(1);

  return (
    <LayeredPdfViewer
      source={source}
      pageNumber={pageNumber}
      scale={1.25}
      workerSrc={pdfWorkerUrl}
      visibility={{
        semanticHighlights: true,
        stickyNotes: true,
        inkStrokes: true,
        popup3d: true,
        hiddenOcgIds: new Set(),
      }}
      tool="select"
      onPageTurnRequest={(dir) =>
        setPageNumber((p) => (dir === 'next' ? p + 1 : Math.max(1, p - 1)))
      }
      onDocumentLoaded={({ numPages, ocgLayers, outline }) => {
        console.log({ numPages, ocgLayers, outline });
      }}
    />
  );
}
```

### React (Virtualized Continuous Scroll)

```tsx
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  ContinuousPdfViewer,
  type PageOverlayPayload,
} from '@hieudev89/pdf-layered-viewer/react';

export function ContinuousReader({
  source,
  overlaysByPage,
}: {
  source: Uint8Array | string;
  overlaysByPage: Record<number, PageOverlayPayload>;
}) {
  return (
    <ContinuousPdfViewer
      source={source}
      scale={1.2}
      workerSrc={pdfWorkerUrl}
      overlaysByPage={overlaysByPage}
      visibility={{
        semanticHighlights: true,
        stickyNotes: true,
        inkStrokes: true,
        popup3d: true,
        hiddenOcgIds: new Set(),
      }}
      onVisiblePageChange={(page) => console.log('Visible page:', page)}
    />
  );
}
```

### Framework-Agnostic Core

```ts
import {
  LayeredPdfDocument,
  LayeredPdfPageView,
  SvgOverlayLayer,
  Popup3DLayer,
} from '@hieudev89/pdf-layered-viewer';

const doc = await LayeredPdfDocument.load({
  url: '/sample.pdf',
  workerSrc: '/pdf.worker.min.mjs',
});

const svgLayer = new SvgOverlayLayer({
  highlights: [],
  notes: [],
  inks: [],
  visibility: {
    semanticHighlights: true,
    stickyNotes: true,
    inkStrokes: true,
    popup3d: true,
    hiddenOcgIds: new Set(),
  },
  tool: 'select',
});

const popupLayer = new Popup3DLayer([], true);
const pageView = new LayeredPdfPageView(document.getElementById('host')!, [
  svgLayer,
  popupLayer,
]);

await pageView.render(doc, { pageNumber: 1, scale: 1.5 });
```

### Export Annotated PDF

```ts
import { AnnotationExporter } from '@hieudev89/pdf-layered-viewer';

const bytes = await AnnotationExporter.exportAnnotatedPdf({
  originalPdfBytes,
  highlights,
  notes,
  inks,
});
```

### Localization (`labels`)

All built-in tooltips, placeholders, and error prefixes default to English. Override any subset via `labels` (`ViewerLabels`):

```tsx
<LayeredPdfViewer
  source={source}
  pageNumber={1}
  scale={1.2}
  visibility={visibility}
  labels={{
    loadErrorPrefix: 'Failed to load PDF:',
    pagePlaceholder: (p) => `Page ${p}`,
    dragNextPageTitle: 'Drag left for next page',
    dragPrevPageTitle: 'Drag right for previous page',
    keywordTooltipPrefix: 'Keyword',
    keywordSavedSuffix: '(saved)',
    paragraphGistPrefix: 'Paragraph gist',
    topicSentencePrefix: 'Topic sentence',
    popup3dBadge: (title) => `3D: ${title}`,
    facetStyles: {
      definition: { label: 'Definition', description: 'Defines a term or concept' },
    },
  }}
/>
```

### Writing a Custom `LayerPlugin`

```ts
import type { LayerPlugin, PageLayerContext } from '@hieudev89/pdf-layered-viewer';

export class CustomBadgeLayer implements LayerPlugin {
  readonly id = 'custom-badge-layer';
  private el: HTMLDivElement | null = null;

  mount(context: PageLayerContext) {
    this.el = document.createElement('div');
    this.el.textContent = `Page ${context.pageNumber}`;
    context.pageElement.appendChild(this.el);
  }

  update(context: PageLayerContext) {
    if (this.el) this.el.textContent = `Page ${context.pageNumber}`;
  }

  unmount() {
    this.el?.remove();
    this.el = null;
  }
}
```

## Development

```bash
npm install
npm run typecheck
npm test
npm run build
```

Tests live alongside source files (`src/**/*.test.ts`). See [CHANGELOG.md](./CHANGELOG.md) for release notes.

## License

[Apache-2.0](./LICENSE) © Dinh Tran Minh Hieu
