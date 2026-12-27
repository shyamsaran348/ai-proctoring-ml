import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Button } from '../components/ui';

const ConfirmContext = createContext(null);

// Usage: const confirm = useConfirm();
//        if (!(await confirm({ title, message, confirmLabel, danger }))) return;
// eslint-disable-next-line react-refresh/only-export-components
export const useConfirm = () => useContext(ConfirmContext);

export const ConfirmProvider = ({ children }) => {
  const [request, setRequest] = useState(null);
  const confirmButtonRef = useRef(null);
  const resolveRef = useRef(null);

  const confirm = useCallback((options) => new Promise((resolve) => {
    resolveRef.current?.(false); // a newer request replaces an unanswered one
    resolveRef.current = resolve;
    setRequest(options);
  }), []);

  const close = useCallback((result) => {
    resolveRef.current?.(result);
    resolveRef.current = null;
    setRequest(null);
  }, []);

  useEffect(() => {
    if (!request) return undefined;
    confirmButtonRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') close(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [request, close]);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {request && (
        <div
          className="fixed inset-0 z-[300] flex items-center justify-center bg-stone-900/40 p-4 animate-fade-in"
          onMouseDown={(e) => { if (e.target === e.currentTarget) close(false); }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
            aria-describedby="confirm-message"
            className="w-full max-w-md rounded-lg border border-stone-200 bg-white shadow-xl"
          >
            <div className="px-5 pt-5 pb-4">
              <h2 id="confirm-title" className="text-base font-semibold text-stone-900">{request.title || 'Are you sure?'}</h2>
              {request.message && (
                <p id="confirm-message" className="mt-1.5 text-sm leading-relaxed text-stone-600">{request.message}</p>
              )}
            </div>
            <div className="flex justify-end gap-2 rounded-b-lg border-t border-stone-200 bg-stone-50 px-5 py-3">
              <Button variant="secondary" onClick={() => close(false)}>{request.cancelLabel || 'Cancel'}</Button>
              <Button ref={confirmButtonRef} variant={request.danger ? 'dangerSolid' : 'primary'} onClick={() => close(true)}>
                {request.confirmLabel || 'Confirm'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
};
