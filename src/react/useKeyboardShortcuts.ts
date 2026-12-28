import { useEffect, useRef } from 'react';

export interface ViewerShortcutHandlers {
  enabled: boolean;
  onNextPage?: () => void;
  onPrevPage?: () => void;
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  onResetZoom?: () => void;
  onRotateCw?: () => void;
  onRotateCcw?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onEscape?: () => void;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

/**
 * Internal opt-in keyboard shortcut hook for `LayeredPdfViewer` and `ContinuousPdfViewer`.
 * Disabled by default (`enabled = false`) so host applications never have keys hijacked unexpectedly.
 */
export function useViewerShortcuts(handlers: ViewerShortcutHandlers): void {
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    if (!handlers.enabled || typeof window === 'undefined') return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;
      const h = ref.current;
      const mod = e.metaKey || e.ctrlKey;

      if (mod && e.key.toLowerCase() === 'z') {
        if (e.shiftKey) {
          if (h.onRedo) {
            e.preventDefault();
            h.onRedo();
          }
        } else if (h.onUndo) {
          e.preventDefault();
          h.onUndo();
        }
        return;
      }

      if (mod) return;

      switch (e.key) {
        case 'j':
        case 'PageDown':
          if (h.onNextPage) {
            e.preventDefault();
            h.onNextPage();
          }
          break;
        case 'k':
        case 'PageUp':
          if (h.onPrevPage) {
            e.preventDefault();
            h.onPrevPage();
          }
          break;
        case '+':
        case '=':
          if (h.onZoomIn) {
            e.preventDefault();
            h.onZoomIn();
          }
          break;
        case '-':
          if (h.onZoomOut) {
            e.preventDefault();
            h.onZoomOut();
          }
          break;
        case '0':
          if (h.onResetZoom) {
            e.preventDefault();
            h.onResetZoom();
          }
          break;
        case 'r':
          if (h.onRotateCw) {
            e.preventDefault();
            h.onRotateCw();
          }
          break;
        case 'R':
          if (h.onRotateCcw) {
            e.preventDefault();
            h.onRotateCcw();
          }
          break;
        case 'Escape':
          h.onEscape?.();
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlers.enabled]);
}
