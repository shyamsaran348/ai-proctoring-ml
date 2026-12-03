import React, { useState, useEffect } from 'react';
import { HelpCircle, CheckCircle2, RefreshCw, ChevronLeft, ChevronRight, Save, Award } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';

export default function QuizWorkspace({ sessionId, mcqs }) {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState({}); // { questionId: selectedIndex }
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState(null);
  const { toast } = useToast();

  useEffect(() => {
    fetchExistingAnswers();
  }, [sessionId]);

  const fetchExistingAnswers = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await api.get(`/sessions/${sessionId}/submit_mcqs/`);
      const mapping = {};
      res.data.forEach(sub => {
        mapping[sub.question_id] = sub.selected_option;
      });
      setAnswers(mapping);
    } catch {
      setError("Failed to load existing quiz state.");
    } finally {
      setLoading(false);
    }
  };

  const handleSelectOption = async (qId, optionIdx) => {
    const previousAnswer = answers[qId];
    
    // Update state locally first for instant feedback
    setAnswers(prev => ({
      ...prev,
      [qId]: optionIdx
    }));

    try {
      setSyncing(true);
      // Autosave choice instantly in the backend
      await api.post(`/sessions/${sessionId}/submit_mcqs/`, {
        responses: [{ question_id: qId, selected: optionIdx }]
      });
    } catch {
      // Revert state on failure
      setAnswers(prev => ({
        ...prev,
        [qId]: previousAnswer
      }));
      toast.error("Autosave uplink failed. Please check network connection.");
    } finally {
      setSyncing(false);
    }
  };

  if (loading) {
    return (
      <div className="h-full min-h-[350px] flex items-center justify-center flex-col text-slate-400 bg-slate-900/40 rounded-3xl border border-slate-700/50 backdrop-blur-sm">
        <div className="w-12 h-12 rounded-full border-4 border-slate-700 border-t-indigo-500 animate-spin mb-4"></div>
        <p className="text-xs font-black uppercase tracking-widest text-indigo-400">Loading Quiz Question bank...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-full min-h-[350px] flex items-center justify-center flex-col text-rose-400 bg-slate-900/20 rounded-3xl border border-rose-500/30 border-dashed p-8 text-center gap-4">
        <p className="text-xs font-black uppercase tracking-widest">{error}</p>
        <button onClick={fetchExistingAnswers} className="px-4 py-2 bg-slate-800 text-slate-200 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-slate-700">Retry</button>
      </div>
    );
  }

  if (mcqs.length === 0) {
    return (
      <div className="h-full min-h-[350px] flex items-center justify-center flex-col text-slate-400 bg-slate-900/20 rounded-3xl border border-slate-700/50 border-dashed p-8 text-center">
        <HelpCircle size={48} className="mb-4 opacity-30 text-indigo-500" />
        <p className="text-xs font-black uppercase tracking-widest">No MCQ Questions allocated for this contest tier.</p>
      </div>
    );
  }

  const currentQuestion = mcqs[currentIdx];
  const totalQuestions = mcqs.length;
  const answeredCount = Object.keys(answers).filter(k => answers[k] !== undefined && answers[k] !== null).length;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 h-full min-h-0 flex-1 text-white">
      
      {/* Left Panel: Question Tracker Ledger */}
      <div className="bg-[#1e293b] rounded-3xl p-6 border border-slate-700/80 shadow-2xl flex flex-col min-h-0 overflow-y-auto custom-scrollbar max-h-[580px]">
        <div className="flex justify-between items-center mb-6 border-b border-slate-700/60 pb-3 shrink-0">
          <div>
            <h3 className="text-xs font-black text-indigo-400 uppercase tracking-widest flex items-center gap-1.5">
               Quiz Index
            </h3>
            <p className="text-[9px] text-slate-500 font-bold uppercase tracking-wider mt-0.5">Progress tracker</p>
          </div>
          <span className="bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 text-[10px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded-full shrink-0">
            {answeredCount} / {totalQuestions}
          </span>
        </div>

        {/* Dynamic Bubbles Grid */}
        <div className="grid grid-cols-4 gap-3 shrink-0">
          {mcqs.map((q, idx) => {
            const isCurrent = idx === currentIdx;
            const isAnswered = answers[q.id] !== undefined && answers[q.id] !== null;
            return (
              <button
                key={q.id}
                onClick={() => setCurrentIdx(idx)}
                className={`aspect-square rounded-2xl font-mono text-xs font-black transition-all border flex items-center justify-center active:scale-90 ${
                  isCurrent 
                  ? 'bg-indigo-600 border-indigo-500 text-white shadow-lg shadow-indigo-600/30' 
                  : isAnswered 
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400' 
                    : 'bg-slate-900/40 border-slate-800 text-slate-400 hover:border-slate-700'
                }`}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>

        {/* Progress metrics */}
        <div className="mt-auto pt-6 border-t border-slate-700/60 space-y-3 shrink-0">
          <div className="flex justify-between text-[10px] font-black uppercase tracking-wider text-slate-400 leading-none">
            <span>Uplink Integrity</span>
            <span className="text-emerald-400">Autosave Active</span>
          </div>
          <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
            <div 
              className="h-full bg-indigo-500 shadow-[0_0_8px_rgba(99,102,241,0.5)] transition-all duration-300"
              style={{ width: `${(answeredCount / totalQuestions) * 100}%` }}
            ></div>
          </div>
          
          <div className="flex items-center justify-between text-[9px] font-mono text-slate-500">
             <span>Status:</span>
             <span className="flex items-center gap-1">
                {syncing ? (
                   <span className="flex items-center gap-1 text-indigo-400 animate-pulse">
                      <RefreshCw size={10} className="animate-spin" /> Syncing options...
                   </span>
                ) : (
                   <span className="flex items-center gap-1 text-emerald-400">
                      <CheckCircle2 size={10} /> Sync synchronized
                   </span>
                )}
             </span>
          </div>
        </div>
      </div>

      {/* Right Panel: Interactive Question display & Options Matrix */}
      <div className="lg:col-span-3 bg-[#1e293b] rounded-3xl p-8 border border-slate-700/80 shadow-2xl flex flex-col min-h-0 overflow-y-auto custom-scrollbar max-h-[580px] relative">
        <div className="absolute top-0 right-0 w-64 h-64 bg-indigo-500/5 rounded-full blur-3xl -mr-32 -mt-32"></div>

        {/* Card Header */}
        <div className="flex justify-between items-center border-b border-slate-700/60 pb-4 mb-6 shrink-0 z-10">
          <div>
            <span className="bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 text-[9px] font-black uppercase tracking-[0.2em] px-2.5 py-0.5 rounded-md">
              Question {currentIdx + 1} of {totalQuestions}
            </span>
            <h4 className="text-xs text-slate-400 font-bold uppercase tracking-wider mt-1.5">{currentQuestion.marks} Marks value</h4>
          </div>
          {syncing && (
             <span className="text-[10px] font-mono text-indigo-400 font-bold uppercase animate-pulse flex items-center gap-1 bg-indigo-500/10 px-3 py-1 rounded-xl border border-indigo-500/20">
                <RefreshCw size={12} className="animate-spin" /> Saving...
             </span>
          )}
        </div>

        {/* Question Text */}
        <div className="mb-8 shrink-0 z-10">
          <p className="text-md font-extrabold text-slate-100 leading-relaxed font-sans bg-slate-900/30 p-6 rounded-2xl border border-slate-800/80 shadow-inner whitespace-pre-wrap">
            {currentQuestion.question_text}
          </p>
        </div>

        {/* Options list */}
        <div className="space-y-4 flex-1 z-10">
          {currentQuestion.options?.map((opt, optIdx) => {
            const isSelected = answers[currentQuestion.id] === optIdx;
            return (
              <div 
                key={optIdx}
                onClick={() => handleSelectOption(currentQuestion.id, optIdx)}
                className={`p-5 rounded-2xl border cursor-pointer transition-all duration-300 group hover:scale-[1.01] flex items-center justify-between ${
                  isSelected 
                  ? 'bg-indigo-600/90 border-indigo-500 text-white shadow-xl shadow-indigo-900/20' 
                  : 'bg-slate-900/40 hover:bg-slate-900/60 border-slate-800 text-slate-300'
                }`}
              >
                <div className="flex items-center gap-4 min-w-0 pr-4">
                  {/* Bubble selector indicator */}
                  <div className={`w-6 h-6 rounded-full font-mono text-xs font-black uppercase shrink-0 flex items-center justify-center border transition-all ${
                    isSelected 
                    ? 'bg-white border-white text-indigo-600' 
                    : 'bg-slate-800 border-slate-700 text-slate-400 group-hover:border-indigo-500/40'
                  }`}>
                    {String.fromCharCode(65 + optIdx)}
                  </div>
                  <span className="text-xs font-semibold leading-relaxed truncate">{opt}</span>
                </div>
                {isSelected && (
                   <CheckCircle2 size={18} className="text-white shrink-0 animate-in fade-in zoom-in duration-300" />
                )}
              </div>
            );
          })}
        </div>

        {/* Workspace Footer Navigation */}
        <div className="flex justify-between items-center border-t border-slate-700/60 pt-6 mt-8 shrink-0 z-10">
          <button
            onClick={() => setCurrentIdx(prev => Math.max(0, prev - 1))}
            disabled={currentIdx === 0}
            className="px-5 py-3 bg-slate-900 hover:bg-slate-800 disabled:opacity-30 disabled:hover:bg-slate-900 border border-slate-800 text-slate-300 disabled:cursor-not-allowed rounded-2xl text-xs font-black uppercase tracking-widest transition-all active:scale-95 flex items-center gap-1.5"
          >
            <ChevronLeft size={16} /> Previous
          </button>
          
          <button
            onClick={() => setCurrentIdx(prev => Math.min(totalQuestions - 1, prev + 1))}
            disabled={currentIdx === totalQuestions - 1}
            className="px-5 py-3 bg-slate-900 hover:bg-slate-800 disabled:opacity-30 disabled:hover:bg-slate-900 border border-slate-800 text-slate-300 disabled:cursor-not-allowed rounded-2xl text-xs font-black uppercase tracking-widest transition-all active:scale-95 flex items-center gap-1.5"
          >
            Next <ChevronRight size={16} />
          </button>
        </div>

      </div>

    </div>
  );
}
