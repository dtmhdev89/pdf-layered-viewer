import React, { useEffect, useMemo, useRef, useState } from 'react';
import { degrees, PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  AnnotationExporter,
  AnnotationHistory,
  W3CAnnotationAdapter,
  type HighlightDensityMode,
  type HighlightItem,
  type InkStrokeItem,
  type InteractionTool,
  type PageSpreadMode,
  type ParagraphGlossItem,
  type Popup3DCallbacks,
  type Popup3DRegion,
  type ReaderTheme,
  type RedactionItem,
  type ScaleMode,
  type SearchHighlightTarget,
  type StickyNoteItem,
  type SvgOverlayCallbacks,
} from 'pdf-layered-viewer';
import { PdfViewer } from 'pdf-layered-viewer/react';

async function createSamplePdfBytes(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  // Page 1: Hero + highlights + 2.5D Figure chart + rhetorical glosses
  const page1 = doc.addPage([612, 792]);
  page1.drawRectangle({ x: 0, y: 742, width: 612, height: 50, color: rgb(0.06, 0.09, 0.16) });
  page1.drawText('pdf-layered-viewer  •  Interactive Showcase', {
    x: 52,
    y: 760,
    size: 16,
    font: bold,
    color: rgb(0.97, 0.98, 1),
  });
  page1.drawText('v0.5.0', {
    x: 520,
    y: 762,
    size: 11,
    font: bold,
    color: rgb(0.22, 0.74, 0.97),
  });

  page1.drawText('Zero-drift [0..1] CropBox overlays directly on pdfjs-dist.', {
    x: 52,
    y: 695,
    size: 15,
    font: bold,
    color: rgb(0.06, 0.09, 0.16),
  });
  page1.drawText(
    'Every highlight, sticky note, ink stroke, and 2.5D figure pop-up stays pixel-locked',
    { x: 52, y: 668, size: 11, font, color: rgb(0.25, 0.3, 0.38) },
  );
  page1.drawText(
    'across zoom levels, CropBox offsets, HiDPI displays, and rotated PDF pages.',
    { x: 52, y: 650, size: 11, font, color: rgb(0.25, 0.3, 0.38) },
  );

  // Vector chart box for 2.5D Figure Pop-up demo
  page1.drawRectangle({
    x: 68,
    y: 350,
    width: 476,
    height: 250,
    color: rgb(0.95, 0.98, 1),
    borderColor: rgb(0.01, 0.52, 0.78),
    borderWidth: 2,
  });
  page1.drawText('Figure 1: Hover to lift in 2.5D Perspective (preserved in Dark Mode)', {
    x: 92,
    y: 572,
    size: 12,
    font: bold,
    color: rgb(0.01, 0.41, 0.63),
  });
  const bars = [
    { x: 110, h: 68, label: 'v0.1', color: rgb(0.58, 0.64, 0.72) },
    { x: 185, h: 98, label: 'v0.2', color: rgb(0.22, 0.74, 0.97) },
    { x: 260, h: 126, label: 'v0.3', color: rgb(0.08, 0.72, 0.65) },
    { x: 335, h: 152, label: 'v0.4', color: rgb(0.39, 0.4, 0.95) },
    { x: 410, h: 174, label: 'v0.5', color: rgb(0.01, 0.52, 0.78) },
  ];
  for (const b of bars) {
    page1.drawRectangle({ x: b.x, y: 392, width: 48, height: b.h, color: b.color });
    page1.drawText(b.label, { x: b.x + 12, y: 374, size: 10, font: bold, color: rgb(0.2, 0.25, 0.33) });
  }
  page1.drawLine({
    start: { x: 96, y: 392 },
    end: { x: 492, y: 392 },
    thickness: 1.5,
    color: rgb(0.39, 0.45, 0.55),
  });

  page1.drawText('Key takeaways for AI reading apps:', {
    x: 52,
    y: 300,
    size: 13,
    font: bold,
    color: rgb(0.06, 0.09, 0.16),
  });
  page1.drawText('1. Clean native TextLayer — never mutates PDF.js DOM spans.', {
    x: 68,
    y: 274,
    size: 11,
    font,
    color: rgb(0.25, 0.3, 0.38),
  });
  page1.drawText('2. Keyed streaming diff updates keep live ink strokes untouched.', {
    x: 68,
    y: 254,
    size: 11,
    font,
    color: rgb(0.25, 0.3, 0.38),
  });
  page1.drawText('3. Optional subpath plugins keep core bundles lightweight.', {
    x: 68,
    y: 234,
    size: 11,
    font,
    color: rgb(0.25, 0.3, 0.38),
  });

  // Page 2: Notes, Ink, Export, Redaction demo
  const page2 = doc.addPage([612, 792]);
  page2.drawText('Page 2 — Annotations, Export & Interoperability', {
    x: 52,
    y: 720,
    size: 18,
    font: bold,
    color: rgb(0.06, 0.09, 0.16),
  });
  page2.drawText(
    'Try drawing with the Ink tool, placing Sticky Notes, and testing Undo / Redo.',
    { x: 52, y: 688, size: 11, font, color: rgb(0.25, 0.3, 0.38) },
  );
  page2.drawText(
    'Export produces flattened visuals, editable ISO 32000 native PDF annotations, or both.',
    { x: 52, y: 668, size: 11, font, color: rgb(0.25, 0.3, 0.38) },
  );
  page2.drawRectangle({
    x: 52,
    y: 540,
    width: 508,
    height: 92,
    color: rgb(0.97, 0.98, 0.99),
    borderColor: rgb(0.8, 0.84, 0.88),
    borderWidth: 1,
  });
  page2.drawText('Freehand Sketch Area (pick "Ink" tool above)', {
    x: 70,
    y: 608,
    size: 11,
    font: bold,
    color: rgb(0.4, 0.45, 0.55),
  });
  page2.drawText('Sample Confidential Field:  SSN 123-45-6789  (burned on PDF export)', {
    x: 52,
    y: 486,
    size: 11,
    font,
    color: rgb(0.55, 0.12, 0.12),
  });

  // Page 3: Rotated 90° page (verifies BUG-02 alignment!)
  const page3 = doc.addPage([612, 792]);
  page3.setRotation(degrees(90));
  page3.drawText('Page 3 — Rotated 90° Landscape Alignment', {
    x: 60,
    y: 700,
    size: 18,
    font: bold,
    color: rgb(0.06, 0.09, 0.16),
  });
  page3.drawText(
    'Drag across this sentence to verify native TextLayer selection aligns after 90° rotation.',
    { x: 60, y: 664, size: 12, font, color: rgb(0.2, 0.25, 0.33) },
  );

  return doc.save();
}

const INITIAL_HIGHLIGHTS: HighlightItem[] = [
  {
    id: 'hl-1',
    page: 1,
    rects: [[0.082, 0.102, 0.725, 0.128]],
    color: '#facc15',
    label: 'Zero-drift normalized coordinates',
  },
  {
    id: 'hl-2',
    page: 3,
    rects: [[0.088, 0.132, 0.65, 0.17]],
    color: '#38bdf8',
    label: 'Rotated TextLayer check',
  },
];

const INITIAL_NOTES: StickyNoteItem[] = [
  {
    id: 'note-1',
    page: 1,
    position: [0.81, 0.115],
    text: 'Anchored in [0..1] CropBox space — zero drift at any zoom!',
    createdAt: new Date().toISOString(),
  },
];

const INITIAL_GLOSSES: ParagraphGlossItem[] = [
  {
    id: 'gloss-1',
    page: 1,
    blockId: 'b1',
    facet: 'definition',
    rheme: 'Normalized [0..1] coordinates guarantee pixel-locked overlays.',
    anchorY: 0.148,
    blockRect: [0.08, 0.14, 0.88, 0.2],
  },
  {
    id: 'gloss-2',
    page: 1,
    blockId: 'b2',
    facet: 'mechanism',
    rheme: 'Keyed DOM diffing updates streaming AI glosses without flickering.',
    anchorY: 0.65,
    blockRect: [0.08, 0.62, 0.88, 0.72],
  },
];

const SAMPLE_REDACTIONS: RedactionItem[] = [
  {
    id: 'red-1',
    page: 2,
    rects: [[0.355, 0.37, 0.485, 0.395]],
    reason: 'PII',
    color: '#0f172a',
    confirmed: true,
  },
];

export function App() {
  const historyRef = useRef<AnnotationHistory | null>(null);
  if (!historyRef.current) {
    historyRef.current = new AnnotationHistory(
      {
        highlights: INITIAL_HIGHLIGHTS,
        notes: INITIAL_NOTES,
        inks: [],
      },
      { maxEntries: 50 },
    );
  }

  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [mode, setMode] = useState<'page' | 'continuous'>('page');
  const [spread, setSpread] = useState<PageSpreadMode>('single');
  const [pageNumber, setPageNumber] = useState(1);
  const [numPages, setNumPages] = useState(3);
  const [scaleMode, setScaleMode] = useState<ScaleMode>(1.0);
  const [rotation, setRotation] = useState<number | undefined>(undefined);
  const [theme, setTheme] = useState<ReaderTheme>('light');
  const [preserveFigureColors, setPreserveFigureColors] = useState(true);
  const [tool, setTool] = useState<InteractionTool>('select');
  const [density, setDensity] = useState<HighlightDensityMode>('full');
  const [showSidebar, setShowSidebar] = useState(true);
  const [showHighlights, setShowHighlights] = useState(true);
  const [showNotes, setShowNotes] = useState(true);
  const [showInks, setShowInks] = useState(true);
  const [showPopup3d, setShowPopup3d] = useState(true);
  const [searchText, setSearchText] = useState('');
  const [searchHighlight, setSearchHighlight] = useState<SearchHighlightTarget | null>(null);
  const [glosses, setGlosses] = useState<ParagraphGlossItem[]>(INITIAL_GLOSSES);

  const [highlights, setHighlights] = useState<HighlightItem[]>(INITIAL_HIGHLIGHTS);
  const [notes, setNotes] = useState<StickyNoteItem[]>(INITIAL_NOTES);
  const [inks, setInks] = useState<InkStrokeItem[]>([]);
  const [popup3dRegions, setPopup3dRegions] = useState<Popup3DRegion[]>([
    {
      id: 'fig-1',
      page: 1,
      normRect: [0.111, 0.242, 0.889, 0.558],
      title: 'Figure 1 — Adoption Roadmap',
      elevationPx: 30,
    },
  ]);

  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [modal, setModal] = useState<{ title: string; content: string } | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2400);
  };

  useEffect(() => {
    void createSamplePdfBytes().then(setPdfBytes);
  }, []);

  const commitAnnotations = (next: {
    highlights: HighlightItem[];
    notes: StickyNoteItem[];
    inks: InkStrokeItem[];
  }) => {
    historyRef.current?.push(next);
    setHighlights(next.highlights);
    setNotes(next.notes);
    setInks(next.inks);
    setCanUndo(Boolean(historyRef.current?.canUndo));
    setCanRedo(Boolean(historyRef.current?.canRedo));
  };

  const handleUndo = () => {
    const snap = historyRef.current?.undo();
    if (!snap) return;
    setHighlights(snap.highlights);
    setNotes(snap.notes);
    setInks(snap.inks);
    setCanUndo(Boolean(historyRef.current?.canUndo));
    setCanRedo(Boolean(historyRef.current?.canRedo));
    notify('Undid last change');
  };

  const handleRedo = () => {
    const snap = historyRef.current?.redo();
    if (!snap) return;
    setHighlights(snap.highlights);
    setNotes(snap.notes);
    setInks(snap.inks);
    setCanUndo(Boolean(historyRef.current?.canUndo));
    setCanRedo(Boolean(historyRef.current?.canRedo));
    notify('Redid change');
  };

  const visibility = useMemo(
    () => ({
      semanticHighlights: showHighlights,
      stickyNotes: showNotes,
      inkStrokes: showInks,
      popup3d: showPopup3d,
    }),
    [showHighlights, showNotes, showInks, showPopup3d],
  );

  const overlaysByPage = useMemo(() => {
    const map: Record<
      number,
      {
        highlights: HighlightItem[];
        notes: StickyNoteItem[];
        inks: InkStrokeItem[];
        paragraphGlosses: ParagraphGlossItem[];
        popup3dRegions: Popup3DRegion[];
      }
    > = {};
    for (let p = 1; p <= numPages; p++) {
      map[p] = {
        highlights: highlights.filter((h) => h.page === p),
        notes: notes.filter((n) => n.page === p),
        inks: inks.filter((i) => i.page === p),
        paragraphGlosses: glosses.filter((g) => g.page === p),
        popup3dRegions: popup3dRegions.filter((r) => r.page === p),
      };
    }
    return map;
  }, [numPages, highlights, notes, inks, glosses, popup3dRegions]);

  const callbacks = useMemo<SvgOverlayCallbacks & Popup3DCallbacks>(
    () => ({
      onNoteCreate: (page, position) => {
        const nextNote: StickyNoteItem = {
          id: `note-${Date.now()}`,
          page,
          position,
          text: `Note on page ${page}`,
          createdAt: new Date().toISOString(),
        };
        commitAnnotations({ highlights, notes: [...notes, nextNote], inks });
        notify(`Added note on page ${page}`);
      },
      onNoteClick: (note) => notify(`📝 ${note.text}`),
      onInkComplete: (page, points) => {
        const nextInk: InkStrokeItem = {
          id: `ink-${Date.now()}`,
          page,
          points,
          color: '#ef4444',
        };
        commitAnnotations({ highlights, notes, inks: [...inks, nextInk] });
        notify(`Saved ink stroke on page ${page}`);
      },
      onMarquee3DComplete: (page, normRect) => {
        const nextRegion: Popup3DRegion = {
          id: `fig-${Date.now()}`,
          page,
          normRect,
          title: `Custom 2.5D Crop (p.${page})`,
          elevationPx: 26,
        };
        setPopup3dRegions((prev) => [...prev, nextRegion]);
        setTool('select');
        notify('Created new 2.5D pop-up region');
      },
      onRegionClick: (region) => notify(`🧊 Clicked ${region.title}`),
      onParagraphGlossClick: (g) => notify(`✨ ${g.facet.toUpperCase()}: ${g.rheme}`),
    }),
    [highlights, notes, inks],
  );

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPdfBytes(new Uint8Array(await file.arrayBuffer()));
    setPageNumber(1);
    notify(`Loaded ${file.name}`);
  };

  const handleExportPdf = async (exportMode: 'flatten' | 'native' | 'both') => {
    if (!pdfBytes) return;
    const out = await AnnotationExporter.exportAnnotatedPdf({
      originalPdfBytes: pdfBytes,
      highlights,
      notes,
      inks,
      mode: exportMode,
      author: 'pdf-layered-viewer demo',
      redactions: SAMPLE_REDACTIONS,
    });
    const blob = new Blob([new Uint8Array(out)], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `layered-demo-${exportMode}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
    notify(`Exported PDF (${exportMode})`);
  };

  const handleShowW3C = () => {
    const list = W3CAnnotationAdapter.toW3C({
      source: 'demo.pdf',
      highlights,
      notes,
      glosses,
    });
    setModal({ title: 'W3C Web Annotation JSON-LD', content: JSON.stringify(list, null, 2) });
  };

  const handleShowMarkdown = () => {
    const md = W3CAnnotationAdapter.toMarkdown({
      title: 'pdf-layered-viewer Demo Notes',
      highlights,
      notes,
      glosses,
    });
    setModal({ title: 'Markdown Export (Obsidian / Notion)', content: md });
  };

  const handleStreamGloss = () => {
    const id = 'gloss-stream';
    const chunks = [
      'Streaming AI summary',
      'Streaming AI summary — updating in place',
      'Streaming AI summary — keyed diff keeps live ink & highlights untouched!',
    ];
    chunks.forEach((text, i) => {
      window.setTimeout(() => {
        setGlosses((prev) => {
          const item: ParagraphGlossItem = {
            id,
            page: 1,
            blockId: 'b-stream',
            facet: 'warning',
            rheme: text,
            anchorY: 0.72,
            blockRect: [0.08, 0.7, 0.88, 0.78],
          };
          const exists = prev.some((g) => g.id === id);
          return exists ? prev.map((g) => (g.id === id ? item : g)) : [...prev, item];
        });
      }, i * 550);
    });
    notify('Streaming gloss chunk on page 1…');
  };

  const zoomStep = (delta: number) => {
    setScaleMode((cur) => {
      const base = typeof cur === 'number' ? cur : 1.0;
      return Math.max(0.5, Math.min(2.6, +(base + delta).toFixed(2)));
    });
  };

  if (!pdfBytes) {
    return (
      <div className="app-shell" data-theme={theme} style={{ display: 'grid', placeItems: 'center' }}>
        <p style={{ color: 'var(--ui-muted)', fontSize: 14 }}>Generating interactive sample PDF…</p>
      </div>
    );
  }

  return (
    <div className="app-shell" data-theme={theme}>
      <header className="topbar">
        <div className="brand">
          <span>📄 pdf-layered-viewer</span>
          <span className="brand-badge">v0.5.0</span>
        </div>

        <div className="toolbar-group" role="group" aria-label="View mode">
          <button
            className={`btn ${mode === 'page' ? 'is-active' : ''}`}
            onClick={() => setMode('page')}
          >
            Page
          </button>
          <button
            className={`btn ${mode === 'continuous' ? 'is-active' : ''}`}
            onClick={() => setMode('continuous')}
          >
            Continuous
          </button>
          {mode === 'page' && (
            <button
              className={`btn ${spread === 'two-page' ? 'is-active' : ''}`}
              onClick={() => setSpread((s) => (s === 'single' ? 'two-page' : 'single'))}
              title="Toggle two-page spread"
            >
              {spread === 'two-page' ? '2-Page' : '1-Page'}
            </button>
          )}
        </div>

        {mode === 'page' && (
          <div className="toolbar-group">
            <button
              className="btn"
              onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
              disabled={pageNumber <= 1}
            >
              ‹
            </button>
            <span className="metric-pill">
              {pageNumber} / {numPages}
            </span>
            <button
              className="btn"
              onClick={() => setPageNumber((p) => Math.min(numPages, p + 1))}
              disabled={pageNumber >= numPages}
            >
              ›
            </button>
          </div>
        )}

        <div className="toolbar-group">
          <button className="btn" onClick={() => zoomStep(-0.15)} title="Zoom out">
            −
          </button>
          <span className="metric-pill">
            {typeof scaleMode === 'number' ? `${Math.round(scaleMode * 100)}%` : scaleMode}
          </span>
          <button className="btn" onClick={() => zoomStep(0.15)} title="Zoom in">
            +
          </button>
          <button
            className={`btn ${scaleMode === 'fit-width' ? 'is-active' : ''}`}
            onClick={() => setScaleMode('fit-width')}
          >
            Fit W
          </button>
          <button
            className={`btn ${scaleMode === 'fit-page' ? 'is-active' : ''}`}
            onClick={() => setScaleMode('fit-page')}
          >
            Fit P
          </button>
          <button
            className="btn"
            onClick={() => setRotation((r) => (((r ?? 0) + 90) % 360))}
            title="Rotate 90° clockwise"
          >
            ↻
          </button>
        </div>

        <div className="toolbar-group" role="group" aria-label="Interaction tool">
          {(['select', 'note', 'ink', 'marquee3d'] as InteractionTool[]).map((t) => (
            <button
              key={t}
              className={`btn ${tool === t ? 'is-active' : ''}`}
              onClick={() => setTool(t)}
            >
              {t === 'select' ? 'Select' : t === 'note' ? 'Note' : t === 'ink' ? 'Ink' : '2.5D'}
            </button>
          ))}
        </div>

        <div className="toolbar-group">
          <button className="btn" onClick={handleUndo} disabled={!canUndo} title="Undo (Cmd/Ctrl+Z)">
            ↩
          </button>
          <button className="btn" onClick={handleRedo} disabled={!canRedo} title="Redo">
            ↪
          </button>
        </div>

        <div style={{ marginLeft: 'auto', display: 'flex', gap: 6, alignItems: 'center' }}>
          <label className="btn btn-outline file-label">
            Open PDF
            <input type="file" accept="application/pdf" onChange={handleFileChange} />
          </label>
          <button
            className={`btn btn-outline ${showSidebar ? 'is-active' : ''}`}
            onClick={() => setShowSidebar((v) => !v)}
          >
            Inspector
          </button>
        </div>
      </header>

      <div className={`workspace ${showSidebar ? '' : 'no-sidebar'}`}>
        <main className="stage">
          <div className="stage-hint">
            <span>Hover Figure 1 for 2.5D pop-up</span>
            <span>•</span>
            <span>Page 3 tests 90° rotated TextLayer</span>
            <span>•</span>
            <span>Shortcuts enabled (j/k, +/-, r, Cmd+Z)</span>
          </div>

          {mode === 'page' ? (
            <PdfViewer
              mode="page"
              source={pdfBytes}
              workerSrc={pdfWorkerUrl}
              pageNumber={pageNumber}
              scaleMode={scaleMode}
              rotation={rotation}
              theme={theme}
              preserveFigureColors={preserveFigureColors}
              spread={spread}
              enableShortcuts
              onUndo={handleUndo}
              onRedo={handleRedo}
              onZoomChange={(a) =>
                a === 'reset' ? setScaleMode(1.0) : zoomStep(a === 'in' ? 0.15 : -0.15)
              }
              onRotationChange={(dir) =>
                setRotation((r) => (((r ?? 0) + (dir === 'cw' ? 90 : 270)) % 360))
              }
              tool={tool}
              highlightDensity={density}
              visibility={visibility}
              searchHighlight={searchHighlight}
              highlights={highlights}
              notes={notes}
              inks={inks}
              paragraphGlosses={glosses}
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
              scaleMode={scaleMode}
              rotation={rotation}
              theme={theme}
              preserveFigureColors={preserveFigureColors}
              enableShortcuts
              onUndo={handleUndo}
              onRedo={handleRedo}
              onZoomChange={(a) =>
                a === 'reset' ? setScaleMode(1.0) : zoomStep(a === 'in' ? 0.15 : -0.15)
              }
              onRotationChange={(dir) =>
                setRotation((r) => (((r ?? 0) + (dir === 'cw' ? 90 : 270)) % 360))
              }
              tool={tool}
              highlightDensity={density}
              visibility={visibility}
              searchHighlight={searchHighlight}
              overlaysByPage={overlaysByPage}
              callbacks={callbacks}
              onDocumentLoaded={({ numPages: count }) => setNumPages(count)}
            />
          )}
        </main>

        {showSidebar && (
          <aside className="sidebar">
            <section className="panel-section">
              <h3 className="panel-title">Theme (Zotero-Style)</h3>
              <div className="export-grid">
                {(['light', 'sepia', 'dark', 'midnight'] as ReaderTheme[]).map((t) => (
                  <button
                    key={t}
                    className={`btn btn-outline ${theme === t ? 'is-active' : ''}`}
                    onClick={() => setTheme(t)}
                    style={{ textTransform: 'capitalize' }}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <label className="toggle-row">
                <span>Preserve figure colors</span>
                <input
                  type="checkbox"
                  checked={preserveFigureColors}
                  onChange={(e) => setPreserveFigureColors(e.target.checked)}
                />
              </label>
            </section>

            <section className="panel-section">
              <h3 className="panel-title">Highlight & Layers</h3>
              <div className="toolbar-group" style={{ width: '100%' }}>
                {(['minimal', 'clean', 'full'] as HighlightDensityMode[]).map((d) => (
                  <button
                    key={d}
                    className={`btn ${density === d ? 'is-active' : ''}`}
                    style={{ flex: 1, textTransform: 'capitalize' }}
                    onClick={() => setDensity(d)}
                  >
                    {d}
                  </button>
                ))}
              </div>
              <label className="toggle-row">
                <span>Semantic highlights ({highlights.length})</span>
                <input
                  type="checkbox"
                  checked={showHighlights}
                  onChange={(e) => setShowHighlights(e.target.checked)}
                />
              </label>
              <label className="toggle-row">
                <span>Sticky notes ({notes.length})</span>
                <input
                  type="checkbox"
                  checked={showNotes}
                  onChange={(e) => setShowNotes(e.target.checked)}
                />
              </label>
              <label className="toggle-row">
                <span>Ink strokes ({inks.length})</span>
                <input
                  type="checkbox"
                  checked={showInks}
                  onChange={(e) => setShowInks(e.target.checked)}
                />
              </label>
              <label className="toggle-row">
                <span>2.5D figure pop-ups ({popup3dRegions.length})</span>
                <input
                  type="checkbox"
                  checked={showPopup3d}
                  onChange={(e) => setShowPopup3d(e.target.checked)}
                />
              </label>
            </section>

            <section className="panel-section">
              <h3 className="panel-title">Quick Highlight Search</h3>
              <div className="search-row">
                <input
                  className="input"
                  placeholder="Try: Zero-drift"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                />
                <button
                  className="btn btn-primary"
                  onClick={() =>
                    setSearchHighlight(
                      searchText.trim() ? { page: pageNumber, query: searchText.trim() } : null,
                    )
                  }
                >
                  Find
                </button>
              </div>
            </section>

            <section className="panel-section">
              <h3 className="panel-title">AI Streaming Demo</h3>
              <button className="btn btn-outline" onClick={handleStreamGloss}>
                ⚡ Simulate streaming gloss
              </button>
            </section>

            <section className="panel-section">
              <h3 className="panel-title">Export (Non-destructive)</h3>
              <div className="export-grid">
                <button className="btn btn-primary" onClick={() => handleExportPdf('flatten')}>
                  PDF Flatten
                </button>
                <button className="btn btn-outline" onClick={() => handleExportPdf('native')}>
                  PDF Native
                </button>
                <button className="btn btn-outline" onClick={() => handleExportPdf('both')}>
                  PDF Both
                </button>
                <button className="btn btn-outline" onClick={handleShowW3C}>
                  W3C JSON
                </button>
              </div>
              <button className="btn btn-outline" onClick={handleShowMarkdown}>
                Markdown Preview
              </button>
            </section>
          </aside>
        )}
      </div>

      {toast && <div className="toast">{toast}</div>}

      {modal && (
        <div className="modal-backdrop" onClick={() => setModal(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <strong>{modal.title}</strong>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    void navigator.clipboard.writeText(modal.content);
                    notify('Copied to clipboard');
                  }}
                >
                  Copy
                </button>
                <button className="btn btn-outline" onClick={() => setModal(null)}>
                  Close
                </button>
              </div>
            </div>
            <pre className="modal-pre">{modal.content}</pre>
          </div>
        </div>
      )}
    </div>
  );
}
