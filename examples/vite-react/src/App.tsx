import React, { useEffect, useMemo, useState } from 'react';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  AnnotationExporter,
  type HighlightItem,
  type InkStrokeItem,
  type InteractionTool,
  type Popup3DRegion,
  type StickyNoteItem,
} from '@hieudev89/pdf-layered-viewer';
import { PdfViewer } from '@hieudev89/pdf-layered-viewer/react';

async function createSamplePdfBytes(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const page1 = doc.addPage([612, 792]);
  page1.drawText('@hieudev89/pdf-layered-viewer Demo', {
    x: 60,
    y: 720,
    size: 22,
    font: bold,
    color: rgb(0.06, 0.09, 0.16),
  });
  page1.drawText('Zero-drift [0..1] CropBox overlays directly on pdfjs-dist.', {
    x: 60,
    y: 685,
    size: 13,
    font,
    color: rgb(0.2, 0.25, 0.33),
  });
  page1.drawText('Try switching Page / Continuous mode, zooming, or adding notes & ink.', {
    x: 60,
    y: 660,
    size: 11,
    font,
    color: rgb(0.35, 0.42, 0.5),
  });

  // Simple sample diagram box for the 2.5D Figure Pop-up demo
  page1.drawRectangle({
    x: 90,
    y: 340,
    width: 432,
    height: 220,
    color: rgb(0.94, 0.98, 1),
    borderColor: rgb(0.01, 0.52, 0.78),
    borderWidth: 2,
  });
  page1.drawText('Figure 1: Hover to lift in 2.5D CSS Perspective', {
    x: 130,
    y: 520,
    size: 14,
    font: bold,
    color: rgb(0.01, 0.41, 0.63),
  });
  page1.drawLine({ start: { x: 140, y: 390 }, end: { x: 260, y: 460 }, thickness: 3, color: rgb(0.05, 0.65, 0.91) });
  page1.drawLine({ start: { x: 260, y: 460 }, end: { x: 370, y: 420 }, thickness: 3, color: rgb(0.08, 0.72, 0.65) });
  page1.drawLine({ start: { x: 370, y: 420 }, end: { x: 470, y: 485 }, thickness: 3, color: rgb(0.39, 0.4, 0.95) });

  const page2 = doc.addPage([612, 792]);
  page2.drawText('Page 2 — Non-destructive Export & Virtualization', {
    x: 60,
    y: 720,
    size: 18,
    font: bold,
    color: rgb(0.06, 0.09, 0.16),
  });
  page2.drawText('Click "Export PDF" to save highlights, notes, and ink into a new copy.', {
    x: 60,
    y: 685,
    size: 12,
    font,
    color: rgb(0.25, 0.3, 0.38),
  });

  return doc.save();
}

export function App() {
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [mode, setMode] = useState<'page' | 'continuous'>('page');
  const [pageNumber, setPageNumber] = useState(1);
  const [numPages, setNumPages] = useState(1);
  const [scale, setScale] = useState(1.1);
  const [tool, setTool] = useState<InteractionTool>('select');
  const [highlights] = useState<HighlightItem[]>([
    { id: 'hl-1', page: 1, rects: [[0.095, 0.115, 0.68, 0.142]], color: '#facc15' },
  ]);
  const [notes, setNotes] = useState<StickyNoteItem[]>([
    {
      id: 'note-1',
      page: 1,
      position: [0.76, 0.13],
      text: 'Pinned note stays aligned at every zoom level',
      createdAt: new Date().toISOString(),
    },
  ]);
  const [inks, setInks] = useState<InkStrokeItem[]>([]);
  const [popup3dRegions] = useState<Popup3DRegion[]>([
    {
      id: 'fig-1',
      page: 1,
      normRect: [0.147, 0.293, 0.853, 0.571],
      title: 'Figure 1',
      elevationPx: 28,
    },
  ]);

  useEffect(() => {
    void createSamplePdfBytes().then(setPdfBytes);
  }, []);

  const overlaysByPage = useMemo(
    () => ({
      1: {
        highlights: highlights.filter((h) => h.page === 1),
        notes: notes.filter((n) => n.page === 1),
        inks: inks.filter((i) => i.page === 1),
        popup3dRegions: popup3dRegions.filter((r) => r.page === 1),
      },
      2: {
        highlights: highlights.filter((h) => h.page === 2),
        notes: notes.filter((n) => n.page === 2),
        inks: inks.filter((i) => i.page === 2),
        popup3dRegions: popup3dRegions.filter((r) => r.page === 2),
      },
    }),
    [highlights, notes, inks, popup3dRegions],
  );

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPdfBytes(new Uint8Array(await file.arrayBuffer()));
    setPageNumber(1);
  };

  const handleExport = async () => {
    if (!pdfBytes) return;
    const out = await AnnotationExporter.exportAnnotatedPdf({
      originalPdfBytes: pdfBytes,
      highlights,
      notes,
      inks,
    });
    const blob = new Blob([out], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'annotated-demo.pdf';
    a.click();
    URL.revokeObjectURL(url);
  };

  const callbacks = useMemo(
    () => ({
      onNoteCreate: (page: number, position: [number, number]) => {
        setNotes((prev) => [
          ...prev,
          {
            id: `note-${Date.now()}`,
            page,
            position,
            text: `Note on page ${page}`,
            createdAt: new Date().toISOString(),
          },
        ]);
      },
      onInkStrokeComplete: (page: number, points: [number, number][]) => {
        setInks((prev) => [...prev, { id: `ink-${Date.now()}`, page, points, color: '#ef4444' }]);
      },
    }),
    [],
  );

  if (!pdfBytes) return <div style={{ padding: 24 }}>Generating sample PDF…</div>;

  return (
    <div>
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 50,
          display: 'flex',
          flexWrap: 'wrap',
          gap: 8,
          alignItems: 'center',
          padding: '10px 16px',
          background: '#0f172a',
          color: '#f8fafc',
        }}
      >
        <strong>pdf-layered-viewer</strong>
        <button onClick={() => setMode(mode === 'page' ? 'continuous' : 'page')}>
          Mode: {mode}
        </button>
        {mode === 'page' && (
          <>
            <button onClick={() => setPageNumber((p) => Math.max(1, p - 1))}>Prev</button>
            <span>
              {pageNumber} / {numPages}
            </span>
            <button onClick={() => setPageNumber((p) => Math.min(numPages, p + 1))}>Next</button>
          </>
        )}
        <button onClick={() => setScale((s) => Math.max(0.6, +(s - 0.15).toFixed(2)))}>-</button>
        <span>{Math.round(scale * 100)}%</span>
        <button onClick={() => setScale((s) => Math.min(2.5, +(s + 0.15).toFixed(2)))}>+</button>
        <select value={tool} onChange={(e) => setTool(e.target.value as InteractionTool)}>
          <option value="select">Tool: select</option>
          <option value="note">Tool: note</option>
          <option value="ink">Tool: ink</option>
        </select>
        <button onClick={handleExport}>Export PDF</button>
        <label style={{ marginLeft: 'auto', fontSize: 13 }}>
          Open PDF: <input type="file" accept="application/pdf" onChange={handleFileChange} />
        </label>
      </header>

      <main style={{ padding: 16 }}>
        {mode === 'page' ? (
          <PdfViewer
            mode="page"
            source={pdfBytes}
            workerSrc={pdfWorkerUrl}
            pageNumber={pageNumber}
            scale={scale}
            tool={tool}
            highlights={highlights}
            notes={notes}
            inks={inks}
            popup3dRegions={popup3dRegions}
            callbacks={callbacks}
            onPageTurnRequest={(dir) =>
              setPageNumber((p) =>
                dir === 'next' ? Math.min(numPages, p + 1) : Math.max(1, p - 1),
              )
            }
            onDocumentLoaded={({ numPages: count }) => setNumPages(count)}
          />
        ) : (
          <PdfViewer
            mode="continuous"
            source={pdfBytes}
            workerSrc={pdfWorkerUrl}
            scale={scale}
            tool={tool}
            overlaysByPage={overlaysByPage}
            callbacks={callbacks}
            onDocumentLoaded={({ numPages: count }) => setNumPages(count)}
          />
        )}
      </main>
    </div>
  );
}
