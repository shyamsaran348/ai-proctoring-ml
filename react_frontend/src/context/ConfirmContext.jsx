import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';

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
          className="fixed inset-0 z-[300] flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4"
          onMouseDown={(e) => { if (e.target === e.currentTarget) close(false); }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
            aria-describedby="confirm-message"
            className="w-full max-w-md rounded-3xl bg-white p-8 shadow-2xl border border-slate-100"
          >
            <div className="flex items-start gap-4">
              <div className={`shrink-0 w-11 h-11 rounded-2xl flex items-center justify-center ${request.danger ? 'bg-rose-50 text-rose-600' : 'bg-indigo-50 text-indigo-600'}`}>
                <AlertTriangle size={22} />
              </div>
              <div className="min-w-0">
                <h2 id="confirm-title" className="text-lg font-black text-slate-900">{request.title || 'Are you sure?'}</h2>
                {request.message && (
                  <p id="confirm-message" className="mt-2 text-sm text-slate-600 leading-relaxed">{request.message}</p>
                )}
              </div>
            </div>
            <div className="mt-8 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => close(false)}
                className="px-5 py-2.5 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-100 transition-colors"
              >
                {request.cancelLabel || 'Cancel'}
              </button>
              <button
                type="button"
                ref={confirmButtonRef}
                onClick={() => close(true)}
                className={`px-5 py-2.5 rounded-xl text-sm font-bold text-white transition-colors ${request.danger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-indigo-600 hover:bg-indigo-700'}`}
              >
                {request.confirmLabel || 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
};
