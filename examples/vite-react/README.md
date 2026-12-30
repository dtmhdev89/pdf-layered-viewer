# Vite + React Example

[![Open in StackBlitz](https://developer.stackblitz.com/img/open_in_stackblitz.svg)](https://stackblitz.com/github/dtmhdev89/pdf-layered-viewer/tree/develop/examples/vite-react)

Interactive `v0.5.0` showcase demo featuring:
- Auto-generated 3-page sample PDF (including a 90°-rotated page to verify `.textLayer` alignment) + local PDF upload
- Toggle between `mode="page"`, `mode="continuous"`, and `1-Page` / `2-Page` spread
- `Fit W` / `Fit P` / fixed zoom + `90°` rotation + built-in keyboard shortcuts (`j`/`k`, `+`/`-`, `r`, `Cmd/Ctrl+Z`)
- Zotero-style themes (`light`, `sepia`, `dark`, `midnight`) with `preserveFigureColors`
- Interactive `Select`, `Note`, `Ink`, and `2.5D` marquee tools with **Undo / Redo** (`AnnotationHistory`)
- Highlight density modes (`minimal` / `clean` / `full`), layer visibility toggles, and simulated **AI streaming gloss** updates
- Quick search highlight + non-destructive **PDF (`flatten` / `native` / `both` + redaction burn-in)**, **W3C JSON-LD**, and **Markdown** preview exports

## Run

```bash
cd examples/vite-react
npm install
npm run dev
```
