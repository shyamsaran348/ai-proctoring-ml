import React, { useState, useEffect } from 'react';
import { 
  X, 
  User, 
  MapPin, 
  Activity, 
  ShieldAlert, 
  Camera, 
  Clock, 
  FileText, 
  ChevronRight,
  TrendingDown,
  TrendingUp,
  Cpu,
  AlertOctagon,
  Eye,
  Crosshair,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Code,
  Copy,
  Check
} from 'lucide-react';
import { isMeasured, notMeasuredLabel } from '../../services/signalStatus';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';

export default function SessionDeepDive({ sessionId, onClose }) {
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('overwatch'); // overwatch, submissions, essay
  const [submissions, setSubmissions] = useState([]);
  const [isSubmissionsLoading, setIsSubmissionsLoading] = useState(false);
  const [selectedSubmission, setSelectedSubmission] = useState(null);
  const [historyError, setHistoryError] = useState(null);

  // Subjective Essay Grading States
  const [essay, setEssay] = useState(null);
  const [isEssayLoading, setIsEssayLoading] = useState(false);
  const [isSavingEssay, setIsSavingEssay] = useState(false);
  const [editedScore, setEditedScore] = useState(0);
  const [editedJustification, setEditedJustification] = useState('');
  const [editedRubrics, setEditedRubrics] = useState({});
  const { toast } = useToast();

  useEffect(() => {
    if (sessionId) {
      fetchHistory();
      if (activeTab === 'submissions') {
        fetchSubmissions();
      } else if (activeTab === 'essay') {
        fetchEssayData();
      }
    }
  }, [sessionId, activeTab]);

  const fetchEssayData = async () => {
    try {
      setIsEssayLoading(true);
      const res = await api.get(`/sessions/${sessionId}/upload_essay/`);
      setEssay(res.data);
      setEditedScore(res.data.llm_score ?? 0);
      setEditedJustification(res.data.evaluation_rubric?.detailed_justification || '');
      setEditedRubrics(res.data.evaluation_rubric?.rubrics_eval || {});
    } catch {
      console.warn("No essay uploaded for this session yet.");
      setEssay(null);
    } finally {
      setIsEssayLoading(false);
    }
  };

  const saveEssayChanges = async () => {
    try {
      setIsSavingEssay(true);
      const updatedRubric = {
        ...essay.evaluation_rubric,
        rubrics_eval: editedRubrics,
        detailed_justification: editedJustification
      };
      
      const res = await api.patch(`/sessions/${sessionId}/upload_essay/`, {
        llm_score: editedScore,
        evaluation_rubric: updatedRubric
      });
      
      setEssay(res.data);
      toast.success("Subjective rubric and scores adjusted successfully.");
    } catch {
      toast.error("Failed to synchronize modified grading results.");
    } finally {
      setIsSavingEssay(false);
    }
  };

  const sendCommand = async (command) => {
    try {
      await api.post(`/sessions/${sessionId}/send_command/`, { command });
      toast.success(`${command} signal broadcasted to Sentinel node.`);
    } catch {
      toast.error("Command broadcast failure - Check proctoring node connectivity.");
    }
  };

  const fetchSubmissions = async () => {
    try {
      setIsSubmissionsLoading(true);
      const res = await api.get(`/sessions/${sessionId}/submissions/`);
      setSubmissions(res.data);
      if (res.data.length > 0 && !selectedSubmission) {
        setSelectedSubmission(res.data[0]);
      }
    } catch {
      console.error("Failed to fetch student submissions.");
    } finally {
      setIsSubmissionsLoading(false);
    }
  };

  const fetchHistory = async () => {
    try {
      setIsLoading(true);
      setHistoryError(null);
      const res = await api.get(`/sessions/${sessionId}/session_history/`);
      setData({ ...res.data, history: Array.isArray(res.data?.history) ? res.data.history : [] });
    } catch (err) {
      console.error("Failed to fetch session deep dive.", err);
      setData({ session_id: sessionId, student_id: 'Unknown', history: [] });
      setHistoryError(err.response?.data?.error || 'Could not load proctoring history for this session.');
    } finally {
      setIsLoading(false);
    }
  };

  // History is chronological (oldest first); the newest entry is the current state.
  const history = data?.history || [];
  const latest = history.length > 0 ? history[history.length - 1] : null;
  const latestMeta = latest?.meta_data || {};
  const pct = (v) => Math.max(0, Math.min(100, Number(v) * 100 || 0));
  const sigStatus = latestMeta.signal_status;
  const audioMeasured = isMeasured(sigStatus, 'uc6_audio');
  const gazeMeasured = isMeasured(sigStatus, 'gam_gaze');
  const evidence = [...history].reverse().find(h => h.frame_url);

  if (!sessionId) return null;

  return (
    <div className="fixed inset-0 z-[100] flex justify-end animate-in fade-in duration-300">
       <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={onClose} />
       
       <div className="relative w-full max-w-4xl bg-white shadow-2xl h-full flex flex-col animate-in slide-in-from-right duration-500 overflow-hidden">
          {/* Header */}
          <div className="bg-slate-900 px-8 py-6 flex justify-between items-center text-white shrink-0 relative overflow-hidden">
             <div className="absolute top-0 right-0 w-64 h-64 bg-indigo-500/10 rounded-full blur-3xl -mr-32 -mt-32"></div>
             
             <div className="relative z-10 flex items-center gap-4">
                <div className="w-14 h-14 bg-white/10 rounded-2xl flex items-center justify-center border border-white/20">
                   <ShieldAlert size={32} className="text-rose-500" />
                </div>
                <div>
                  <h2 className="text-xl font-black uppercase tracking-tight">Investigative Audit Terminal</h2>
                  <p className="text-xs font-mono text-indigo-400 font-bold uppercase tracking-widest mt-0.5">Session: {sessionId.split('-')[0]}</p>
                </div>
             </div>
             
             <button onClick={onClose} className="p-3 bg-white/10 hover:bg-white/20 rounded-2xl transition-all border border-white/10">
                <X size={24} />
             </button>
          </div>

          {/* Premium Navigation Tabs */}
          <div className="bg-slate-900 border-t border-slate-800/80 px-8 py-1 shrink-0 flex items-center gap-6 z-10">
             <button 
                onClick={() => setActiveTab('overwatch')}
                className={`py-3.5 text-[10px] font-black uppercase tracking-widest border-b-2 transition-all ${
                   activeTab === 'overwatch' 
                   ? 'border-indigo-400 text-indigo-400 font-extrabold shadow-[0_4px_12px_-4px_rgba(129,140,248,0.5)]' 
                   : 'border-transparent text-slate-400 hover:text-white'
                }`}
             >
                AI Proctoring Overwatch
             </button>
             <button 
                onClick={() => setActiveTab('submissions')}
                className={`py-3.5 text-[10px] font-black uppercase tracking-widest border-b-2 transition-all ${
                   activeTab === 'submissions' 
                   ? 'border-indigo-400 text-indigo-400 font-extrabold shadow-[0_4px_12px_-4px_rgba(129,140,248,0.5)]' 
                   : 'border-transparent text-slate-400 hover:text-white'
                }`}
             >
                Student Code Submissions
             </button>
             <button 
                onClick={() => setActiveTab('essay')}
                className={`py-3.5 text-[10px] font-black uppercase tracking-widest border-b-2 transition-all ${
                   activeTab === 'essay' 
                   ? 'border-indigo-400 text-indigo-400 font-extrabold shadow-[0_4px_12px_-4px_rgba(129,140,248,0.5)]' 
                   : 'border-transparent text-slate-400 hover:text-white'
                }`}
             >
                Subjective Essay Grader
             </button>
          </div>

          <div className="flex-1 overflow-y-auto custom-scrollbar p-8 bg-slate-50 flex flex-col min-h-0">
             {activeTab === 'submissions' ? (
                isSubmissionsLoading ? (
                   <div className="h-full flex items-center justify-center flex-col text-slate-400 uppercase font-black tracking-widest flex-1">
                      <Activity size={48} className="mb-4 animate-spin text-indigo-500" />
                      Reconstructing Student Sandboxed Actions...
                   </div>
                ) : submissions.length === 0 ? (
                   <div className="h-full flex items-center justify-center flex-col text-slate-400 py-16 flex-1">
                      <Code size={48} className="mb-4 opacity-30 text-indigo-500 animate-pulse" />
                      <p className="text-xs font-black uppercase tracking-widest text-center">No code submissions logged for this session yet.</p>
                   </div>
                ) : (
                   <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 h-full min-h-0 flex-1">
                      {/* Left Column: Submissions Attempts Ledger */}
                      <div className="bg-white rounded-[32px] p-6 border border-slate-100 shadow-sm flex flex-col min-h-0 overflow-y-auto custom-scrollbar max-h-[580px]">
                         <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4">
                            Submission Attempts ({submissions.length})
                         </h3>
                         <div className="space-y-3">
                            {submissions.map((sub, idx) => {
                               const isSelected = selectedSubmission?.id === sub.id;
                               const isPassed = sub.status === 'accepted';
                               return (
                                  <div 
                                     key={sub.id}
                                     onClick={() => setSelectedSubmission(sub)}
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
                                              <XCircle size={16} className={isSelected ? 'text-rose-400' : 'text-rose-500'} />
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

                      {/* Right Column: Submission Deep Grader */}
                      <div className="lg:col-span-2 flex flex-col gap-6 min-h-0 overflow-y-auto custom-scrollbar max-h-[580px]">
                         {selectedSubmission ? (
                            <div className="space-y-6">
                               {/* Grading Verdict Banner */}
                               <div className={`p-6 rounded-[32px] border ${
                                  selectedSubmission.status === 'accepted' 
                                  ? 'bg-emerald-50/50 border-emerald-100 text-emerald-800' 
                                  : 'bg-rose-50/50 border-rose-100 text-rose-800'
                               }`}>
                                  <div className="flex justify-between items-start">
                                     <div>
                                        <h4 className="text-[10px] font-black uppercase tracking-widest opacity-60 mb-1">Grading Ledger Verdict</h4>
                                        <p className="text-lg font-black uppercase tracking-tight">
                                           {selectedSubmission.status.replace(/_/g, ' ')}
                                        </p>
                                     </div>
                                     <div className="text-right">
                                        <p className="text-2xl font-black">{selectedSubmission.score} / {selectedSubmission.max_score} pts</p>
                                        <p className="text-[8px] font-black uppercase tracking-widest opacity-60 mt-0.5">Calculated Score</p>
                                     </div>
                                  </div>
                                  {selectedSubmission.error_message && (
                                     <div className="mt-4 p-4 bg-rose-950 text-rose-200 rounded-2xl font-mono text-[10px] overflow-x-auto leading-relaxed border border-rose-900 shadow-inner">
                                        {selectedSubmission.error_message}
                                     </div>
                                  )}
                               </div>

                               {/* Code Canvas */}
                               <div className="bg-slate-900 rounded-[32px] p-6 text-white border border-slate-800 shadow-xl flex flex-col">
                                  <div className="flex justify-between items-center mb-4">
                                     <h4 className="text-[10px] font-black text-indigo-400 uppercase tracking-widest flex items-center gap-2">
                                        <Code size={14} /> Submission Source Canvas
                                     </h4>
                                     <button 
                                        onClick={() => {
                                           navigator.clipboard.writeText(selectedSubmission.code);
                                           toast.success("Source code copied to clipboard.");
                                        }}
                                        className="p-2.5 bg-white/5 hover:bg-white/10 rounded-xl transition-all border border-white/10 text-[9px] font-black uppercase tracking-widest flex items-center gap-1.5 active:scale-95"
                                     >
                                        <Copy size={12} /> Copy Code
                                     </button>
                                  </div>
                                  <pre className="p-5 bg-slate-950/80 rounded-2xl font-mono text-[11px] overflow-x-auto border border-slate-800/50 leading-relaxed text-slate-300 max-h-72 overflow-y-auto custom-scrollbar">
                                     <code>{selectedSubmission.code}</code>
                                  </pre>
                               </div>

                               {/* Test case analysis */}
                               <div className="bg-white rounded-[32px] p-6 border border-slate-100 shadow-sm flex flex-col">
                                  <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-2">
                                     <Crosshair size={14} className="text-indigo-500" /> Granular Test Grader Ledger
                                  </h4>
                                  
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                     {selectedSubmission.test_results?.map((tr) => {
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
                                                       <XCircle size={14} className="text-rose-500 shrink-0" />
                                                    )}
                                                    <span className="text-[10px] font-black uppercase text-slate-800 tracking-tight truncate max-w-[120px]">{tr.test_case_name}</span>
                                                 </div>
                                                 <span className={`text-[8px] font-black uppercase tracking-widest px-2 py-0.5 rounded shrink-0 ${
                                                    isPrivate ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'
                                                 }`}>
                                                    {isPrivate ? 'Hidden Private' : 'Open Sample'}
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
                          ) : (
                             <div className="h-full flex items-center justify-center flex-col text-slate-400 py-16 flex-1">
                                <Code size={48} className="mb-4 opacity-30 text-indigo-500" />
                                <p className="text-xs font-black uppercase tracking-widest">Select an attempt to inspect details</p>
                             </div>
                          )}
                       </div>
                    </div>
                  )
               ) : activeTab === 'essay' ? (
                  isEssayLoading ? (
                     <div className="h-full flex items-center justify-center flex-col text-slate-400 uppercase font-black tracking-widest flex-1">
                        <Activity size={48} className="mb-4 animate-spin text-indigo-500" />
                        Loading Subjective Answer Script...
                     </div>
                  ) : !essay ? (
                     <div className="h-full flex items-center justify-center flex-col text-slate-400 py-16 flex-1 text-center">
                        <FileText size={48} className="mb-4 opacity-30 text-indigo-500 animate-pulse" />
                        <p className="text-xs font-black uppercase tracking-widest">No subjective essay submission exists for this session.</p>
                     </div>
                  ) : (
                     <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 h-full min-h-0 flex-1">
                        {/* Left: General Info & Override Controls */}
                        <div className="bg-white rounded-[32px] p-6 border border-slate-100 shadow-sm flex flex-col space-y-6 overflow-y-auto custom-scrollbar max-h-[580px]">
                           <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                              Answer Script Overview
                           </h3>
                           
                           <div className="bg-slate-50 p-5 rounded-2xl border border-slate-100 flex items-center gap-4">
                              <div className="p-3 bg-indigo-50 rounded-xl text-indigo-600">
                                 <FileText size={24} />
                              </div>
                              <div className="min-w-0 flex-1">
                                 <p className="text-xs font-black text-slate-900 truncate">
                                    Answer Script · {essay.evaluation_rubric?.status === 'pending_review'
                                      ? <span className="text-amber-600">Needs manual grading</span>
                                      : essay.evaluation_rubric?.status === 'faculty_graded'
                                        ? <span className="text-emerald-600">Faculty graded</span>
                                        : <span className="text-indigo-600">AI graded</span>}
                                 </p>
                                 {essay.evaluation_rubric?.grader_error && (
                                    <p className="text-[10px] text-slate-400 mt-0.5 line-clamp-2">AI grader: {essay.evaluation_rubric.grader_error}</p>
                                 )}
                                 <a 
                                    href={essay.pdf_file_url} 
                                    target="_blank" 
                                    rel="noopener noreferrer" 
                                    className="text-[10px] font-bold text-indigo-600 hover:text-indigo-800 truncate block mt-0.5"
                                 >
                                    Open answer script →
                                 </a>
                              </div>
                           </div>

                           {/* Form override score */}
                           <div className="space-y-2">
                              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                                 Override Subjective Score (0 - 100)
                              </label>
                              <input 
                                 type="number" 
                                 min="0" 
                                 max="100"
                                 value={editedScore} 
                                 onChange={(e) => setEditedScore(parseInt(e.target.value) || 0)}
                                 className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm font-black focus:outline-none focus:border-indigo-500"
                              />
                           </div>

                           {/* Justification Textarea */}
                           <div className="space-y-2">
                              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                                 Adjust Grader Justification
                              </label>
                              <textarea 
                                 rows={6}
                                 value={editedJustification}
                                 onChange={(e) => setEditedJustification(e.target.value)}
                                 className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-xs font-semibold text-slate-600 focus:outline-none focus:border-indigo-500 leading-relaxed"
                              />
                           </div>

                           {/* Save Button */}
                           <button
                              onClick={saveEssayChanges}
                              disabled={isSavingEssay}
                              className="w-full py-4 bg-slate-900 text-white rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-slate-800 transition-all shadow-lg shadow-slate-100 flex items-center justify-center gap-2 active:scale-95"
                           >
                              {isSavingEssay ? 'Synchronizing Grader...' : 'Save Modified Grading & Rubrics'}
                           </button>
                        </div>

                        {/* Right: Detailed Rubric Scores Override Matrix */}
                        <div className="bg-white rounded-[32px] p-6 border border-slate-100 shadow-sm flex flex-col space-y-6 overflow-y-auto custom-scrollbar max-h-[580px]">
                           <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                              Rubric Breakdown Override
                           </h3>
                           
                           <div className="space-y-4">
                              {Object.entries(editedRubrics).map(([rubricKey, val]) => (
                                 <div key={rubricKey} className="p-4 bg-slate-50 rounded-2xl border border-slate-100 space-y-3">
                                    <div className="flex justify-between items-center">
                                       <span className="text-xs font-black uppercase text-slate-800 capitalize">{rubricKey.replace('_', ' ')}</span>
                                       <div className="flex items-center gap-2">
                                          <input 
                                             type="number" 
                                             min="0"
                                             max={val.out_of}
                                             value={val.score}
                                             onChange={(e) => {
                                                const newScore = Math.min(val.out_of, Math.max(0, parseInt(e.target.value) || 0));
                                                setEditedRubrics(prev => ({
                                                   ...prev,
                                                   [rubricKey]: {
                                                      ...val,
                                                      score: newScore
                                                   }
                                                }));
                                             }}
                                             className="w-16 bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs text-center font-black focus:outline-none"
                                          />
                                          <span className="text-xs font-bold text-slate-400">/ {val.out_of} pts</span>
                                       </div>
                                    </div>
                                    
                                    <div className="space-y-1">
                                       <label className="text-[9px] font-black text-slate-400 uppercase tracking-wider">Rubric Feedback</label>
                                       <input 
                                          type="text"
                                          value={val.feedback}
                                          onChange={(e) => {
                                             setEditedRubrics(prev => ({
                                                ...prev,
                                                [rubricKey]: {
                                                   ...val,
                                                   feedback: e.target.value
                                                }
                                             }));
                                          }}
                                          className="w-full bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-500 focus:outline-none focus:border-indigo-500"
                                       />
                                    </div>
                                 </div>
                              ))}
                           </div>
                        </div>
                     </div>
                  )
               ) : (
                  isLoading ? (
                    <div className="h-full flex items-center justify-center flex-col text-slate-400 uppercase font-black tracking-widest flex-1">
                       <Activity size={48} className="mb-4 animate-spin text-indigo-500" />
                       Decoding Black Box Data...
                    </div>
                 ) : (
                    <div className="space-y-8 flex-1">
                       {/* Summary Grid */}
                       <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                          <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-sm flex flex-col">
                             <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2 flex items-center gap-2">
                                <User size={12} /> Target Student
                             </h4>
                             <p className="text-lg font-black text-slate-900 truncate">{data.student_id}</p>
                          </div>
                          <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-sm flex flex-col">
                             <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2 flex items-center gap-2">
                                <Activity size={12} /> Current Risk
                             </h4>
                             <p className="text-2xl font-black text-rose-600">
                                { pct(latest?.risk_score).toFixed(0) }%
                             </p>
                          </div>
                          <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-sm flex flex-col">
                             <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2 flex items-center gap-2">
                                <MapPin size={12} /> Sector Node
                             </h4>
                             <p className="text-lg font-black text-slate-900 uppercase">A1-Global</p>
                          </div>
                          <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-sm flex flex-col bg-slate-900 text-white">
                             <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-500 mb-2 flex items-center gap-2">
                                <Crosshair size={12} /> Violation Count
                             </h4>
                             <p className="text-2xl font-black text-indigo-400">
                                { history.filter(h => h.violation).length }
                             </p>
                          </div>
                       </div>

                       {/* Main Investigation Panel */}
                       <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                          {/* Left: Artifact Timeline */}
                          <div className="lg:col-span-2 flex flex-col gap-6">
                             <div className="bg-white rounded-[32px] p-6 border border-slate-100 shadow-sm flex flex-col flex-1">
                                <h3 className="text-sm font-black text-slate-900 uppercase tracking-widest mb-6 flex items-center gap-2">
                                   <FileText size={16} className="text-indigo-600" /> Evidence Timeline
                                </h3>
                                
                                <div className="space-y-4 max-h-[480px] overflow-y-auto custom-scrollbar pr-2">
                                   {historyError && (
                                      <div className="p-4 rounded-2xl bg-rose-50 border border-rose-100 text-rose-700 text-xs font-bold">{historyError}</div>
                                   )}
                                   {!historyError && history.length === 0 && (
                                      <div className="p-6 rounded-2xl bg-slate-50 border border-dashed border-slate-200 text-slate-400 text-xs font-bold text-center uppercase tracking-widest">No proctoring telemetry recorded for this session yet.</div>
                                   )}
                                   {[...history].reverse().map((event, idx) => (
                                      <div key={idx} className={`p-5 rounded-2xl border transition-all ${
                                         event.violation ? 'bg-red-50/30 border-red-100' : 'bg-slate-50/50 border-slate-100'
                                      }`}>
                                         <div className="flex justify-between items-start mb-3">
                                            <div className="flex items-center gap-3">
                                               <div className={`p-2 rounded-lg ${event.violation ? 'bg-red-500 text-white shadow-lg shadow-red-100' : 'bg-slate-200 text-slate-400'}`}>
                                                  {event.violation ? <AlertOctagon size={16} /> : <Clock size={16} />}
                                               </div>
                                               <div>
                                                  <p className={`text-xs font-black uppercase tracking-tight ${event.violation ? 'text-red-700 font-extrabold' : 'text-slate-700'}`}>
                                                     {event.violation ? event.violation.replace(/_/g, ' ') : 'Stability Pulse Established'}
                                                  </p>
                                                  <p className="text-[10px] font-mono font-bold text-slate-400 mt-0.5">{new Date(event.timestamp).toLocaleTimeString()}</p>
                                               </div>
                                            </div>
                                            <div className="text-right">
                                               <p className={`text-sm font-black ${event.risk_score > 0.7 ? 'text-red-600' : 'text-slate-400'}`}>
                                                  { pct(event.risk_score).toFixed(0) }%
                                               </p>
                                               <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest mt-0.5">Fusion Risk</p>
                                            </div>
                                         </div>

                                         {event.meta_data && typeof event.meta_data === 'object' && (
                                            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 mt-4">
                                               {Object.entries(event.meta_data).filter(([, val]) => ['number', 'string'].includes(typeof val)).map(([key, val]) => (
                                                  <div key={key} className="bg-white/60 p-2 rounded-xl border border-slate-100/50">
                                                     <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest truncate">{key.replace('uc', 'UC')}</p>
                                                     <p className={`text-[10px] font-black ${isMeasured(event.meta_data.signal_status, key) ? 'text-slate-800' : 'text-slate-400'}`}>{!isMeasured(event.meta_data.signal_status, key) ? notMeasuredLabel(event.meta_data.signal_status, key) : typeof val === 'number' ? val.toFixed(3) : val}</p>
                                                  </div>
                                               ))}
                                            </div>
                                         )}
                                      </div>
                                   ))}
                                </div>
                             </div>
                          </div>

                          {/* Right: Technical Stack & Snapshots */}
                          <div className="flex flex-col gap-6">
                             <div className="bg-slate-900 rounded-[32px] p-6 text-white border border-slate-800 shadow-xl overflow-hidden relative">
                                <div className="absolute top-0 right-0 p-4 opacity-5 translate-x-4">
                                   <Cpu size={120} />
                                </div>
                                
                                <h3 className="text-xs font-black text-indigo-400 uppercase tracking-widest mb-6 flex items-center gap-2">
                                   <Cpu size={16} /> Technical Stack Metrics
                                </h3>
                                
                                <div className="space-y-6">
                                   <div className="space-y-2">
                                      <div className="flex justify-between items-end">
                                         <span className="text-[10px] font-black uppercase text-slate-400 leading-none">Acoustic Guard (UC6)</span>
                                         <span className={`text-xs font-black ${audioMeasured ? 'text-indigo-400' : 'text-slate-500'}`}>
                                            { audioMeasured ? `${pct(latestMeta.uc6_audio).toFixed(0)}% Anomaly` : notMeasuredLabel(sigStatus, 'uc6_audio') }
                                         </span>
                                      </div>
                                      <div className="h-1 bg-slate-800 rounded-full overflow-hidden">
                                         <div className="h-full bg-indigo-500 shadow-[0_0_8px_rgba(129,140,248,0.5)]" style={{ width: `${audioMeasured ? pct(latestMeta.uc6_audio) : 0}%` }}></div>
                                      </div>
                                   </div>
                                   <div className="space-y-2">
                                      <div className="flex justify-between items-end">
                                         <span className="text-[10px] font-black uppercase text-slate-400 leading-none">Ocular Focus (GAM/UC4)</span>
                                         <span className={`text-xs font-black ${gazeMeasured ? 'text-emerald-400' : 'text-slate-500'}`}>
                                            { gazeMeasured ? `${(100 - pct(latestMeta.gam_gaze ?? 1)).toFixed(0)}% Shift` : notMeasuredLabel(sigStatus, 'gam_gaze') }
                                         </span>
                                      </div>
                                      <div className="h-1 bg-slate-800 rounded-full overflow-hidden">
                                         <div className="h-full bg-emerald-500" style={{ width: `${gazeMeasured ? 100 - pct(latestMeta.gam_gaze ?? 1) : 0}%` }}></div>
                                      </div>
                                   </div>
                                   <div className="space-y-2">
                                      <div className="flex justify-between items-end">
                                         <span className="text-[10px] font-black uppercase text-slate-400 leading-none">Presence Integrity (UC3)</span>
                                         <span className="text-xs font-black text-rose-400">
                                            { pct(latestMeta.uc3_presence).toFixed(0) }%
                                         </span>
                                      </div>
                                      <div className="h-1 bg-slate-800 rounded-full overflow-hidden">
                                         <div className="h-full bg-emerald-500" style={{ width: `${pct(latestMeta.uc3_presence)}%` }}></div>
                                      </div>
                                   </div>
                                </div>
                             </div>

                             <div className="bg-white rounded-[32px] p-6 border border-slate-100 shadow-sm flex flex-col">
                                <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4 flex items-center justify-between">
                                   Captured Evidence (Artifacts)
                                   <span className="bg-slate-100 p-1 px-2 rounded-lg text-slate-600">{history.filter(h => h.frame_url).length}</span>
                                </h3>

                                <div className="bg-slate-100 rounded-2xl aspect-[4/3] flex flex-col items-center justify-center text-slate-400 overflow-hidden relative">
                                   {evidence ? (
                                      <img 
                                         src={evidence.frame_url} 
                                         alt="Violation Crop"
                                         className="w-full h-full object-cover"
                                      />
                                   ) : (
                                      <>
                                         <Camera size={32} className="mb-2 opacity-40 shrink-0" />
                                         <p className="text-[10px] font-black uppercase tracking-widest">No Visual Evidence Found</p>
                                      </>
                                   )}
                                </div>
                             </div>
                          </div>
                       </div>
                    </div>
                 )
              )}
          </div>

          {/* Footer Action */}
          <div className="p-6 bg-white border-t border-slate-100 flex gap-4 shrink-0 px-8">
             <button 
                onClick={() => sendCommand('WARN')}
                className="flex-1 py-4 bg-amber-500 text-white rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-amber-600 transition-all shadow-lg shadow-amber-50"
             >
                Dispatch Warning
             </button>
             <button 
                onClick={() => sendCommand('PAUSE')}
                className="flex-1 py-4 bg-slate-900 text-white rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-slate-800 transition-all shadow-lg active:scale-95"
             >
                Impose Iron Curtain
             </button>
             <button 
                onClick={() => sendCommand('RESUME')}
                className="flex-1 py-4 bg-emerald-600 text-white rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-emerald-700 transition-all shadow-lg shadow-emerald-50 active:scale-95"
             >
                Lift Curtain (Resume)
             </button>
             <button 
                onClick={() => sendCommand('TERMINATE')}
                className="flex-1 py-4 bg-rose-600 text-white rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-rose-700 transition-all shadow-lg shadow-rose-100 active:scale-95"
             >
                Forced Termination
             </button>
          </div>
       </div>
    </div>
  );
}
