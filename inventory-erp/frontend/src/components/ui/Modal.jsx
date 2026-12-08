import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';

export function Modal({ open, title, children, footer, onClose, maxWidth = 'max-w-2xl', noTitle = false, containerClass = '', scrollOverlay = false }) {
  useEffect(() => {
    if (open) {
      document.body.style.overflow = 'hidden';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [open]);

  if (!open) {
    return null;
  }

  const backdrop = (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-[2px]">
      {scrollOverlay ? (
        <div className="absolute inset-0 overflow-y-auto">
          <div className="flex min-h-full items-center justify-center p-4">
            <div className={`relative w-full rounded-[28px] bg-white shadow-2xl ${maxWidth} ${containerClass}`}>
              {!noTitle && (
                <div className="mb-4 flex items-start justify-between gap-4">
                  <h3 className="text-lg font-semibold text-slate-950">{title}</h3>
                  <button
                    className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                    onClick={onClose}
                    type="button"
                    aria-label="Close"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-4 w-4">
                      <path d="M18 6 6 18" />
                      <path d="m6 6 12 12" />
                    </svg>
                  </button>
                </div>
              )}
              <div className="space-y-4">{children}</div>
              {footer ? <div className="mt-6 flex justify-end gap-3">{footer}</div> : null}
            </div>
          </div>
        </div>
      ) : (
        <div className={`max-h-[90vh] w-full overflow-y-auto rounded-[28px] bg-white p-6 shadow-2xl ${maxWidth} ${containerClass}`}>
          {!noTitle && (
            <div className="mb-4 flex items-start justify-between gap-4">
              <h3 className="text-lg font-semibold text-slate-950">{title}</h3>
              <button
                className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                onClick={onClose}
                type="button"
                aria-label="Close"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-4 w-4">
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>
            </div>
          )}
          <div className="space-y-4">{children}</div>
          {footer ? <div className="mt-6 flex justify-end gap-3">{footer}</div> : null}
        </div>
      )}
    </div>
  );

  return createPortal(backdrop, document.body);
}