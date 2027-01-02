---
name: pdf-layered-viewer
description: Use pdf-layered-viewer accurately in React, Next.js, Vite, or vanilla TypeScript projects. Covers styles.css import, pdfjs-dist worker setup, the 3-tier API, rotation/CropBox coordinates, and non-destructive pdf-lib export.
---

# `pdf-layered-viewer` Skill

Use this guide whenever integrating or modifying code that imports `pdf-layered-viewer`.

## Required Setup

1. Install:
   ```bash
   npm install pdf-layered-viewer
   ```
   (`pdfjs-dist` and `pdf-lib` are bundled dependencies; `react`/`react-dom >= 18` are optional peer deps only for `/react`.)
2. Import baseline CSS **once** at your app entry point:
   ```ts
   import 'pdf-layered-viewer/styles.css';
   ```
3. Configure `workerSrc` explicitly in bundlers:
   - **Vite:**
     ```ts
     import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
     // pass workerSrc={pdfWorkerUrl}
     // TypeScript: add `/// <reference types="vite/client" />` in src/vite-env.d.ts
     ```
   - **Next.js (App Router):** copy `pdf.worker.min.mjs` to `/public` and render inside `'use client'` with `workerSrc="/pdf.worker.min.mjs"`.

## Choose the Right API Tier

- **Tier 1 — Zero-Config (default):**
  ```tsx
  <PdfViewer source="/sample.pdf" workerSrc={pdfWorkerUrl} />
  ```
- **Tier 2 — Unified React API or One-Call Core Factory:**
  - React single/continuous: `<PdfViewer mode="page" | "continuous" source={...} visibility={{ popup3d: false, hiddenOcgIds: ['draft'] }} />`
  - Vanilla JS/TS: `const viewer = await createLayeredPdfViewer('#host', { source: '/sample.pdf', workerSrc });`
    Always call `await viewer.destroy()` during teardown.
- **Tier 3 — Power User:**
  Compose `LayeredPdfDocument`, `LayeredPdfPageView`, `SvgOverlayLayer`, `Popup3DLayer`, and custom `LayerPlugin` instances directly.

## Key Data & Safety Rules

- **Exact callback names (`SvgOverlayCallbacks & Popup3DCallbacks`):**
  - `onHighlightClick(item, anchorEl)` / `onHighlightHover(item | null, anchorEl | null)`
  - `onNoteClick(note)` / `onNoteMove(note, newPosition)` / `onNoteCreate(page, position)`
  - `onInkComplete(page, points)` / `onInkCompleteWithPressure(page, points, pressures)` *(NOT `onInkStrokeComplete`)*
  - `onMarquee3DComplete(page, normRect)`
  - `onMarkKeywordComplete(page, normRects, term)` *(NOT `onTextHighlightCreate`)*
  - `onPageKeywordClick(keyword, anchorEl)`
  - `onParagraphGlossHover(gloss | null)` / `onParagraphGlossClick(gloss)` *(NOT `onGlossMarkerClick`)*
  - `onRegionClick(region, croppedDataUrl?)`
- **Normalized coordinates:** all `NormRect` (`[x0, y0, x1, y1]`) and `NormPoint` (`[x, y]`) are in `[0..1]` Top-Left **display** space relative to the rotated `CropBox`. Use `CoordinateMapper` for PDF/viewport/rotation conversions.
- **Minimal `HighlightItem`:** only `{ id, page, rects }` are required (`conceptId` and `label` are optional).
- **Consistent overlay field name:** always use `popup3dRegions` (NOT `figures`, which is `@deprecated`).
- **Visibility props:** `visibility` is optional and partial; `hiddenOcgIds` accepts any `Iterable<string>` (`string[]` or `Set<string>`). Do NOT recreate dummy `Set` wrappers just to satisfy types.
- **Never mutate `.textLayer`:** do not insert `<mark>` elements into `.textLayer`; render overlays via `SvgOverlayLayer` or a custom `LayerPlugin`.
- **Non-destructive export:** use `AnnotationExporter.exportAnnotatedPdf({ originalPdfBytes, highlights, notes, inks, mode?: 'flatten' | 'native' | 'both', author?, fontBytes?, fontkit? })`. It respects each page's `CropBox` and rotation, writes editable ISO 32000 `/Highlight`, `/Text`, and `/Ink` annotations in `'native'`/`'both'` mode, and sanitizes WinAnsi text when no custom Unicode font is provided.
- **Interoperability:** use `W3CAnnotationAdapter.toW3C()`, `fromW3C()`, and `toMarkdown()` for W3C Web Annotation JSON-LD (`TextQuoteSelector`) and Obsidian/Notion Markdown exports.
- **React helpers:** use `usePdfViewer()` and optional `<PdfToolbar viewer={viewer} />` from `pdf-layered-viewer/react`.
- **Clickable PDF links:** mount `LinkLayer` (protocol-sanitized external URLs + internal page navigation) as a sibling `LayerPlugin` outside `.textLayer`.
- **Full-text search (Vietnamese-friendly):** use `PdfSearchController.fromDocument(doc)` (supports `regex`, `fuzzy`, `ignoreDiacritics` defaulting to `true` including `đ`/`Đ`, `useWorker?: boolean` inline Web Worker with Node/SSR fallback, `yieldEveryPages`, `indexAllPages()`, `nextMatch()`, `prevMatch()`, and `toSearchHighlightTarget()`).
- **Plugin registry:** use `LayerPluginRegistry` to register, prioritize, enable/disable, toggle, and subscribe to `LayerPlugin` instances by ID.
- **Streaming AI overlays:** call `svgLayer.upsertHighlight(item)`, `upsertPageKeyword(item)`, `upsertParagraphGloss(item)`, or `removeOverlayItem(kind, id)` for O(Δ) keyed DOM updates without tearing down unchanged nodes or active ink strokes.
- **Optional plugins subpath (`pdf-layered-viewer/plugins`):** import `RedactionLayer`, `StampLayer`, and `createMinimap` separately to keep the core bundle lean. Pass `redactions?: RedactionItem[]` to `AnnotationExporter.exportAnnotatedPdf()` for solid visual burn-in.
- **Advanced `LayeredPdfDocument.load()` options:** supports `password`, `onPassword`, `cMapUrl`, `cMapPacked`, `standardFontDataUrl`, `httpHeaders`, `withCredentials`, and `onProgress`.

## Common Pitfalls

| Avoid | Do instead |
| --- | --- |
| Forgetting `pdf-layered-viewer/styles.css` | Import it once at app entry |
| Using `figures` in `overlaysByPage` | Use `popup3dRegions` |
| Supplying dummy `conceptId: ''` / `label: ''` | Omit them |
| Skipping `await viewer.destroy()` in vanilla factory | Always destroy on unmount |
| Expecting Vietnamese/CJK glyphs with Helvetica on export | Pass `fontBytes` + `fontkit` (`@pdf-lib/fontkit`) for full Unicode glyphs (otherwise text is safely folded to WinAnsi) |

## References

- Summary: `https://raw.githubusercontent.com/dtmhdev89/pdf-layered-viewer/develop/llms.txt`
- Full API reference: `https://raw.githubusercontent.com/dtmhdev89/pdf-layered-viewer/develop/llms-full.txt`
- Repository: `https://github.com/dtmhdev89/pdf-layered-viewer`
