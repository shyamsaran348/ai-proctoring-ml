import React, { createContext, useContext, useState, useCallback, useMemo } from 'react';
import { CheckCircle, XCircle, AlertTriangle, Info, X } from 'lucide-react';

const ToastContext = createContext();

// eslint-disable-next-line react-refresh/only-export-components
export const useToast = () => useContext(ToastContext);

export const ToastProvider = ({ children }) => {
  const [toasts, setToasts] = useState([]);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }, []);

  const addToast = useCallback((message, type = 'success', duration = 4000) => {
    const id = Date.now() + Math.random().toString(36).slice(2, 11);
    setToasts((prev) => [...prev, { id, message, type }]);

    setTimeout(() => {
      removeToast(id);
    }, duration);
  }, [removeToast]);

  // Stable identity: consumers list `toast` in effect dependencies, so a new object
  // on every render would re-trigger those effects whenever a toast is shown.
  const toast = useMemo(() => ({
    success: (msg, dur) => addToast(msg, 'success', dur),
    error: (msg, dur) => addToast(msg, 'error', dur),
    warn: (msg, dur) => addToast(msg, 'warning', dur),
    info: (msg, dur) => addToast(msg, 'info', dur),
  }), [addToast]);

  const contextValue = useMemo(() => ({ toast, addToast, removeToast }), [toast, addToast, removeToast]);

  return (
    <ToastContext.Provider value={contextValue}>
      {children}
      {/* Toast stack. aria-live so screen readers announce new messages. */}
      <div aria-live="polite" className="fixed bottom-5 right-5 z-[200] flex w-full max-w-sm flex-col gap-2 pointer-events-none">
        {toasts.map((t) => {
          const tone = {
            success: { Icon: CheckCircle, color: 'text-green-700' },
            error: { Icon: XCircle, color: 'text-red-700' },
            warning: { Icon: AlertTriangle, color: 'text-amber-700' },
            info: { Icon: Info, color: 'text-accent-700' },
          }[t.type] || { Icon: Info, color: 'text-accent-700' };
          return (
            <div
              key={t.id}
              role={t.type === 'error' ? 'alert' : 'status'}
              className="pointer-events-auto flex items-start gap-3 rounded-lg border border-stone-200 bg-white px-4 py-3 shadow-lg animate-fade-in"
            >
              <tone.Icon size={18} className={`mt-px shrink-0 ${tone.color}`} aria-hidden="true" />
              <p className="flex-1 text-sm leading-snug text-stone-800">{t.message}</p>
              <button
                type="button"
                onClick={() => removeToast(t.id)}
                aria-label="Dismiss"
                className="shrink-0 rounded p-0.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};
