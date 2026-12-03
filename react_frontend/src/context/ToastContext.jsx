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
      {/* Toast Stack Portal */}
      <div className="fixed top-6 right-6 z-[200] flex flex-col gap-3 max-w-sm w-full pointer-events-none">
        {toasts.map((t) => {
          let bgClass = 'bg-slate-900/90 text-white border-slate-800';
          let icon = <Info size={18} className="text-indigo-400 shrink-0" />;

          if (t.type === 'success') {
            bgClass = 'bg-emerald-950/95 text-emerald-100 border-emerald-800/60';
            icon = <CheckCircle size={18} className="text-emerald-400 shrink-0" />;
          } else if (t.type === 'error') {
            bgClass = 'bg-rose-950/95 text-rose-100 border-rose-800/60';
            icon = <XCircle size={18} className="text-rose-400 shrink-0" />;
          } else if (t.type === 'warning') {
            bgClass = 'bg-amber-950/95 text-amber-100 border-amber-800/60';
            icon = <AlertTriangle size={18} className="text-amber-400 shrink-0" />;
          } else if (t.type === 'info') {
            bgClass = 'bg-slate-900/95 text-slate-100 border-slate-800/60';
            icon = <Info size={18} className="text-indigo-400 shrink-0" />;
          }

          return (
            <div
              key={t.id}
              className={`flex items-start gap-3 p-4 rounded-2xl border backdrop-blur-md shadow-2xl pointer-events-auto animate-in slide-in-from-right-5 duration-300 ${bgClass}`}
            >
              {icon}
              <div className="flex-1 text-xs font-black uppercase tracking-wider leading-relaxed">
                {t.message}
              </div>
              <button
                onClick={() => removeToast(t.id)}
                className="text-slate-400 hover:text-slate-200 transition-colors shrink-0"
              >
                <X size={14} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};
