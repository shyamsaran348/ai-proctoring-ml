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
    } catch (err) {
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
    } catch (err) {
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
      <div className="h-full min-h-[350px] flex items-center justify-center flex-col text-slate-400 glass-card rounded-xl">
        <div className="w-8 h-8 rounded-full border-2 border-slate-800 border-t-indigo-500 animate-spin mb-3"></div>
        <p className="text-[10px] font-semibold uppercase tracking-wider text-indigo-400">Loading Question bank...</p>
      </div>
    );
  }

  if (mcqs.length === 0) {
    return (
      <div className="h-full min-h-[350px] flex items-center justify-center flex-col text-slate-400 bg-slate-900/10 rounded-xl border border-dashed border-slate-800 p-6 text-center">
        <HelpCircle size={32} className="mb-3 opacity-30 text-indigo-400" />
        <p className="text-[10px] font-semibold uppercase tracking-wider">No MCQ Questions allocated.</p>
      </div>
    );
  }

  const currentQuestion = mcqs[currentIdx];
  const totalQuestions = mcqs.length;
  const answeredCount = Object.keys(answers).filter(k => answers[k] !== undefined && answers[k] !== null).length;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-5 h-full min-h-0 flex-1 text-white">
      
      {/* Left Panel: Question Tracker Ledger */}
      <div className="glass-card rounded-xl p-5 flex flex-col min-h-0 overflow-y-auto custom-scrollbar max-h-[580px]">
        <div className="flex justify-between items-center mb-5 border-b border-slate-800/80 pb-2.5 shrink-0">
          <div>
            <h3 className="text-xs font-semibold text-indigo-400 uppercase tracking-wider flex items-center gap-1.5">
               Quiz Index
            </h3>
            <p className="text-[9px] text-slate-500 font-medium uppercase tracking-wider mt-0.5">Progress</p>
          </div>
          <span className="bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 text-[10px] font-mono px-2 py-0.5 rounded">
            {answeredCount} / {totalQuestions}
          </span>
        </div>

        {/* Dynamic Bubbles Grid */}
        <div className="grid grid-cols-4 gap-2 shrink-0">
          {mcqs.map((q, idx) => {
            const isCurrent = idx === currentIdx;
            const isAnswered = answers[q.id] !== undefined && answers[q.id] !== null;
            return (
              <button
                key={q.id}
                onClick={() => setCurrentIdx(idx)}
                className={`aspect-square rounded-lg font-mono text-[11px] font-semibold transition-all border flex items-center justify-center active:scale-90 ${
                  isCurrent 
                  ? 'bg-indigo-600 border-indigo-500 text-white shadow-md' 
                  : isAnswered 
                    ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' 
                    : 'bg-slate-900/40 border-slate-800 text-slate-400 hover:border-slate-700'
                }`}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>

        {/* Progress metrics */}
        <div className="mt-auto pt-5 border-t border-slate-800/85 space-y-2.5 shrink-0">
          <div className="flex justify-between text-[9px] font-semibold uppercase tracking-wider text-slate-400 leading-none">
            <span>Uplink Integrity</span>
            <span className="text-emerald-400">Autosave Active</span>
          </div>
          <div className="h-1 bg-slate-800 rounded-full overflow-hidden">
            <div 
              className="h-full bg-indigo-500 transition-all duration-300"
              style={{ width: `${(answeredCount / totalQuestions) * 100}%` }}
            ></div>
          </div>
          
          <div className="flex items-center justify-between text-[9px] font-mono text-slate-500">
             <span>Status:</span>
             <span className="flex items-center gap-1">
                {syncing ? (
                   <span className="flex items-center gap-1 text-indigo-400 animate-pulse">
                      <RefreshCw size={8} className="animate-spin" /> Syncing...
                   </span>
                ) : (
                   <span className="flex items-center gap-1 text-emerald-400">
                      <CheckCircle2 size={8} /> Saved
                   </span>
                )}
             </span>
          </div>
        </div>
      </div>

      {/* Right Panel: Interactive Question display & Options Matrix */}
      <div className="lg:col-span-3 glass-card rounded-xl p-6 flex flex-col min-h-0 overflow-y-auto custom-scrollbar max-h-[580px] relative">
        <div className="absolute top-0 right-0 w-48 h-48 bg-indigo-500/5 rounded-full blur-3xl"></div>

        {/* Card Header */}
        <div className="flex justify-between items-center border-b border-slate-800/85 pb-3.5 mb-5 shrink-0 z-10">
          <div>
            <span className="bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 text-[9px] font-mono uppercase tracking-wider px-2 py-0.5 rounded">
              Question {currentIdx + 1} of {totalQuestions}
            </span>
            <h4 className="text-[10px] text-slate-500 font-semibold uppercase tracking-wider mt-1.5">{currentQuestion.marks} Mark Value</h4>
          </div>
          {syncing && (
             <span className="text-[9px] font-mono text-indigo-400 uppercase animate-pulse flex items-center gap-1 bg-indigo-500/10 px-2 py-0.5 rounded">
                <RefreshCw size={10} className="animate-spin" /> Saving
             </span>
          )}
        </div>

        {/* Question Text */}
        <div className="mb-6 shrink-0 z-10">
          <p className="text-[13px] font-medium text-slate-200 leading-relaxed font-sans bg-slate-900/30 p-5 rounded-lg border border-slate-800/80 whitespace-pre-wrap">
            {currentQuestion.question_text}
          </p>
        </div>

        {/* Options list */}
        <div className="space-y-3 flex-1 z-10">
          {currentQuestion.options?.map((opt, optIdx) => {
            const isSelected = answers[currentQuestion.id] === optIdx;
            return (
              <div 
                key={optIdx}
                onClick={() => handleSelectOption(currentQuestion.id, optIdx)}
                className={`p-4 rounded-lg border cursor-pointer transition-all duration-200 flex items-center justify-between ${
                  isSelected 
                  ? 'bg-indigo-600/20 border-indigo-500 text-white shadow-sm' 
                  : 'bg-slate-900/20 hover:bg-slate-900/35 border-slate-800 text-slate-300'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 pr-3">
                  {/* Bubble selector indicator */}
                  <div className={`w-5 h-5 rounded font-mono text-[10px] font-semibold uppercase shrink-0 flex items-center justify-center border transition-all ${
                    isSelected 
                    ? 'bg-indigo-500 border-indigo-400 text-white' 
                    : 'bg-slate-800 border-slate-700 text-slate-400'
                  }`}>
                    {String.fromCharCode(65 + optIdx)}
                  </div>
                  <span className="text-xs font-medium leading-relaxed truncate">{opt}</span>
                </div>
                {isSelected && (
                   <CheckCircle2 size={14} className="text-indigo-400 shrink-0 animate-in fade-in zoom-in duration-200" />
                )}
              </div>
            );
          })}
        </div>

        {/* Workspace Footer Navigation */}
        <div className="flex justify-between items-center border-t border-slate-850 pt-5 mt-6 shrink-0 z-10">
          <button
            onClick={() => setCurrentIdx(prev => Math.max(0, prev - 1))}
            disabled={currentIdx === 0}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-850 disabled:opacity-30 border border-slate-800 text-slate-300 disabled:cursor-not-allowed rounded-lg text-[10px] font-semibold uppercase tracking-wider transition-all flex items-center gap-1.5"
          >
            <ChevronLeft size={13} /> Previous
          </button>
          
          <button
            onClick={() => setCurrentIdx(prev => Math.min(totalQuestions - 1, prev + 1))}
            disabled={currentIdx === totalQuestions - 1}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-850 disabled:opacity-30 border border-slate-800 text-slate-300 disabled:cursor-not-allowed rounded-lg text-[10px] font-semibold uppercase tracking-wider transition-all flex items-center gap-1.5"
          >
            Next <ChevronRight size={13} />
          </button>
        </div>

      </div>

    </div>
  );
}
