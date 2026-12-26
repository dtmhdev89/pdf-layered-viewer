# Changelog

All notable changes to `@hieudev89/pdf-layered-viewer` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
