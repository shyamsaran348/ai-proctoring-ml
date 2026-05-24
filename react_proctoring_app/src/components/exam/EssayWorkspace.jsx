import React, { useState, useEffect } from 'react';
import { Upload, FileText, CheckCircle2, AlertCircle, RefreshCw, Cpu, Award, BookOpen, AlertTriangle } from 'lucide-react';
import api from '../../services/api';

export default function EssayWorkspace({ sessionId, problemId }) {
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

  const simulateUploading = () => {
    setUploading(true);
    setScanStep(1);
    
    // Simulate OCR scanning process and secure S3 uploads step-by-step
    setTimeout(() => {
      setScanStep(2); // Scanning OCR
      setTimeout(() => {
        setScanStep(3); // Dispatching to Gemini Pro
        setTimeout(() => {
          performActualSubmit();
        }, 1500);
      }, 1500);
    }, 1500);
  };

  const performActualSubmit = async () => {
    try {
      // Simulate S3 URL pointer upload
      const dummyUrl = `https://s3.amazonaws.com/ai-proctor-essays/student_${sessionId.split('-')[0]}/${file ? file.name : 'answer_script.pdf'}`;
      
      const res = await api.post(`/sessions/${sessionId}/upload_essay/`, {
        pdf_file_url: dummyUrl
      });
      
      if (res.data && res.data.ok) {
        // Refetch essay to get full serializer fields
        await fetchExistingEssay();
      } else {
        setError("Failed to verify evaluation payload.");
      }
    } catch (err) {
      setError(err.response?.data?.error || "Error dispatching upload payload.");
    } finally {
      setUploading(false);
      setScanStep(0);
    }
  };

  const scanStepsText = [
    "",
    "Establishing secure S3 storage uplink...",
    "Executing optical character recognition (OCR) parsing...",
    "Synthesizing response through LLM evaluation core..."
  ];

  return (
    <div className="flex flex-col h-full bg-[#1e293b] rounded-3xl overflow-hidden shadow-2xl border border-slate-700/80 text-white p-6 relative">
      <div className="absolute top-0 right-0 w-80 h-80 bg-indigo-500/5 rounded-full blur-3xl -mr-32 -mt-32"></div>

      {/* Header */}
      <div className="flex justify-between items-center border-b border-slate-700/60 pb-4 mb-6 z-10 shrink-0">
        <div>
          <h3 className="text-sm font-black uppercase tracking-[0.15em] text-indigo-400 flex items-center gap-2">
            <Cpu size={16} /> Subjective Grader Node
          </h3>
          <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mt-0.5">Handwritten Scan & LLM Rubric Evaluation</p>
        </div>
        {essayData && (
          <span className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full flex items-center gap-1.5 animate-pulse">
            <CheckCircle2 size={12} /> Graded & Saved
          </span>
        )}
      </div>

      {/* Main Workspace Area */}
      <div className="flex-1 overflow-y-auto custom-scrollbar pr-1 z-10">
        {uploading ? (
          /* SCANNING/OCR PROGRESSHUD */
          <div className="h-full min-h-[350px] flex flex-col items-center justify-center text-center p-8 bg-slate-900/40 rounded-3xl border border-slate-700/50 backdrop-blur-sm animate-in fade-in duration-300">
            <div className="relative mb-8">
              {/* Outer spinning ring */}
              <div className="w-24 h-24 rounded-full border-4 border-slate-700 border-t-indigo-500 animate-spin"></div>
              {/* Inner glowing core */}
              <div className="absolute inset-2 bg-indigo-600/20 rounded-full flex items-center justify-center text-indigo-400 animate-pulse border border-indigo-500/30 shadow-lg shadow-indigo-500/10">
                <Cpu size={32} className="animate-spin duration-1000" />
              </div>
            </div>
            <h4 className="text-md font-black uppercase tracking-widest text-indigo-400 mb-2">Analyzing Script</h4>
            <p className="text-xs font-mono font-bold text-slate-400 max-w-sm leading-relaxed animate-pulse">
              {scanStepsText[scanStep]}
            </p>
            {/* Visual Progress Bar */}
            <div className="w-64 h-1.5 bg-slate-800 rounded-full mt-6 overflow-hidden">
              <div 
                className="h-full bg-gradient-to-r from-indigo-500 to-purple-500 transition-all duration-500" 
                style={{ width: `${(scanStep / 3) * 100}%` }}
              ></div>
            </div>
          </div>
        ) : error ? (
          /* ERROR MODAL/CARD */
          <div className="p-6 bg-rose-950/40 rounded-3xl border border-rose-900/50 text-center mb-6">
            <AlertCircle size={40} className="text-rose-500 mx-auto mb-4" />
            <h4 className="font-black text-rose-400 uppercase tracking-widest text-sm mb-2">Pipeline Disruption</h4>
            <p className="text-xs text-rose-300/80 leading-relaxed mb-4">{error}</p>
            <button 
              onClick={() => setError(null)} 
              className="px-5 py-2 bg-rose-800 hover:bg-rose-700 rounded-xl text-xs font-black uppercase tracking-wider transition-colors active:scale-95"
            >
              Reset Terminal
            </button>
          </div>
        ) : !essayData ? (
          /* UPLOAD DROP ZONE */
          <div className="h-full min-h-[350px] flex flex-col items-center justify-center p-8 bg-slate-900/20 hover:bg-slate-900/30 border-2 border-dashed border-slate-700/80 hover:border-indigo-500/50 rounded-3xl transition-all duration-300 group text-center cursor-pointer relative overflow-hidden">
            <input 
              type="file" 
              accept=".pdf,image/*" 
              onChange={handleFileChange}
              className="absolute inset-0 opacity-0 cursor-pointer"
            />
            <div className="w-16 h-16 bg-slate-800/80 group-hover:bg-indigo-600/10 text-slate-400 group-hover:text-indigo-400 rounded-2xl flex items-center justify-center mb-6 transition-all duration-300 border border-slate-700 shadow-inner group-hover:border-indigo-500/20 group-hover:scale-110">
              <Upload size={28} className="group-hover:translate-y-[-2px] transition-transform" />
            </div>

            {file ? (
              <div className="space-y-4 max-w-sm">
                <p className="text-xs font-black uppercase tracking-widest text-indigo-400">Selected Answer Script</p>
                <div className="bg-slate-800/60 px-4 py-3 rounded-2xl border border-slate-700/50 flex items-center gap-3">
                  <FileText className="text-indigo-400 shrink-0" size={20} />
                  <div className="text-left truncate">
                    <p className="text-xs font-bold text-slate-200 truncate">{file.name}</p>
                    <p className="text-[9px] font-mono text-slate-500">{(file.size / 1024).toFixed(1)} KB</p>
                  </div>
                </div>
                <button
                  onClick={(e) => { e.stopPropagation(); simulateUploading(); }}
                  className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-500 rounded-2xl text-xs font-black uppercase tracking-[0.15em] transition-all active:scale-95 shadow-lg shadow-indigo-900/40"
                >
                  Submit & Trigger AI Evaluation
                </button>
                <button
                  onClick={(e) => { e.stopPropagation(); setFile(null); }}
                  className="text-[10px] font-black text-slate-400 hover:text-slate-200 uppercase tracking-widest block mx-auto"
                >
                  Cancel Selection
                </button>
              </div>
            ) : (
              <div className="max-w-sm">
                <h4 className="text-sm font-black uppercase tracking-widest text-slate-200 mb-2">Upload Answer Sheet</h4>
                <p className="text-xs text-slate-400 leading-relaxed mb-6 font-medium">
                  Drop your scanned exam script PDF, JPEG or PNG here. Our integrated AI core will execute instant handwriting parsing and multi-rubric evaluation.
                </p>
                <span className="inline-block text-[9px] font-black uppercase tracking-widest text-indigo-400 bg-indigo-500/10 px-3 py-1.5 rounded-xl border border-indigo-500/20">
                  Accepts PDF / Image up to 10MB
                </span>
              </div>
            )}
          </div>
        ) : (
          /* DETAILED AI RUBRIC VISUALIZER */
          <div className="space-y-6 animate-in fade-in duration-500">
            {/* Score Ring Banner */}
            <div className="bg-slate-900/40 rounded-3xl p-6 border border-slate-700/60 backdrop-blur-sm flex justify-between items-center relative overflow-hidden">
              <div className="absolute top-0 right-0 w-48 h-48 bg-emerald-500/5 rounded-full blur-2xl -mr-16 -mt-16"></div>
              
              <div className="space-y-1">
                <span className="text-[10px] font-black text-emerald-400 uppercase tracking-widest bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                  Grader Core Verified
                </span>
                <h4 className="text-lg font-black uppercase tracking-tight text-white mt-2">Subjective Grade Verdict</h4>
                <p className="text-xs font-mono text-slate-400 mt-1 truncate max-w-[280px]">File: {essayData.pdf_file_url.split('/').pop()}</p>
              </div>

              <div className="text-center shrink-0">
                <div className="w-20 h-20 rounded-full border-4 border-slate-800 border-t-emerald-500 flex flex-col items-center justify-center bg-slate-950/80 shadow-xl relative">
                  <p className="text-2xl font-black text-emerald-400 leading-none">{essayData.llm_score}</p>
                  <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest mt-1">/ 100</p>
                </div>
              </div>
            </div>

            {/* Rubrics breakdown */}
            <div className="bg-slate-900/20 rounded-3xl p-6 border border-slate-700/40 space-y-5">
              <h4 className="text-[10px] font-black text-indigo-400 uppercase tracking-[0.2em] mb-4 flex items-center gap-2">
                <Award size={14} /> AI Evaluator Rubrics Matrix
              </h4>

              {essayData.evaluation_rubric?.rubrics_eval && Object.entries(essayData.evaluation_rubric.rubrics_eval).map(([rubricKey, val]) => (
                <div key={rubricKey} className="space-y-2 bg-slate-900/40 p-4 rounded-2xl border border-slate-800/80">
                  <div className="flex justify-between items-end">
                    <span className="text-xs font-black uppercase text-slate-200 capitalize">{rubricKey.replace('_', ' ')}</span>
                    <span className="text-xs font-black text-emerald-400">{val.score} / {val.out_of} pts</span>
                  </div>
                  
                  {/* Progress bar */}
                  <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]" 
                      style={{ width: `${(val.score / val.out_of) * 100}%` }}
                    ></div>
                  </div>
                  
                  <p className="text-[11px] font-medium text-slate-400 leading-relaxed mt-1">
                    {val.feedback}
                  </p>
                </div>
              ))}
            </div>

            {/* Grammar / Corrections block */}
            {essayData.evaluation_rubric?.grammar_check && (
              <div className="bg-slate-900/20 rounded-3xl p-6 border border-slate-700/40 space-y-4">
                <div className="flex justify-between items-center">
                  <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] flex items-center gap-2">
                    <BookOpen size={14} className="text-slate-400" /> Syntactic & Grammar Inspector
                  </h4>
                  <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded ${
                    essayData.evaluation_rubric.grammar_check.error_count === 0 ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                  }`}>
                    {essayData.evaluation_rubric.grammar_check.error_count} Issues Detected
                  </span>
                </div>

                {essayData.evaluation_rubric.grammar_check.error_count === 0 ? (
                  <p className="text-xs text-slate-400 italic">No syntactical grammatical errors detected in OCR text stream.</p>
                ) : (
                  <div className="space-y-2">
                    {essayData.evaluation_rubric.grammar_check.corrections?.map((corr, idx) => (
                      <div key={idx} className="p-3 bg-slate-900/40 rounded-xl text-xs border border-slate-800/80 leading-relaxed">
                        <p className="text-rose-400 font-bold line-through">{corr.original}</p>
                        <p className="text-emerald-400 font-bold mt-1">→ {corr.correction}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Justification Box */}
            <div className="bg-slate-900/30 rounded-3xl p-6 border border-slate-700/40">
              <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-3">
                Grader Synthesized Justification
              </h4>
              <p className="text-xs text-slate-300 font-medium leading-relaxed bg-slate-950/40 p-4 rounded-2xl border border-slate-900/80 whitespace-pre-wrap">
                {essayData.evaluation_rubric?.detailed_justification}
              </p>
            </div>

            {/* Resubmit button */}
            <div className="pt-2">
              <button
                onClick={() => {
                  if (window.confirm("Resubmitting will overwrite your current subjective AI-awarded score. Are you sure you want to proceed?")) {
                    setEssayData(null);
                    setFile(null);
                  }
                }}
                className="w-full py-4 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 rounded-2xl text-xs font-black uppercase tracking-widest transition-all active:scale-95 flex items-center justify-center gap-2"
              >
                <RefreshCw size={14} /> Override Uploaded Answer Script
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
