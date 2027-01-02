# pdf-layered-viewer

[![npm version](https://img.shields.io/npm/v/pdf-layered-viewer)](https://www.npmjs.com/package/pdf-layered-viewer)
[![CI](https://github.com/dtmhdev89/pdf-layered-viewer/actions/workflows/ci.yml/badge.svg)](https://github.com/dtmhdev89/pdf-layered-viewer/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-blue.svg)](./LICENSE)
[![Open in StackBlitz](https://developer.stackblitz.com/img/open_in_stackblitz.svg)](https://stackblitz.com/github/dtmhdev89/pdf-layered-viewer/tree/develop/examples/vite-react)

Framework-agnostic and React-ready layered PDF viewer built directly on `pdfjs-dist`, featuring zero-drift `[0..1]` normalized SVG overlays, Optional Content Groups (OCG) toggling, isolated 2.5D figure pop-ups, and non-destructive `pdf-lib` annotation export.

> **Using an AI coding assistant?** Share [`llms.txt`](./llms.txt), [`llms-full.txt`](./llms-full.txt), or copy [`docs/SKILL.md`](./docs/SKILL.md) into your agent rules/skills. See [`docs/comparison.md`](./docs/comparison.md) for how this compares with `react-pdf`, raw `pdfjs-dist`, and commercial SDKs. Try the runnable demo in [`examples/vite-react/`](./examples/vite-react/).

## Architecture Overview

![pdf-layered-viewer multi-layer architecture](https://raw.githubusercontent.com/dtmhdev89/pdf-layered-viewer/develop/docs/architecture.svg)

## Features

- **Progressive 3-tier API:** start in 1 line (`<PdfViewer source="/doc.pdf" />`), scale up to unified continuous/page controls or `createLayeredPdfViewer()`, or drop down to individual `LayerPlugin` classes.
- **Layered architecture**
  - **Layer 0:** HiDPI base canvas rendered with `pdfjs-dist`
  - **Layer 1:** Native selectable `TextLayer` synchronized via `--scale-factor`
  - **Layer 2+:** Extensible `LayerPlugin` overlays (`SvgOverlayLayer`, `Popup3DLayer`, or your own custom plugins)
- **Zero-drift `[0..1]` coordinate system** (`CoordinateMapper`) normalized relative to the PDF CropBox across 50%–400% zoom, `0°/90°/180°/270°` page rotation, DPR changes, and window resizes.
- **Interactive overlays** (`SvgOverlayLayer`): highlights (`minimal`, `clean`, `full`), keyword underlines, paragraph comprehension markers with topic-sentence spotlights, draggable sticky notes, freehand ink strokes, marquee 3D selection, and search highlights.
- **Lazy 2.5D pop-up figures** (`Popup3DLayer`) cropped from the rendered page canvas on first hover/click.
- **Production PDF loading** (`LayeredPdfDocument.load`): supports `password`/`onPassword`, `cMapUrl`/`cMapPacked`, `standardFontDataUrl`, `httpHeaders`, `withCredentials`, `onProgress`, and `getPageDimensions()`.
- **Non-destructive PDF, W3C & Markdown export:** `AnnotationExporter` supports `'flatten'`, editable ISO 32000 `'native'` (`/Highlight`, `/Text`, `/Ink`), and `'both'` with `CropBox` + rotation fidelity and Unicode-safe text handling (`sanitizeWinAnsiText` or custom `fontBytes` + `fontkit`). `W3CAnnotationAdapter` converts bidirectionally to W3C Web Annotation JSON-LD (`TextQuoteSelector`) and exports Obsidian/Notion-ready Markdown.
- **Headless React hook & optional toolbar:** `usePdfViewer()` + `<PdfToolbar />` wire pagination, zoom, rotation, themes, tools, and OCG toggles in a few lines.
- **Zotero-grade reading UX (all opt-in):** `scaleMode` (`'fit-width' | 'fit-page' | 'auto'` via `ResizeObserver`), `theme` (`'light' | 'sepia' | 'dark' | 'midnight'` with `preserveFigureColors`), `spread="two-page"`, `enableShortcuts`, stylus pressure (`onInkCompleteWithPressure`), `AnnotationHistory` (Undo/Redo), `LruBitmapCache`, and `createThumbnailView()`.
- **Optional `LinkLayer` plugin:** clickable internal PDF links and protocol-sanitized external URLs (`http:`, `https:`, `mailto:`) outside `.textLayer`.
- **Official baseline CSS** (`pdf-layered-viewer/styles.css`) for crisp `.textLayer` alignment.
- **Localization-ready:** English defaults with optional `ViewerLabels` overrides.

## Installation

```bash
npm install pdf-layered-viewer
```

`pdfjs-dist` and `pdf-lib` are included as dependencies. `react` and `react-dom` (`>=18.0.0`) are optional peer dependencies required only when importing `pdf-layered-viewer/react`.

Import the baseline stylesheet once at your app entry point:

```ts
import 'pdf-layered-viewer/styles.css';
```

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

In TypeScript + Vite projects, ensure `src/vite-env.d.ts` includes Vite client types so `?url` imports typecheck cleanly:

```ts
/// <reference types="vite/client" />
```

And if you rely on the automatic worker resolution instead, exclude this package from Vite's dependency pre-bundling in `vite.config.ts`:

```ts
export default defineConfig({
  optimizeDeps: {
    exclude: ['pdf-layered-viewer'],
  },
});
```

### Next.js (App Router)

Copy `pdf.worker.min.mjs` to `/public` and render inside a `'use client'` component:

```tsx
'use client';
import 'pdf-layered-viewer/styles.css';
import { PdfViewer } from 'pdf-layered-viewer/react';

export function ClientPdf({ url }: { url: string }) {
  return <PdfViewer source={url} workerSrc="/pdf.worker.min.mjs" />;
}
```

## Quick Start (3 Tiers)

### Tier 1 — Zero-Config (1 Line)

Everything except `source` is optional (`defaultPage = 1`, `scale = 1.2`, all overlay layers enabled):

```tsx
import 'pdf-layered-viewer/styles.css';
import { PdfViewer } from 'pdf-layered-viewer/react';

export function SimplePdf() {
  return <PdfViewer source="/sample.pdf" />;
}
```

*(You can also import `LayeredPdfViewer` directly for single-page mode or `ContinuousPdfViewer` for continuous scroll — all three work with just `source`.)*

### Tier 2 — Unified API & One-Call Factory

#### React (Highlights, Partial Visibility & Continuous Mode)

```tsx
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import 'pdf-layered-viewer/styles.css';
import { PdfViewer } from 'pdf-layered-viewer/react';

export function ContinuousReader({ source }: { source: Uint8Array | string }) {
  return (
    <PdfViewer
      mode="continuous"
      source={source}
      workerSrc={pdfWorkerUrl}
      overlaysByPage={{
        1: {
          highlights: [
            { id: 'hl-1', page: 1, rects: [[0.1, 0.2, 0.55, 0.24]], color: '#facc15' },
          ],
          popup3dRegions: [
            { id: 'fig-1', page: 1, normRect: [0.15, 0.4, 0.85, 0.7], title: 'Figure 1' },
          ],
        },
      }}
      visibility={{ popup3d: false, hiddenOcgIds: ['draft-watermark'] }}
      onVisiblePageChange={(page) => console.log('Visible page:', page)}
    />
  );
}
```

- `HighlightItem` only requires `{ id, page, rects }` — `conceptId` and `label` are optional.
- `visibility` is optional and partial; `hiddenOcgIds` accepts `string[]` or `Set<string>`.
- Use `popup3dRegions` everywhere (`figures` is kept as a `@deprecated` alias on `PageOverlayPayload`).

#### Framework-Agnostic One-Call Factory

```ts
import 'pdf-layered-viewer/styles.css';
import { createLayeredPdfViewer } from 'pdf-layered-viewer';

const viewer = await createLayeredPdfViewer('#host', {
  source: '/sample.pdf',
  workerSrc: '/pdf.worker.min.mjs',
});

await viewer.setPage(2);
viewer.setOverlays({
  highlights: [{ id: 'hl-1', page: 2, rects: [[0.1, 0.12, 0.45, 0.16]] }],
});
await viewer.setVisibility({ hiddenOcgIds: ['annotations'] });
await viewer.destroy();
```

### Tier 3 — Power User (Compose Layers Manually)

```ts
import {
  LayeredPdfDocument,
  LayeredPdfPageView,
  SvgOverlayLayer,
  Popup3DLayer,
} from 'pdf-layered-viewer';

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

## Canonical Recipes

### Export Annotated PDF, W3C JSON-LD & Markdown

```ts
import { AnnotationExporter, W3CAnnotationAdapter } from 'pdf-layered-viewer';

// 'flatten' (default) | 'native' (editable ISO 32000 annots) | 'both'
const bytes = await AnnotationExporter.exportAnnotatedPdf({
  originalPdfBytes,
  highlights,
  notes,
  inks,
  mode: 'native',
  author: 'Reader',
});

// W3C Web Annotation JSON-LD + Obsidian/Notion Markdown
const w3c = W3CAnnotationAdapter.toW3C({ source: 'paper.pdf', highlights, notes });
const markdown = W3CAnnotationAdapter.toMarkdown({ title: 'Paper Notes', highlights, notes });
```

### Headless Hook + Optional Toolbar

```tsx
import { PdfViewer, PdfToolbar, usePdfViewer } from 'pdf-layered-viewer/react';

export function QuickReader({ source }: { source: string }) {
  const viewer = usePdfViewer();
  return (
    <>
      <PdfToolbar viewer={viewer} />
      <PdfViewer
        source={source}
        pageNumber={viewer.pageNumber}
        scale={viewer.scale}
        tool={viewer.tool}
        visibility={viewer.visibility}
        onPageTurnRequest={viewer.handlePageTurnRequest}
        onDocumentLoaded={viewer.onDocumentLoaded}
      />
    </>
  );
}
```

### Localization (`labels`)

All built-in tooltips, placeholders, and error prefixes default to English. Override any subset via `labels` (`ViewerLabels`):

```tsx
<PdfViewer
  source={source}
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
import type { LayerPlugin, PageLayerContext } from 'pdf-layered-viewer';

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

### AI Streaming, Full-Text Search, Plugin Registry & Sub-path Plugins (`v0.5.x`)

```ts
import { LayerPluginRegistry, PdfSearchController, foldDiacritics } from 'pdf-layered-viewer';
import { RedactionLayer, StampLayer, createMinimap } from 'pdf-layered-viewer/plugins';

// 1. Streaming AI overlay diff updates (keyed by id, preserves unchanged DOM nodes)
svgLayer.upsertParagraphGloss({
  id: 'gloss-1',
  page: 1,
  blockId: 'b1',
  facet: 'definition',
  rheme: 'Streaming summary chunk…',
  anchorY: 0.2,
  blockRect: [0.1, 0.18, 0.85, 0.3],
});

// 2. Lazy full-text search with Vietnamese diacritics folding (đ/Đ + tone marks)
const search = PdfSearchController.fromDocument(layeredDoc);
const matches = await search.search('tai lieu', { useWorker: true }); // inline Web Worker (auto-fallback in Node)
const highlightTarget = search.toSearchHighlightTarget();
search.nextMatch();
foldDiacritics('Đọc tài liệu'); // 'Doc tai lieu'

// 3. Optional plugins kept outside core bundle + LayerPluginRegistry
const registry = new LayerPluginRegistry()
  .register(svgLayer, { priority: 1 })
  .register(new StampLayer({ stamps: [{ id: 's1', page: 1, normRect: [0.6, 0.8, 0.9, 0.88], label: 'APPROVED' }] }), { priority: 2 })
  .register(new RedactionLayer({ redactions: [{ id: 'r1', page: 1, rects: [[0.1, 0.2, 0.4, 0.24]], reason: 'PII' }] }), { priority: 3 });

const minimap = createMinimap(railEl, {
  numPages: layeredDoc.numPages,
  activePage: 1,
  markers: matches.map((m) => ({ page: m.page, kind: 'search' })),
  onJumpToPage: (p) => console.log('Jump to', p),
});
```

## Common Pitfalls (Anti-Patterns)

| Avoid | Do instead |
| --- | --- |
| Skipping `pdf-layered-viewer/styles.css` | Import it once at your app entry to keep `.textLayer` aligned |
| Passing `figures` in `overlaysByPage` | Use `popup3dRegions` (consistent across both modes) |
| Adding dummy `conceptId` / `label` fields | Omit them — only `id`, `page`, and `rects` are required |
| Injecting `<mark>` tags into `.textLayer` | Render highlights through `SvgOverlayLayer` or a custom `LayerPlugin` |
| Leaving `createLayeredPdfViewer()` running on unmount | Always call `await viewer.destroy()` to free PDF.js workers |

## Development

```bash
npm install
npm run typecheck
npm test
npm run build
npm run check:pkg
npm run check:types-pkg
npm run api:check
```

Public API changes are tracked in [`etc/pdf-layered-viewer.api.md`](./etc/pdf-layered-viewer.api.md) (update intentionally via `npm run api:update`). We follow an additive, expand-and-contract compatibility policy — deprecated aliases stay supported until the next major release.

Tests live alongside source files (`src/**/*.test.ts`). See [CHANGELOG.md](./CHANGELOG.md) for release notes.

## License

[Apache-2.0](./LICENSE) © Dinh Tran Minh Hieu
