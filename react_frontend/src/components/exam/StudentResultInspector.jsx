import React, { useState, useEffect } from 'react';
import { X, Award, Code, BookOpen, AlertCircle, FileText, CheckCircle2, ChevronRight } from 'lucide-react';
import api from '../../services/api';

export default function StudentResultInspector({ contestId, studentId, onClose }) {
  const [submissions, setSubmissions] = useState([]);
  const [essay, setEssay] = useState(null);
  const [activeTab, setActiveTab] = useState('essay'); // essay, code
  const [selectedSub, setSelectedSub] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchGradingData();
  }, [contestId, studentId]);

  const fetchGradingData = async () => {
    try {
      setLoading(true);
      setError(null);
      
      // 1. Fetch Session ID for this student
      const sessRes = await api.get(`/contests/${contestId}/student_session/`, {
        params: { student_id: studentId }
      });
      
      const sessionData = sessRes.data;
      
      // 2. Fetch submissions
      try {
        const subRes = await api.get(`/sessions/${sessionData.session_id}/submissions/`);
        setSubmissions(subRes.data);
        if (subRes.data.length > 0) {
          setSelectedSub(subRes.data[0]);
        }
      } catch {
        console.warn("No code submissions found for session:", sessionData.session_id);
      }

      // 3. Fetch subjective essay if any exists
      try {
        const essayRes = await api.get(`/sessions/${sessionData.session_id}/upload_essay/`);
        setEssay(essayRes.data);
        setActiveTab('essay');
      } catch {
        // No essay found, default to code tab if submissions exist
        setActiveTab('code');
      }
      
    } catch {
      setError("No grading evaluation records discovered for this contest.");
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/40 backdrop-blur-sm animate-in fade-in duration-300">
        <div className="bg-slate-900 text-white rounded-3xl p-8 max-w-sm w-full text-center border border-slate-800 shadow-2xl">
          <div className="w-16 h-16 rounded-full border-4 border-slate-700 border-t-indigo-500 animate-spin mx-auto mb-4"></div>
          <p className="text-xs font-black uppercase tracking-widest text-indigo-400">Reconstructing Grade Reports...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[100] flex justify-end animate-in fade-in duration-300">
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={onClose} />

      <div className="relative w-full max-w-4xl bg-slate-50 shadow-2xl h-full flex flex-col animate-in slide-in-from-right duration-500 overflow-hidden text-slate-800">
        
        {/* Header */}
        <div className="bg-slate-900 px-8 py-6 flex justify-between items-center text-white shrink-0 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-indigo-500/10 rounded-full blur-3xl -mr-32 -mt-32"></div>
          
          <div className="relative z-10 flex items-center gap-4">
            <div className="w-14 h-14 bg-indigo-600/30 rounded-2xl flex items-center justify-center border border-indigo-500/20 shadow-lg text-indigo-400">
              <Award size={32} />
            </div>
            <div>
              <h2 className="text-xl font-black uppercase tracking-tight">AI Evaluation Report Card</h2>
              <p className="text-xs font-mono text-indigo-400 font-bold uppercase tracking-widest mt-0.5">Student ID: {studentId}</p>
            </div>
          </div>

          <button onClick={onClose} className="p-3 bg-white/10 hover:bg-white/20 rounded-2xl transition-all border border-white/10">
            <X size={24} />
          </button>
        </div>

        {/* Tab switchers */}
        <div className="bg-slate-900 border-t border-slate-800/80 px-8 py-1 shrink-0 flex items-center gap-6 z-10">
          {essay && (
            <button 
              onClick={() => setActiveTab('essay')}
              className={`py-3.5 text-[10px] font-black uppercase tracking-widest border-b-2 transition-all ${
                activeTab === 'essay' 
                ? 'border-indigo-400 text-indigo-400 font-extrabold shadow-[0_4px_12px_-4px_rgba(129,140,248,0.5)]' 
                : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              Subjective Rubrics Report
            </button>
          )}
          <button 
            onClick={() => setActiveTab('code')}
            className={`py-3.5 text-[10px] font-black uppercase tracking-widest border-b-2 transition-all ${
              activeTab === 'code' 
              ? 'border-indigo-400 text-indigo-400 font-extrabold shadow-[0_4px_12px_-4px_rgba(129,140,248,0.5)]' 
              : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            Coding Submissions Matrix
          </button>
        </div>

        {/* Workspace Body */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-8 bg-slate-50 flex flex-col min-h-0">
          {error ? (
            <div className="h-full flex items-center justify-center flex-col text-slate-400 py-16 flex-1 text-center max-w-md mx-auto">
              <AlertCircle size={48} className="mb-4 text-rose-500 animate-pulse" />
              <p className="text-xs font-black uppercase tracking-widest mb-2">Evaluation Ledger Locked</p>
              <p className="text-xs font-medium text-slate-500 leading-relaxed">{error}</p>
            </div>
          ) : activeTab === 'essay' && essay ? (
            /* SUBJECTIVE ESSAY RUBRICS INSPECTOR */
            <div className="space-y-6 animate-in fade-in duration-300">
              
              {/* Score ring header */}
              <div className="bg-white rounded-[32px] p-6 border border-slate-100 shadow-sm flex justify-between items-center relative overflow-hidden">
                <div className="absolute top-0 right-0 w-48 h-48 bg-indigo-500/5 rounded-full blur-2xl -mr-16 -mt-16"></div>
                <div>
                  <span className="bg-indigo-50 border border-indigo-100 text-indigo-600 text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full">
                     {essay.llm_score === null || essay.llm_score === undefined ? 'Awaiting Faculty Grading' : 'Graded'}
                  </span>
                  <h4 className="text-xl font-black uppercase tracking-tight mt-3 text-slate-900">Subjective Grade Verdict</h4>
                  <p className="text-xs font-mono text-slate-400 mt-1 truncate max-w-[280px]">File: {(essay.pdf_file_url || '').split('/').pop()}</p>
                </div>
                <div className="text-center shrink-0">
                  <div className="w-24 h-24 rounded-full border-4 border-slate-100 border-t-indigo-600 flex flex-col items-center justify-center bg-slate-900 shadow-xl text-white relative">
                    <p className="text-3xl font-black text-indigo-400 leading-none">{essay.llm_score ?? '—'}</p>
                    <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest mt-1">/ 100</p>
                  </div>
                </div>
              </div>

              {/* Rubric evaluation breakdown */}
              <div className="bg-white rounded-[32px] p-6 border border-slate-100 shadow-sm space-y-5">
                <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-4 flex items-center gap-2">
                  <Award size={14} className="text-indigo-500" /> Granular Rubrics Evaluator
                </h4>
                
                {essay.evaluation_rubric?.rubrics_eval && Object.entries(essay.evaluation_rubric.rubrics_eval).map(([key, val]) => (
                  <div key={key} className="space-y-2 bg-slate-50 p-4 rounded-2xl border border-slate-100/50">
                    <div className="flex justify-between items-end">
                      <span className="text-xs font-black uppercase text-slate-800 capitalize">{key.replace('_', ' ')}</span>
                      <span className="text-xs font-black text-indigo-600">{val.score} / {val.out_of} pts</span>
                    </div>
                    {/* Progress bar */}
                    <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
                      <div className="h-full bg-indigo-600 shadow-[0_0_8px_rgba(79,70,229,0.5)]" style={{ width: `${(val.score / val.out_of) * 100}%` }}></div>
                    </div>
                    <p className="text-[11px] font-medium text-slate-500 leading-relaxed mt-1">
                      {val.feedback}
                    </p>
                  </div>
                ))}
              </div>

              {/* Grammatical and corrections inspection */}
              {essay.evaluation_rubric?.grammar_check && essay.llm_score !== null && essay.llm_score !== undefined && (
                <div className="bg-white rounded-[32px] p-6 border border-slate-100 shadow-sm space-y-4">
                  <div className="flex justify-between items-center">
                    <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] flex items-center gap-2">
                      <BookOpen size={14} className="text-slate-400" /> Grammatical Tracebacks
                    </h4>
                    <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded ${
                      essay.evaluation_rubric.grammar_check.error_count === 0 ? 'bg-emerald-50 text-emerald-600 border border-emerald-100' : 'bg-amber-50 text-amber-600 border border-amber-100'
                    }`}>
                      {essay.evaluation_rubric.grammar_check.error_count} Corrections Generated
                    </span>
                  </div>

                  {essay.evaluation_rubric.grammar_check.error_count === 0 ? (
                    <p className="text-xs text-slate-400 italic">Excellent grammar score! Zero errors flagged by Gemini core.</p>
                  ) : (
                    <div className="space-y-2">
                      {essay.evaluation_rubric.grammar_check.corrections?.map((corr, idx) => (
                        <div key={idx} className="p-3 bg-slate-50 rounded-xl text-xs border border-slate-100 leading-relaxed">
                          <p className="text-rose-600 font-bold line-through">{corr.original}</p>
                          <p className="text-emerald-600 font-bold mt-1">→ {corr.correction}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Justification justification */}
              <div className="bg-white rounded-[32px] p-6 border border-slate-100 shadow-sm">
                <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-3">
                  AI Evaluator Justification
                </h4>
                <p className="text-xs text-slate-600 font-medium leading-relaxed bg-slate-50 p-4 rounded-2xl border border-slate-100 whitespace-pre-wrap">
                  {essay.evaluation_rubric?.detailed_justification}
                </p>
              </div>

            </div>
          ) : (
            /* CODING SUBMISSIONS MATRIX */
            submissions.length === 0 ? (
              <div className="h-full flex items-center justify-center flex-col text-slate-400 py-16 flex-1 text-center">
                <Code size={48} className="mb-4 opacity-30 text-indigo-500" />
                <p className="text-xs font-black uppercase tracking-widest">No code submissions logged for this exam session.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 h-full min-h-0 flex-1">
                {/* Left Attempts Column */}
                <div className="bg-white rounded-[32px] p-6 border border-slate-100 shadow-sm flex flex-col min-h-0 overflow-y-auto custom-scrollbar max-h-[580px]">
                  <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4">
                     Submissions Log ({submissions.length})
                  </h3>
                  <div className="space-y-3">
                    {submissions.map((sub, idx) => {
                       const isSelected = selectedSub?.id === sub.id;
                       const isPassed = sub.status === 'accepted';
                       return (
                          <div 
                             key={sub.id}
                             onClick={() => setSelectedSub(sub)}
                             className={`p-4 rounded-2xl border cursor-pointer transition-all duration-300 group hover:scale-[1.02] ${
                                isSelected 
                                ? 'bg-slate-900 border-slate-900 text-white shadow-xl shadow-slate-200' 
                                : 'bg-slate-50 hover:bg-slate-100/70 border-slate-100 text-slate-700'
                             }`}
                          >
                             <div className="flex justify-between items-start mb-2">
                                <div className="flex items-center gap-2">
                                   {isPassed ? (
                                      <CheckCircle2 size={16} className={isSelected ? 'text-indigo-400' : 'text-emerald-500'} />
                                   ) : (
                                      <AlertCircle size={16} className={isSelected ? 'text-rose-400' : 'text-rose-500'} />
                                   )}
                                   <span className={`text-[10px] font-black uppercase tracking-wider ${isSelected ? 'text-indigo-400 font-extrabold' : 'text-slate-500'}`}>
                                      Attempt #{submissions.length - idx}
                                   </span>
                                </div>
                                <span className="text-[9px] font-mono opacity-60 font-bold">
                                   {new Date(sub.submitted_at).toLocaleTimeString()}
                                </span>
                             </div>
                             
                             <div className="flex justify-between items-end mt-4">
                                <span className={`text-[9px] font-mono font-black uppercase px-2 py-0.5 rounded ${
                                   isSelected ? 'bg-slate-800 text-indigo-300' : 'bg-slate-200/50 text-slate-600'
                                }`}>
                                   {sub.language}
                                </span>
                                <span className={`text-xs font-black ${isPassed ? (isSelected ? 'text-emerald-300' : 'text-emerald-600') : (isSelected ? 'text-rose-300' : 'text-rose-600')}`}>
                                   {sub.score} / {sub.max_score} pts
                                </span>
                             </div>
                          </div>
                       );
                    })}
                  </div>
                </div>

                {/* Right Submission Detail Column */}
                <div className="lg:col-span-2 flex flex-col gap-6 min-h-0 overflow-y-auto custom-scrollbar max-h-[580px]">
                  {selectedSub && (
                    <div className="space-y-6">
                      
                      {/* Verdict banner */}
                      <div className={`p-6 rounded-[32px] border ${
                         selectedSub.status === 'accepted' 
                         ? 'bg-emerald-50 border-emerald-100 text-emerald-800' 
                         : 'bg-rose-50 border-rose-100 text-rose-800'
                      }`}>
                         <div className="flex justify-between items-start">
                            <div>
                               <h4 className="text-[10px] font-black uppercase tracking-widest opacity-60 mb-1">Grading Verdict</h4>
                               <p className="text-lg font-black uppercase tracking-tight">
                                  {selectedSub.status.replace(/_/g, ' ')}
                               </p>
                            </div>
                            <div className="text-right">
                               <p className="text-2xl font-black">{selectedSub.score} / {selectedSub.max_score} pts</p>
                               <p className="text-[8px] font-black uppercase tracking-widest opacity-60 mt-0.5">Awarded Marks</p>
                            </div>
                         </div>
                         {selectedSub.error_message && (
                            <div className="mt-4 p-4 bg-slate-900 text-rose-300 rounded-2xl font-mono text-[10px] overflow-x-auto leading-relaxed border border-slate-800 shadow-inner">
                               {selectedSub.error_message}
                            </div>
                         )}
                      </div>

                      {/* Code pre */}
                      <div className="bg-slate-900 rounded-[32px] p-6 text-white border border-slate-800 shadow-xl flex flex-col">
                         <h4 className="text-[10px] font-black text-indigo-400 uppercase tracking-widest mb-4 flex items-center gap-2">
                            <Code size={14} /> Submitted Solution Source
                         </h4>
                         <pre className="p-5 bg-slate-950/80 rounded-2xl font-mono text-[11px] overflow-x-auto border border-slate-800/50 leading-relaxed text-slate-300 max-h-72 overflow-y-auto custom-scrollbar">
                            <code>{selectedSub.code}</code>
                         </pre>
                      </div>

                      {/* Test case breakdown */}
                      <div className="bg-white rounded-[32px] p-6 border border-slate-100 shadow-sm flex flex-col">
                         <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-2">
                            <ChevronRight size={14} className="text-indigo-500" /> Granular Grader Ledger
                         </h4>
                         <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {selectedSub.test_results?.map((tr) => {
                               const isPrivate = tr.test_case_name.toLowerCase().includes('private') || tr.test_case_name.toLowerCase().includes('stress');
                               return (
                                  <div 
                                     key={tr.id}
                                     className={`p-4 rounded-2xl border transition-all duration-300 ${
                                        tr.is_passed 
                                        ? 'bg-emerald-50/20 border-emerald-100/50' 
                                        : 'bg-rose-50/20 border-rose-100/50'
                                     }`}
                                  >
                                     <div className="flex justify-between items-start mb-3">
                                        <div className="flex items-center gap-2">
                                           {tr.is_passed ? (
                                              <CheckCircle2 size={14} className="text-emerald-500 shrink-0" />
                                           ) : (
                                              <AlertCircle size={14} className="text-rose-500 shrink-0" />
                                           )}
                                           <span className="text-[10px] font-black uppercase text-slate-800 tracking-tight truncate max-w-[120px]">{tr.test_case_name}</span>
                                        </div>
                                        <span className={`text-[8px] font-black uppercase tracking-widest px-2 py-0.5 rounded shrink-0 ${
                                           isPrivate ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'
                                        }`}>
                                           {isPrivate ? 'Private' : 'Sample'}
                                        </span>
                                     </div>

                                     <div className="mt-2 space-y-1.5 text-[9px] font-mono text-slate-600 bg-white/60 p-3 rounded-xl border border-slate-100/30">
                                        {tr.input_data && (
                                           <p className="truncate"><span className="font-black text-slate-400 uppercase tracking-wider text-[8px] mr-1">Input:</span> {tr.input_data}</p>
                                        )}
                                        {tr.expected_output && (
                                           <p className="truncate"><span className="font-black text-slate-400 uppercase tracking-wider text-[8px] mr-1">Expected:</span> {tr.expected_output}</p>
                                        )}
                                        <p className="truncate"><span className="font-black text-slate-400 uppercase tracking-wider text-[8px] mr-1">Actual:</span> {tr.actual_output || 'null'}</p>
                                        {tr.error_message && (
                                           <p className="text-rose-600 font-bold overflow-x-auto mt-1 leading-normal border-t border-rose-100/30 pt-1">{tr.error_message}</p>
                                        )}
                                     </div>
                                  </div>
                               );
                            })}
                         </div>
                      </div>

                    </div>
                  )}
                </div>

              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
