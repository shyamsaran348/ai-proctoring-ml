import React, { useState, useEffect } from 'react';
import { Upload, FileText, CheckCircle2, AlertCircle, RefreshCw, Cpu, Award, BookOpen, AlertTriangle } from 'lucide-react';
import api from '../../services/api';
import { useConfirm } from '../../context/ConfirmContext';

export default function EssayWorkspace({ sessionId, descriptiveQuestions = [] }) {
  const confirm = useConfirm();
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [scanStep, setScanStep] = useState(0);
  const [essayData, setEssayData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    // Attempt to load existing essay submission for this session if any exists
    fetchExistingEssay();
  }, [sessionId]);

  const fetchExistingEssay = async () => {
    try {
      const res = await api.get(`/sessions/${sessionId}/upload_essay/`);
      if (res.data) {
        setEssayData(res.data);
      }
    } catch (err) {
      // 404 is normal if no essay has been submitted yet
      if (err.response?.status !== 404) {
        console.error("Error loading essay details:", err);
      }
    }
  };

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
      setError(null);
    }
  };

  const submitForGrading = async () => {
    if (!file) return;
    setUploading(true);
    setScanStep(1);
    setError(null);
    try {
      const form = new FormData();
      form.append('file', file);
      setScanStep(2);
      // Upload the actual answer script; the backend stores it and runs AI grading.
      const res = await api.post(`/sessions/${sessionId}/upload_essay/`, form, {
        headers: { 'Content-Type': undefined },
        timeout: 120000, // grading can take a while
      });
      setScanStep(3);
      if (res.data && res.data.ok) {
        await fetchExistingEssay();
      } else {
        setError("The server did not confirm the submission.");
      }
    } catch (err) {
      setError(err.response?.data?.error || "Upload failed. Please try again.");
    } finally {
      setUploading(false);
      setScanStep(0);
    }
  };

  const scanStepsText = [
    "",
    "Preparing answer script...",
    "Uploading and grading (this can take up to a minute)...",
    "Finalizing evaluation..."
  ];
  const isPending = essayData && (essayData.llm_score === null || essayData.llm_score === undefined);

  return (
    <div className="flex flex-col h-full bg-[#1e293b] rounded-3xl overflow-hidden shadow-2xl border border-slate-700/80 text-white p-6 relative">
      <div className="absolute top-0 right-0 w-80 h-80 bg-indigo-500/5 rounded-full blur-3xl -mr-32 -mt-32"></div>

      {/* Header */}
      <div className="flex justify-between items-center border-b border-slate-700/60 pb-4 mb-6 z-10 shrink-0">
        <div>
          <h3 className="text-sm font-black uppercase tracking-[0.15em] text-indigo-400 flex items-center gap-2">
            <Cpu size={16} /> AI Essay Grader
          </h3>
          <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mt-0.5">Handwritten Scan & LLM Rubric Evaluation</p>
        </div>
        {essayData && (
          <span className={`text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full flex items-center gap-1.5 border ${isPending ? 'bg-amber-500/10 border-amber-500/30 text-amber-400' : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'}`}>
            <CheckCircle2 size={12} /> {isPending ? 'Submitted · Awaiting Grading' : 'Graded & Saved'}
          </span>
        )}
      </div>

      {/* Descriptive Questions Prompt List */}
      {!uploading && descriptiveQuestions && descriptiveQuestions.length > 0 && (
        <div className="mb-6 bg-slate-900/40 p-4 rounded-xl border border-slate-800/80 z-10 shrink-0 animate-in fade-in duration-300">
          <h4 className="text-[10px] font-semibold text-indigo-400 uppercase tracking-wider flex items-center gap-1.5 mb-3">
            <BookOpen size={13} /> Active Question Prompts ({descriptiveQuestions.length})
          </h4>
          <div className="space-y-2 max-h-48 overflow-y-auto pr-1 custom-scrollbar">
            {descriptiveQuestions.map((dq, idx) => (
              <div key={dq.id || idx} className="flex gap-3 text-[11px] bg-slate-950/20 p-2.5 rounded-lg border border-slate-900/60">
                <span className="font-mono text-indigo-450 font-bold shrink-0">Q{idx + 1}.</span>
                <div className="flex-1">
                  <p className="text-slate-200 leading-relaxed font-medium">{dq.question_text}</p>
                  <p className="text-[9px] text-slate-500 font-mono mt-1">Weight: {dq.max_marks} Marks</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Workspace Area */}
      <div className="flex-1 overflow-y-auto custom-scrollbar pr-1 z-10">
        {uploading ? (
          /* SCANNING/OCR PROGRESSHUD */
          <div className="h-full min-h-[350px] flex flex-col items-center justify-center text-center p-6 bg-slate-900/30 rounded-xl border border-slate-800/80 backdrop-blur-sm animate-in fade-in duration-300">
            <div className="relative mb-6">
              {/* Outer spinning ring */}
              <div className="w-16 h-16 rounded-full border-2 border-slate-800 border-t-indigo-500 animate-spin"></div>
              {/* Inner core */}
              <div className="absolute inset-1.5 bg-indigo-600/10 rounded-full flex items-center justify-center text-indigo-400">
                <Cpu size={20} className="animate-pulse" />
              </div>
            </div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-indigo-400 mb-1">Analyzing Answer Script</h4>
            <p className="text-[11px] font-mono text-slate-400 max-w-xs leading-relaxed animate-pulse">
              {scanStepsText[scanStep]}
            </p>
            {/* Visual Progress Bar */}
            <div className="w-48 h-1 bg-slate-800 rounded-full mt-4 overflow-hidden">
              <div 
                className="h-full bg-indigo-500 transition-all duration-500" 
                style={{ width: `${(scanStep / 3) * 100}%` }}
              ></div>
            </div>
          </div>
        ) : error ? (
          /* ERROR CARD */
          <div className="p-5 bg-rose-950/20 rounded-xl border border-rose-500/20 text-center mb-6">
            <AlertCircle size={28} className="text-rose-400 mx-auto mb-3" />
            <h4 className="font-semibold text-rose-400 uppercase tracking-wide text-xs mb-1">Evaluation Failed</h4>
            <p className="text-[11px] text-slate-400 leading-relaxed mb-3">{error}</p>
            <button 
              onClick={() => setError(null)} 
              className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-[10px] font-semibold uppercase tracking-wider transition-all"
            >
              Reset Interface
            </button>
          </div>
        ) : !essayData ? (
          /* UPLOAD DROP ZONE */
          <div className="h-full min-h-[350px] flex flex-col items-center justify-center p-6 bg-slate-900/10 hover:bg-slate-900/20 border border-dashed border-slate-800 hover:border-indigo-500/40 rounded-xl transition-all duration-300 group text-center cursor-pointer relative overflow-hidden">
            <input 
              type="file" 
              accept=".pdf,image/*" 
              onChange={handleFileChange}
              className="absolute inset-0 opacity-0 cursor-pointer"
            />
            <div className="w-12 h-12 bg-slate-900/40 text-slate-400 group-hover:text-indigo-400 rounded-xl flex items-center justify-center mb-5 transition-all border border-slate-800 group-hover:border-indigo-500/20 group-hover:scale-105">
              <Upload size={20} />
            </div>
 
            {file ? (
              <div className="space-y-3 max-w-xs">
                <p className="text-[10px] font-mono uppercase tracking-wider text-indigo-400">Selected File</p>
                <div className="bg-slate-900/30 px-3 py-2 rounded-lg border border-slate-800/80 flex items-center gap-2">
                  <FileText className="text-indigo-400 shrink-0" size={16} />
                  <div className="text-left truncate">
                    <p className="text-xs font-semibold text-slate-300 truncate">{file.name}</p>
                    <p className="text-[9px] font-mono text-slate-500">{(file.size / 1024).toFixed(0)} KB</p>
                  </div>
                </div>
                <button
                  onClick={(e) => { e.stopPropagation(); submitForGrading(); }}
                  className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-[10px] font-semibold uppercase tracking-wider transition-all shadow"
                >
                  Submit for Grading
                </button>
                <button
                  onClick={(e) => { e.stopPropagation(); setFile(null); }}
                  className="text-[9px] font-semibold text-slate-500 hover:text-slate-300 uppercase tracking-wider block mx-auto mt-1"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <div className="max-w-xs">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200 mb-1.5">Upload Answer Sheet</h4>
                <p className="text-[11px] text-slate-400 leading-relaxed mb-5 font-normal">
                  Select or drop your scanned subjective answer sheet PDF, PNG, or JPEG. Handwriting parsing and automated rubrics will be generated instantly.
                </p>
                <span className="inline-block text-[9px] font-mono uppercase tracking-wide text-indigo-400 bg-indigo-500/5 px-2.5 py-1 rounded border border-indigo-500/10">
                  PDF or Images up to 10MB
                </span>
              </div>
            )}
          </div>
        ) : (
          /* DETAILED AI RUBRIC VISUALIZER */
          <div className="space-y-5 animate-in fade-in duration-500">
            {/* Score Ring Banner */}
            <div className="bg-slate-900/20 rounded-xl p-5 border border-slate-800/80 backdrop-blur-sm flex justify-between items-center relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/5 rounded-full blur-2xl"></div>
              
              <div className="space-y-1">
                <span className={`text-[9px] font-mono uppercase tracking-wider px-2 py-0.5 rounded border ${isPending ? 'text-amber-400 bg-amber-500/5 border-amber-500/10' : 'text-emerald-400 bg-emerald-500/5 border-emerald-500/10'}`}>
                  {isPending ? 'Pending Faculty Review' : 'AI Evaluation'}
                </span>
                <h4 className="text-sm font-semibold uppercase tracking-wider text-slate-100 mt-1.5">Subjective Grade Verdict</h4>
                <p className="text-[10px] font-mono text-slate-500 mt-0.5 truncate max-w-[240px]">File: {(essayData.pdf_file_url || '').split('/').pop()}</p>
              </div>
 
              <div className="text-center shrink-0">
                <div className="w-16 h-16 rounded-full border-2 border-slate-800 border-t-emerald-500 flex flex-col items-center justify-center bg-slate-950/80 shadow relative">
                  <p className="text-xl font-bold text-emerald-400 leading-none">{isPending ? '—' : essayData.llm_score}</p>
                  <p className="text-[8px] font-mono text-slate-500 uppercase tracking-wider mt-0.5">/ 100</p>
                </div>
              </div>
            </div>
 
            {/* Rubrics breakdown */}
            <div className="bg-slate-900/10 rounded-xl p-5 border border-slate-800/80 space-y-4">
              <h4 className="text-[9px] font-semibold text-indigo-400 uppercase tracking-wider flex items-center gap-1.5">
                <Award size={13} /> Evaluated Rubrics Breakdown
              </h4>
 
              {essayData.evaluation_rubric?.rubrics_eval && Object.entries(essayData.evaluation_rubric.rubrics_eval).map(([rubricKey, val]) => (
                <div key={rubricKey} className="space-y-1.5 bg-slate-900/30 p-3.5 rounded-lg border border-slate-800/60">
                  <div className="flex justify-between items-end">
                    <span className="text-[11px] font-semibold uppercase text-slate-200 capitalize">{rubricKey.replace('_', ' ')}</span>
                    <span className="text-[10px] font-mono text-emerald-400">{val.score} / {val.out_of} pts</span>
                  </div>
                  
                  {/* Progress bar */}
                  <div className="h-1 bg-slate-800 rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-emerald-500" 
                      style={{ width: `${(val.score / val.out_of) * 100}%` }}
                    ></div>
                  </div>
                  
                  <p className="text-[11px] text-slate-400 leading-relaxed mt-0.5">
                    {val.feedback}
                  </p>
                </div>
              ))}
            </div>
 
            {/* Grammar / Corrections block */}
            {essayData.evaluation_rubric?.grammar_check && !isPending && (
              <div className="bg-slate-900/10 rounded-xl p-5 border border-slate-800/80 space-y-3">
                <div className="flex justify-between items-center">
                  <h4 className="text-[9px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                    <BookOpen size={13} /> Syntactical & Grammar Inspector
                  </h4>
                  <span className={`text-[8px] font-mono uppercase px-2 py-0.5 rounded ${
                    essayData.evaluation_rubric.grammar_check.error_count === 0 ? 'bg-emerald-500/5 text-emerald-400 border border-emerald-500/10' : 'bg-amber-500/5 text-amber-400 border border-amber-500/10'
                  }`}>
                    {essayData.evaluation_rubric.grammar_check.error_count} Issues Detected
                  </span>
                </div>
 
                {essayData.evaluation_rubric.grammar_check.error_count === 0 ? (
                  <p className="text-[11px] text-slate-500 italic">No syntactic corrections required in parsed script.</p>
                ) : (
                  <div className="space-y-1.5">
                    {essayData.evaluation_rubric.grammar_check.corrections?.map((corr, idx) => (
                      <div key={idx} className="p-2.5 bg-slate-900/30 rounded border border-slate-800/60 text-[11px] leading-relaxed">
                        <p className="text-rose-400 font-medium line-through">{corr.original}</p>
                        <p className="text-emerald-400 font-medium mt-0.5">→ {corr.correction}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
 
            {/* Justification Box */}
            <div className="bg-slate-900/10 rounded-xl p-5 border border-slate-800/80">
              <h4 className="text-[9px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
                Grader Justification
              </h4>
              <p className="text-[11px] text-slate-300 leading-relaxed bg-slate-950/20 p-3 rounded-lg border border-slate-800/60 whitespace-pre-wrap">
                {essayData.evaluation_rubric?.detailed_justification}
              </p>
            </div>
 
            {/* Resubmit button */}
            <div className="pt-1">
              <button
                onClick={async () => {
                  if (await confirm({
                    title: 'Resubmit your answer?',
                    message: 'Your current answer script and its grade will be replaced.',
                    confirmLabel: 'Resubmit',
                  })) {
                    setEssayData(null);
                    setFile(null);
                  }
                }}
                className="w-full py-2.5 bg-slate-900/40 hover:bg-slate-900/60 border border-slate-850 text-slate-400 hover:text-slate-200 rounded-lg text-[9px] font-semibold uppercase tracking-wider transition-all active:scale-95 flex items-center justify-center gap-1.5"
              >
                <RefreshCw size={12} /> Override Answer Script File
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
