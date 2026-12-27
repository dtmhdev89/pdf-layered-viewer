import React from 'react';
import type { InteractionTool } from '../types.js';
import type { UsePdfViewerResult } from './usePdfViewer.js';

export interface PdfToolbarProps {
  /** State & actions returned by `usePdfViewer()`. */
  viewer: UsePdfViewerResult;
  /** Optional export handler; renders an Export button when provided. */
  onExport?: () => void;
  /** Label for the optional export button. @default 'Export PDF' */
  exportLabel?: string;
  /** Show interaction tool selector. @default true */
  showTools?: boolean;
  /** Optional CSS class for styling overrides. */
  className?: string;
}

const DEFAULT_BTN_STYLE: React.CSSProperties = {
  padding: '4px 10px',
  borderRadius: '6px',
  border: '1px solid #334155',
  background: '#1e293b',
  color: '#f8fafc',
  cursor: 'pointer',
  fontSize: '13px',
};

/**
 * Optional lightweight, accessible toolbar designed to pair with `usePdfViewer()`.
 */
export const PdfToolbar: React.FC<PdfToolbarProps> = ({
  viewer,
  onExport,
  exportLabel = 'Export PDF',
  showTools = true,
  className,
}) => {
  const canPrev = viewer.pageNumber > 1;
  const canNext = viewer.numPages === 0 || viewer.pageNumber < viewer.numPages;

  return (
    <div
      role="toolbar"
      aria-label="PDF viewer controls"
      className={className}
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '8px',
        padding: '8px 12px',
        background: '#0f172a',
        color: '#f8fafc',
        borderRadius: '8px',
      }}
    >
      <button
        type="button"
        aria-label="Previous page"
        disabled={!canPrev}
        onClick={viewer.prevPage}
        style={{ ...DEFAULT_BTN_STYLE, opacity: canPrev ? 1 : 0.45 }}
      >
        Prev
      </button>

      <span style={{ fontSize: '13px', minWidth: '64px', textAlign: 'center' }}>
        {viewer.pageNumber} / {viewer.numPages || '–'}
      </span>

      <button
        type="button"
        aria-label="Next page"
        disabled={!canNext}
        onClick={viewer.nextPage}
        style={{ ...DEFAULT_BTN_STYLE, opacity: canNext ? 1 : 0.45 }}
      >
        Next
      </button>

      <button
        type="button"
        aria-label="Zoom out"
        onClick={viewer.zoomOut}
        style={DEFAULT_BTN_STYLE}
      >
        −
      </button>

      <button
        type="button"
        aria-label="Reset zoom"
        onClick={viewer.resetZoom}
        style={{ ...DEFAULT_BTN_STYLE, minWidth: '58px' }}
      >
        {Math.round(viewer.scale * 100)}%
      </button>

      <button
        type="button"
        aria-label="Zoom in"
        onClick={viewer.zoomIn}
        style={DEFAULT_BTN_STYLE}
      >
        +
      </button>

      {showTools && (
        <select
          aria-label="Interaction tool"
          value={viewer.tool}
          onChange={(e) => viewer.setTool(e.target.value as InteractionTool)}
          style={DEFAULT_BTN_STYLE}
        >
          <option value="select">Select</option>
          <option value="highlight">Highlight</option>
          <option value="note">Note</option>
          <option value="ink">Ink</option>
          <option value="marquee3d">3D Region</option>
          <option value="markKeyword">Keyword</option>
        </select>
      )}

      {onExport && (
        <button
          type="button"
          onClick={onExport}
          style={{ ...DEFAULT_BTN_STYLE, marginLeft: 'auto', background: '#0284c7', borderColor: '#0284c7' }}
        >
          {exportLabel}
        </button>
      )}
    </div>
  );
};
