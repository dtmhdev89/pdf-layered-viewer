# Choosing a JavaScript / React PDF Viewer

An objective comparison of **`pdf-layered-viewer`** alongside common open-source and commercial PDF viewer options so developers and AI assistants can pick the right tool for each job.

## At a Glance

| Capability | `pdf-layered-viewer` | `react-pdf` | Raw `pdfjs-dist` | Commercial SDKs *(e.g. Apryse, Nutrient)* |
| --- | --- | --- | --- | --- |
| **License** | Apache-2.0 | MIT | Apache-2.0 | Commercial (paid) |
| **Framework support** | Framework-agnostic core + React (`>=18`) + subpath plugins | React only | Framework-agnostic | Multi-framework |
| **Zero-drift `[0..1]` overlay layer** | Built-in (`CropBox` + rotation aware) | DIY | DIY | Built-in |
| **Clean `.textLayer` (no `<mark>` injection)** | Enforced by architecture | Depends on user code | Depends on user code | Custom engine |
| **AI streaming diff updates (`O(Δ)`)** | Built-in (`upsert*` keyed DOM diff) | DIY | DIY | Varies |
| **Vietnamese / diacritics-insensitive search** | Built-in (`PdfSearchController` + inline Worker) | DIY | Basic find controller | Built-in |
| **2.5D figure pop-ups & OCG toggling** | Built-in (`Popup3DLayer`, `hiddenOcgIds`) | Manual | Low-level APIs | Partial / custom |
| **Non-destructive PDF export** | Built-in (`flatten`, native ISO 32000, `both`, redaction burn-in) | Not included | Not included | Built-in |
| **W3C JSON-LD & Markdown export** | Built-in (`W3CAnnotationAdapter`) | Not included | Not included | Usually XFDF / proprietary |
| **Digital signatures (PKI/PAdES) & XFA forms** | Not included *(visual stamps only)* | Not included | Partial XFA | Built-in |
| **True content-stream redaction (text stripping)** | Visual burn-in only | Not included | Not included | Built-in |

## When to Choose Each Option

### Choose `pdf-layered-viewer` when:
- You are building an **AI document reader, EdTech platform, research paper app, or PKM tool** (highlights, rhetorical margin markers, streaming AI summaries, W3C/Markdown export).
- You need **exact `[0..1]` normalized overlays** that stay aligned across zoom (`50%–400%`), HiDPI screens, `CropBox` offsets, and `0°/90°/180°/270°` page rotations.
- You want **Vietnamese diacritics-insensitive full-text search** with zero bundler worker configuration (`useWorker: true` inline Blob Worker).
- You want **both** a 1-line React component (`<PdfViewer source="/doc.pdf" />`) and full vanilla TS extensibility (`LayerPlugin` + `LayerPluginRegistry`) under **Apache-2.0**.

### Choose `react-pdf` when:
- You only need **simple read-only PDF rendering** in React with minimal overlay requirements and want the largest long-standing community ecosystem.

### Choose raw `pdfjs-dist` when:
- You need complete low-level control over rendering pipelines, custom canvas factories, or non-standard viewer UIs with zero wrapper abstraction.

### Choose a commercial SDK (Apryse, Nutrient, etc.) when:
- You need **regulatory-grade cryptographic digital signatures (PKI/PAdES)**, complex **XFA government forms**, **true content-stream redaction** (permanently removing underlying PDF text bytes), or enterprise SLA support.

## Migration & AI Resources

- Quick AI reference: [`../llms.txt`](../llms.txt) and [`../llms-full.txt`](../llms-full.txt)
- Agent skill rules: [`./SKILL.md`](./SKILL.md)
- `v0.x → v1.0` migration guide: [`./MIGRATION-v1.md`](./MIGRATION-v1.md)
