import React from 'react';
import {
  ContinuousPdfViewer,
  type ContinuousPdfViewerProps,
} from './ContinuousPdfViewer.js';
import { LayeredPdfViewer, type LayeredPdfViewerProps } from './LayeredPdfViewer.js';

export type PdfViewerProps =
  | ({ mode?: 'page' } & LayeredPdfViewerProps)
  | ({ mode: 'continuous' } & ContinuousPdfViewerProps);

/**
 * Unified React PDF viewer component supporting both single-page (`mode="page"`)
 * and virtualized continuous scroll (`mode="continuous"`).
 *
 * Works out of the box with just `source`.
 *
 * @example
 * ```tsx
 * import '@hieudev89/pdf-layered-viewer/styles.css';
 * import { PdfViewer } from '@hieudev89/pdf-layered-viewer/react';
 *
 * // Single page (default)
 * <PdfViewer source="/sample.pdf" />
 *
 * // Virtualized continuous scroll
 * <PdfViewer mode="continuous" source="/sample.pdf" />
 * ```
 */
export const PdfViewer: React.FC<PdfViewerProps> = (props) => {
  if (props.mode === 'continuous') {
    const { mode: _mode, ...continuousProps } = props;
    return <ContinuousPdfViewer {...continuousProps} />;
  }
  const { mode: _mode, ...pageProps } = props;
  return <LayeredPdfViewer {...pageProps} />;
};
