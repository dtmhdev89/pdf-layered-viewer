# Changelog

All notable changes to `pdf-layered-viewer` (formerly `@hieudev89/pdf-layered-viewer`) will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.5.2] - 2027-01-02

### Added
- **Plugin registry (`LayerPluginRegistry`):** framework-agnostic registry managing `LayerPlugin` instances by ID with `register()`, `unregister()`, `enable()`, `disable()`, `toggle()`, `isEnabled()`, `list()`, `getActivePlugins()`, priority ordering, and `subscribe()`.
- **Background search options (`PdfSearchController`):** added optional `useWorker?: boolean` (disposable inline Blob Web Worker with zero bundler config and automatic Node/SSR fallback), `yieldEveryPages?: number`, and `indexAllPages(onProgress?, yieldEveryPages?)`.
- **v1.0 migration guide:** added `docs/MIGRATION-v1.md` (kept outside npm tarball) preparing for `pdfjs-dist@6`, `@cantoo/pdf-lib`, and Node `>=22.13.0 || >=24`.

### Fixed
- **Exact substring search highlights (`SvgOverlayLayer`):** switched search match highlighting from full `<span>` rects to DOM `Range` substring rects (skipping the redundant offset `blockNormRect` frame when exact DOM matches exist) and improved auto-scroll reliability using double-`requestAnimationFrame`.

## [0.5.1] - 2026-12-31

### Changed
- Upgraded `examples/vite-react` to a modern 3-page interactive showcase (themes, `fit-width`/`fit-page`, `1-Page`/`2-Page` spread, rotated page 3, Undo/Redo, AI streaming gloss simulation, W3C JSON-LD / Markdown preview, PDF `flatten`/`native`/`both` + redaction burn-in export).
- Bumped `examples/vite-react` dependency from `^0.3.0` to `^0.5.0` and fixed strict `BlobPart` typing for TypeScript 5.7+.

### Docs
- Added **Open in StackBlitz** badge to `README.md` and `examples/vite-react/README.md`.

## [0.5.0] - 2026-12-29

### Added
- **Streaming overlay diff API (`SvgOverlayLayer`):** keyed DOM diffing keeps unchanged highlight, keyword, gloss, ink, and note nodes intact (and preserves live drawing strokes while streaming). Added `upsertHighlight()`, `upsertPageKeyword()`, `upsertParagraphGloss()`, and `removeOverlayItem()`.
- **Full-text search engine (`PdfSearchController` & `foldDiacritics`):** lazy cached per-page text indexing with regex, case sensitivity, fuzzy edit-distance fallback, **Vietnamese diacritics-insensitive matching** (`đ`/`Đ` + tone marks), `nextMatch()` / `prevMatch()` wrap-around, `onProgress`, `maxResults`, and `toSearchHighlightTarget()`.
- **Optional sub-path plugins (`pdf-layered-viewer/plugins`):** keeping core lean with three standalone modules:
  - `RedactionLayer` — preview & confirmed redaction overlays with optional marquee drawing and ARIA support.
  - `StampLayer` — draggable approval stamps and image signatures with rotation & signer metadata.
  - `createMinimap()` / `computeMinimapRatio()` — document-wide density rail for highlights, notes, search hits, redactions, and stamps with click-to-jump navigation.
- **Additive redaction burn-in (`AnnotationExporter`):** optional `redactions?: RedactionItem[]` renders solid opaque rectangles on exported PDFs.
- **Styles:** minimal CSS for `.cr-pdf-minimap`, `.cr-pdf-redaction-box:focus-visible`, and `.cr-pdf-stamp-item:focus-visible`.
- **Pre-`v1.0.0` contract tests:** added `LayeredPdfPageView.test.ts` (canvas/HiDPI, `page.render`, `TextLayer`, plugin lifecycle, `createThumbnailView`, and `viewer.css` rotation guard), `createViewer.test.ts`, and expanded `LayeredPdfDocument.test.ts` & `AnnotationExporter.test.ts`.

## [0.4.0] - 2026-12-28

### Added
- **Responsive scale modes & `ResizeObserver`:** optional `scaleMode?: number | 'fit-width' | 'fit-page' | 'auto'` on `LayeredPdfViewer` and `ContinuousPdfViewer`, plus pure `computeEffectiveScale()` helper.
- **Reader themes / smart dark mode:** optional `theme?: 'light' | 'sepia' | 'dark' | 'midnight'` and `preserveFigureColors?: boolean` (default `true`, Zotero-style double-invert on lifted 2.5D figure bitmaps).
- **Two-page spread mode:** optional `spread?: 'single' | 'two-page'` on `LayeredPdfViewer` and pure `getSpreadPages()` helper (cover page 1 solo, then `[2, 3]`, `[4, 5]`, ...).
- **Framework-agnostic Undo/Redo stack:** `AnnotationHistory` (`push`, `undo`, `redo`, `canUndo`, `canRedo`, `current`, `reset`).
- **Large-PDF cache & thumbnails:** `LruBitmapCache<K, V>` (with `onEvict` cleanup hook) and `createThumbnailView(doc, pageNumber, options?)`.
- **Opt-in keyboard shortcuts & a11y:** optional `enableShortcuts` (`j`/`k`, `PageUp`/`PageDown`, `+`/`-`/`0`, `r`/`R`, `Cmd/Ctrl+Z`, `Esc`), ARIA labels and keyboard activation on sticky notes & 2.5D pop-up cards, `:focus-visible` outlines.
- **Touch/stylus improvements:** automatic `touch-action: none` for `ink`/`marquee3d` tools, optional `pressures?: number[]` on `InkStrokeItem`, and additive `onInkCompleteWithPressure` callback.
- Additive `rotation`, `rotateCw`/`rotateCcw`/`resetRotation`, `theme`/`setTheme`, `scaleMode`/`setScaleMode` in `usePdfViewer()`.

### Changed
- Disabled `sourceMap` and `declarationMap` in `tsconfig.json` (`declaration: true` retained), cutting published tarball size by ~34% while preserving full `.d.ts` types and JSDoc.

## [0.3.2] - 2026-12-27

### Fixed
- **Rotated `.textLayer` alignment (`BUG-02`):** replaced `inset: 0` with `left: 0; top: 0` and added `data-main-rotation="90" | "180" | "270"` CSS transform rules in `src/styles/viewer.css` and `LayeredPdfPageView.ts` so native text selection rotates cleanly with the rendered PDF canvas.
- **Markdown export formatting (`BUG-03`):** inserted a blank line after paragraph gloss bullet lists before subsequent highlight blockquotes in `W3CAnnotationAdapter.toMarkdown()`.
- **Example typo (`BUG-01`):** corrected `onInkStrokeComplete` → `onInkComplete` and added strict callback typing in `examples/vite-react/src/App.tsx`.

### Docs
- Documented exact `SvgOverlayCallbacks` & `Popup3DCallbacks` signatures in `llms-full.txt` and `docs/SKILL.md` (`BUG-01`).
- Added Vite TypeScript `src/vite-env.d.ts` (`/// <reference types="vite/client" />`) note to `README.md`, `docs/SKILL.md`, and `examples/vite-react/` (`BUG-04`).

## [0.3.1] - 2026-12-27

### Added
- **API stability & packaging gates** (Go-style backwards-compatibility workflow):
  - `publint` (`npm run check:pkg`) and `@arethetypeswrong/cli` (`npm run check:types-pkg`, `--profile esm-only --exclude-entrypoints ./styles.css`).
  - `@microsoft/api-extractor` baseline report (`etc/pdf-layered-viewer.api.md`) with `npm run api:check` and `npm run api:update`.
  - Type-contract test suite (`src/public-api.test.ts`) using Vitest `expectTypeOf`.
- Wired all three checks into `prepublishOnly`, `.github/workflows/ci.yml`, and `.github/workflows/publish.yml`.

## [0.3.0] - 2026-12-27

### Added
- **Native PDF Annotations Export** (`mode: 'flatten' | 'native' | 'both'`, optional `author`): `AnnotationExporter` now writes editable ISO 32000 `/Highlight` (with `QuadPoints`), `/Text` sticky note, and `/Ink` annotation dictionaries honoring `CropBox` offsets and clockwise rotation.
- **W3C Web Annotation JSON-LD & Markdown Adapter** (`W3CAnnotationAdapter.toW3C`, `fromW3C`, `toMarkdown`): bidirectional conversion with `TextQuoteSelector`, media-fragment `FragmentSelector`, lossless `PdfNormRectsSelector`, and Obsidian/Notion-ready Markdown export.
- **`LinkLayer` plugin** (`src/layers/LinkLayer.ts` + `isSafeExternalUrl`): optional standalone `LayerPlugin` for clickable internal PDF page links and sanitized external URLs (`http:`, `https:`, `mailto:`) without mutating `.textLayer`.
- **Headless `usePdfViewer()` hook & optional `<PdfToolbar />`** in `pdf-layered-viewer/react`.

## [0.2.1] - 2026-12-27

### Changed
- Renamed package from `@hieudev89/pdf-layered-viewer` to unscoped **`pdf-layered-viewer`** for cleaner, neutral adoption across teams and enterprises.
- Updated imports, docs (`README.md`, `llms.txt`, `llms-full.txt`, `docs/SKILL.md`, `docs/architecture.svg`), `context7.json`, JSDoc examples, and `examples/vite-react/` to `pdf-layered-viewer`.

## [0.2.0] - 2026-12-27

### Added
- Rotation-aware `CoordinateMapper` helpers (`normalizeRotation`, `rotateNormPoint`, `unrotateNormPoint`, `rotateNormRect`, `unrotateNormRect`, `normToPdfCropBoxSpace`, `normPointToPdfCropBoxSpace`) and optional `rotation` on `LayeredPageOptions`.
- `AnnotationExporter` now honors each page's `CropBox` offset and clockwise rotation (`0/90/180/270`), supports optional custom Unicode fonts (`fontBytes` + `fontkit`), and exports `sanitizeWinAnsiText()` for safe built-in WinAnsi fallback (Vietnamese/CJK/emoji).
- Extended `LayeredPdfDocument.load()` options (`password`, `onPassword`, `cMapUrl`, `cMapPacked`, `standardFontDataUrl`, `httpHeaders`, `withCredentials`, `onProgress`) and added `getPageDimensions()`.
- Runnable `examples/vite-react/` demo app, `docs/SKILL.md` agent rules snippet, and `context7.json` indexing configuration.

### Changed
- `Popup3DLayer` now lazily creates cropped bitmaps on first hover and caches `toDataURL('image/png')` on first click (eliminating eager PNG encoding during render).
- `ContinuousPdfViewer` now auto-discovers per-page dimensions via `getPageDimensions()` when `pageDimensions` is omitted, and keeps `LayeredPdfPageView` mounted across zoom / OCG toggles for smoother, flicker-free re-rendering.

## [0.1.2] - 2026-12-27

### Added
- Unified `<PdfViewer mode="page" | "continuous" />` React component in `@hieudev89/pdf-layered-viewer/react`.
- One-call framework-agnostic `createLayeredPdfViewer(target, options)` factory in `@hieudev89/pdf-layered-viewer`.
- Official baseline stylesheet exported as `@hieudev89/pdf-layered-viewer/styles.css` for `.textLayer` and overlay alignment.
- `LayerVisibilityInput`, `PageOverlayData`, `normalizeVisibility()`, `getHiddenOcgKey()`, and `DEFAULT_VISIBILITY` helpers.
- AI-ready documentation (`llms.txt` and `llms-full.txt`), JSDoc `@example` annotations on public APIs, and expanded `README.md` (3-tier Quick Start, Next.js guide, canonical recipes, anti-patterns).
- `"sideEffects": ["*.css"]` and expanded npm discovery `keywords`.

### Changed
- **Backward-compatible zero-config defaults:** `LayeredPdfViewer`, `ContinuousPdfViewer`, and `PdfViewer` now work with just `source` (`defaultPage = 1`, `scale = 1.2`, optional partial `visibility`, optional `overlaysByPage`).
- `hiddenOcgIds` now accepts any `Iterable<string>` (e.g. `string[]` or `Set<string>`) across `LayerVisibilityInput`, `LayeredPdfDocument`, and `LayeredPdfPageView`.
- `conceptId` and `label` are now optional on `HighlightItem` (each ungrouped highlight renders independently in `minimal` density mode).
- `PageOverlayPayload` now prefers `popup3dRegions` (`figures` retained as a `@deprecated` alias).

### Fixed
- Fixed `PDFDocumentProxy` memory leak when `LayeredPdfViewer` or `ContinuousPdfViewer` unmounts (always calls `doc.destroy()`).
- Fixed potential stale `onDocumentLoaded` closures in React viewers and avoided unnecessary overlay re-renders from inline `visibility` objects/arrays.
- Added error UI state when loading a PDF fails in `ContinuousPdfViewer`.

## [0.1.1] - 2026-12-27

### Added
- Multi-layer isometric architecture diagram (`docs/architecture.svg`) and npm/CI/license badges in `README.md`.
- Expanded unit test suite covering `CoordinateMapper`, `AnnotationExporter`, `SvgOverlayLayer` helpers, and `LayeredPdfDocument` (31 tests across 4 test files).

### Changed
- Included `CHANGELOG.md` in published npm package files (`package.json#files`).
- Migrated `.github/workflows/publish.yml` to tokenless npm Trusted Publishing (OIDC) with `npm@latest`.

## [0.1.0] - 2026-12-26

### Added
- `LayeredPdfDocument` facade over `pdfjs-dist` with Optional Content Groups (OCG) and outline extraction.
- `LayeredPdfPageView` imperative renderer with HiDPI base canvas, native `TextLayer`, edge-peel page turn animations, and pluggable `LayerPlugin` lifecycle.
- `CoordinateMapper` for zero-drift `[0..1]` Top-Left coordinate conversion relative to PDF CropBox.
- `SvgOverlayLayer` supporting semantic highlights (`minimal` / `clean` / `full` density), keywords, paragraph comprehension markers, topic sentence spotlights, sticky notes (draggable), ink strokes, marquee 3D selection, and search highlights.
- `Popup3DLayer` for isolated 2.5D perspective figure pop-ups cropped from the rendered canvas.
- `AnnotationExporter` built on `pdf-lib` for non-destructive export of highlights, sticky notes, and ink strokes.
- React adapters via `@hieudev89/pdf-layered-viewer/react`: `LayeredPdfViewer` and virtualized `ContinuousPdfViewer`.
- `ViewerLabels` and `DEFAULT_FACET_STYLES` / `resolveFacetStyle` for localization overrides with English defaults.
