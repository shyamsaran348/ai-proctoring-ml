import React from 'react';
import { AlertTriangle, X } from 'lucide-react';

export default function ConfirmModal({ 
  isOpen, 
  title, 
  message, 
  confirmText, 
  cancelText, 
  onConfirm, 
  onCancel, 
  isDanger = false 
}) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-6 z-[210] animate-in fade-in duration-300">
      <div className="relative w-full max-w-md bg-white rounded-3xl p-8 shadow-2xl border border-slate-100 flex flex-col text-center animate-in zoom-in-95 duration-200">
        <button onClick={onCancel} className="absolute top-4 right-4 p-2 hover:bg-slate-50 text-slate-400 hover:text-slate-600 rounded-xl transition-all">
          <X size={16} />
        </button>

        <div className={`w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-5 shadow-md ${
          isDanger ? 'bg-rose-100 text-rose-600 shadow-rose-50' : 'bg-indigo-100 text-indigo-600 shadow-indigo-50'
        }`}>
          <AlertTriangle size={28} />
        </div>

        <h3 className="text-lg font-black text-slate-900 mb-2 uppercase tracking-tight">
          {title}
        </h3>
        
        <p className="text-xs font-semibold text-slate-400 leading-relaxed mb-6">
          {message}
        </p>

        <div className="flex gap-4">
          <button
            onClick={onCancel}
            className="flex-1 py-3.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-2xl font-black text-xs uppercase tracking-widest transition-all active:scale-95"
          >
            {cancelText || 'Cancel'}
          </button>
          <button
            onClick={onConfirm}
            className={`flex-1 py-3.5 text-white rounded-2xl font-black text-xs uppercase tracking-widest transition-all active:scale-95 shadow-lg ${
              isDanger 
                ? 'bg-rose-600 hover:bg-rose-700 shadow-rose-100/50' 
                : 'bg-indigo-600 hover:bg-indigo-700 shadow-indigo-100/50'
            }`}
          >
            {confirmText || 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  );
}
