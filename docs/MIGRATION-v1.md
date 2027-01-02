# Migrating from `0.x` to `1.0.0`

This guide summarizes the planned breaking changes and upgrade steps for **`pdf-layered-viewer@1.0.0`**.

> Most Tier 1 (`<PdfViewer source="/doc.pdf" />`) and Tier 2 (`createLayeredPdfViewer()`, `usePdfViewer()`, overlays, exporters) consumers require **zero application code changes**.

## 1. Runtime Requirement (Node.js)

`v1.0.0` upgrades `pdfjs-dist` from `4.10.38` to **`6.5.438`**, which requires:

```text
node >= 22.13.0 || >= 24
```

- Upgrade CI matrices and SSR build environments off Node 18 / 20 before upgrading to `v1.0.0`.
- `pdf.worker.min.mjs` remains at the same path (`pdfjs-dist/build/pdf.worker.min.mjs`).

## 2. CSS & `.textLayer` Alignment

`pdfjs-dist@6` replaced `--scale-factor` with `--total-scale-factor`, `--scale-round-x`, `--scale-round-y`, `--font-height`, `--scale-x`, and `--rotate`.

- If you import **`pdf-layered-viewer/styles.css`**, you get all updated rules automatically (including rotated-page alignment for `data-main-rotation="90" | "180" | "270"`).
- If you maintain custom `.cr-pdf-text-layer` overrides, verify they do **not** re-introduce `inset: 0` or remove `--total-scale-factor`.

## 3. Tier 3 Power-User Typings (`LayeredPdfDocument`)

Only two public members expose `pdfjs-dist` types directly:
- `doc.doc` (`PDFDocumentProxy`)
- `doc.getPage(pageNumber)` (`Promise<PDFPageProxy>`)

If your app calls `page.render(...)` directly on `doc.getPage()`, note that `pdfjs-dist@6` requires an explicit `canvas` property in `RenderParameters`:

```ts
// Before (pdfjs-dist v4)
await page.render({ canvasContext: ctx, viewport }).promise;

// After (pdfjs-dist v6)
await page.render({ canvas: null, canvasContext: ctx, viewport }).promise;
```

*(Built-in `LayeredPdfPageView` and `createThumbnailView()` handle this internally.)*

## 4. Internal PDF Export Engine (`pdf-lib` → `@cantoo/pdf-lib`)

`AnnotationExporter` migrates internally from unmaintained `pdf-lib@1.17.1` to **`@cantoo/pdf-lib@2.11.1`** (MIT, `fflate` instead of `pako@1.0.11`, `tslib >= 2`).

- **Zero public API change** on `AnnotationExporter`.
- If you pass a custom `fontkit` instance alongside `fontBytes` for Vietnamese/CJK notes, consider upgrading from `@pdf-lib/fontkit` to **`@cantoo/fontkit`**.
- `@cantoo/pdf-lib` defaults to AES-256 (Rev 6) encryption and blocks legacy RC4 unless explicitly allowed.

## 5. Deprecated Alias Cleanup

Replace the deprecated `figures` field in `PageOverlayData` / `overlaysByPage` with `popup3dRegions`:

```diff
- overlaysByPage={{ 1: { figures: regions } }}
+ overlaysByPage={{ 1: { popup3dRegions: regions } }}
```

## 6. Upgrade Verification Checklist

```bash
npm install pdf-layered-viewer@1
npm run typecheck
npm test
npm run build
```

Manually verify one normal page and one `90°`-rotated page in your browser to confirm `.textLayer` text selection and overlay alignment.
