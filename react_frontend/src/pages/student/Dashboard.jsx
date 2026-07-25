import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import StudentResultInspector from '../../components/exam/StudentResultInspector';
import { 
  LogOut, 
  BookOpen, 
  Clock, 
  AlertTriangle, 
  CheckCircle, 
  Shield, 
  Trophy, 
  User as UserIcon,
  Activity,
  History,
  ChevronRight
} from 'lucide-react';

export default function Dashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [exams, setExams] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const { toast } = useToast();
  const [selectedInspectContestId, setSelectedInspectContestId] = useState(null);
  
  const [stats, setStats] = useState({
    total: 0,
    completed: 0,
    integrity: "98%"
  });

  useEffect(() => {
    fetchExams();
  }, [user]);

  const fetchExams = async () => {
    try {
       setIsLoading(true);
       setError(null);
       const res = await api.get('/contests/', {
         params: { student_id: user?.username || user?.email }
       });
       setExams(res.data);
       
       // Calculate basic stats
       const comp = res.data.filter(e => e.status === 'completed').length;
       setStats(prev => ({
         ...prev,
         total: res.data.length,
         completed: comp
       }));
    } catch (err) {
       setError("Failed to load assessments from server.");
    } finally {
       setIsLoading(false);
    }
  };

  const checkAndStartExam = async (examId) => {
    try {
      const res = await api.post(`/contests/${examId}/start_exam/`, {
        student_id: user?.email || user?.username,
      });
      const sessionData = res.data;
      navigate(`/arena/${sessionData.session_id}`);
    } catch (err) {
      toast.error(err.response?.data?.error || "Failed to start session.");
    }
  };


  return (
    <div className="min-h-screen bg-slate-950 flex flex-col text-slate-300 font-sans">
      {/* Navbar */}
      <nav className="bg-slate-950/85 backdrop-blur-md border-b border-slate-900 px-8 py-4 flex justify-between items-center sticky top-0 z-50">
        <div className="flex items-center space-x-3.5">
          <div className="bg-indigo-600/20 border border-indigo-500/30 p-2 rounded-lg text-indigo-400">
             <Shield size={20} />
          </div>
          <div>
            <h1 className="text-md font-semibold text-slate-100 tracking-wider uppercase">Exam Portal</h1>
            <div className="flex items-center gap-1.5 mt-0.5">
              <div className="w-1 h-1 rounded-full bg-emerald-500 animate-pulse"></div>
              <p className="text-[9px] text-slate-500 font-mono uppercase tracking-wider">Secure Monitoring Active</p>
            </div>
          </div>
        </div>
        <div className="flex items-center space-x-4">
          <div className="flex items-center gap-2.5 bg-slate-900/40 px-3.5 py-1.5 rounded-lg border border-slate-800/80">
             <div className="w-5 h-5 rounded bg-indigo-500/10 flex items-center justify-center text-indigo-400 border border-indigo-500/20">
                <UserIcon size={12} />
             </div>
             <p className="text-xs font-medium text-slate-200">{user?.username || user?.email}</p>
          </div>
          <button 
            onClick={logout}
            className="p-2 text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 rounded border border-transparent hover:border-rose-500/10 transition-all active:scale-95"
            title="Log Out"
          >
            <LogOut size={16} />
          </button>
        </div>
      </nav>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-8">
        {/* Profile Performance Header */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-5 mb-8">
           <div className="lg:col-span-1 glass-card rounded-xl p-6">
              <div className="w-10 h-10 bg-indigo-600/15 border border-indigo-500/30 rounded-lg flex items-center justify-center text-indigo-400 mb-4">
                 <Trophy size={20} />
              </div>
              <h2 className="text-[10px] font-mono text-slate-500 uppercase tracking-wider mb-0.5">Academic Rank</h2>
              <p className="text-2xl font-semibold text-slate-100 mb-0.5">Senior</p>
              <p className="text-[9px] font-mono text-indigo-400 uppercase tracking-wide">Validation Stage</p>
           </div>
           
           <div className="lg:col-span-3 glass-card rounded-xl p-6 grid grid-cols-1 md:grid-cols-3 gap-6 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-500/5 rounded-full blur-2xl"></div>
              
              <div className="relative">
                 <h3 className="text-[9px] font-semibold uppercase text-indigo-400 tracking-wider mb-2.5 flex items-center gap-1.5">
                    <Activity size={12} /> System Integrity
                 </h3>
                 <p className="text-3xl font-semibold text-slate-100 mb-1.5">{stats.integrity}</p>
                 <div className="w-full bg-slate-800 h-1 rounded-full overflow-hidden">
                    <div className="bg-emerald-500 h-full w-[98%]"></div>
                 </div>
              </div>
              
              <div className="relative border-l border-slate-850 pl-6">
                 <h3 className="text-[9px] font-semibold uppercase text-slate-400 tracking-wider mb-2.5 flex items-center gap-1.5">
                    <BookOpen size={12} /> Assessments
                 </h3>
                 <p className="text-3xl font-semibold text-slate-100 mb-0.5">{stats.total}</p>
                 <p className="text-[9px] font-mono text-slate-500 uppercase">Total Allocated</p>
              </div>

              <div className="relative border-l border-slate-850 pl-6">
                 <h3 className="text-[9px] font-semibold uppercase text-emerald-400 tracking-wider mb-2.5 flex items-center gap-1.5">
                    <CheckCircle size={12} /> Completed
                 </h3>
                 <p className="text-3xl font-semibold text-emerald-400 mb-0.5">{stats.completed}</p>
                 <p className="text-[9px] font-mono text-slate-500 uppercase">Verified Submissions</p>
              </div>
           </div>
        </div>

        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-lg font-semibold text-slate-200 uppercase tracking-wider">Live Assessments</h2>
            <p className="text-slate-500 font-medium text-xs mt-0.5">Assigned tests requiring secure proctoring sessions.</p>
          </div>
          <div className="flex gap-2">
             <div onClick={fetchExams} className="p-2 rounded-lg bg-slate-900/40 hover:bg-slate-900/80 border border-slate-800 text-slate-400 hover:text-indigo-400 transition-colors cursor-pointer">
                <History size={16} />
             </div>
          </div>
        </div>

        {error && (
          <div className="mb-6 bg-rose-950/20 p-4 rounded-lg border border-rose-500/20 flex items-center">
             <AlertTriangle className="text-rose-400 mr-2.5 shrink-0" size={16} />
             <p className="text-rose-300 text-xs font-medium">{error}</p>
          </div>
        )}

        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map(i => (
              <div key={i} className="glass-card rounded-xl p-6 animate-pulse h-56">
                <div className="h-3 bg-slate-800 rounded-full w-1/4 mb-4"></div>
                <div className="h-6 bg-slate-900 rounded w-3/4 mb-3"></div>
                <div className="h-3 bg-slate-900 rounded w-full mb-1"></div>
                <div className="h-3 bg-slate-900 rounded w-5/6 mb-8"></div>
                <div className="h-10 bg-slate-900 rounded-lg w-full mt-auto"></div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {exams.length === 0 ? (
               <div className="col-span-full py-16 text-center bg-slate-900/10 rounded-xl border border-dashed border-slate-850">
                 <div className="w-12 h-12 bg-slate-900/40 rounded-lg flex items-center justify-center mx-auto mb-4 border border-slate-800">
                    <BookOpen size={20} className="text-slate-500" />
                 </div>
                 <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Assessments Empty</p>
                 <p className="text-[11px] text-slate-500 mt-1">No active exam channels assigned to this profile.</p>
               </div>
            ) : (
              exams.map(exam => (
                <div 
                  key={exam.id} 
                  className={`glass-card rounded-xl p-6 border transition-all duration-300 flex flex-col group relative overflow-hidden ${
                    exam.status === 'completed' 
                    ? 'opacity-60 bg-slate-900/10' 
                    : 'hover:border-indigo-500/50 hover:bg-slate-900/35 hover:-translate-y-1'
                  }`}
                >
                  {exam.status !== 'completed' && (
                    <div className="absolute top-0 right-0 px-2.5 py-1 bg-indigo-600/20 border-b border-l border-indigo-500/20 text-indigo-400 text-[8px] font-mono uppercase tracking-wider rounded-bl-lg">
                      Secure Link
                    </div>
                  )}

                  <div className="flex justify-between items-start mb-4">
                     <span className="text-[8px] font-mono text-indigo-400 uppercase tracking-wider bg-indigo-500/5 px-2 py-0.5 rounded border border-indigo-500/10">
                        {exam.status === 'completed' ? 'Archived' : 'Active'}
                     </span>
                     {exam.status === 'completed' && <CheckCircle className="text-emerald-500" size={18} />}
                  </div>
                  
                  <h3 className="text-md font-semibold text-slate-200 mb-2 transition-colors uppercase tracking-tight">{exam.title}</h3>
                  <p className="text-slate-400 text-[11px] leading-relaxed mb-6 line-clamp-3">
                    {exam.description || 'Secure access protocols specified for this contest channel.'}
                  </p>
                  
                  <div className="mt-auto">
                    {exam.status === 'completed' ? (
                      <button
                        onClick={() => setSelectedInspectContestId(exam.id)}
                        className="w-full py-2 bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-slate-700 text-slate-300 rounded-lg text-[10px] font-semibold uppercase tracking-wider transition-all flex justify-center items-center gap-1.5 active:scale-95"
                      >
                        <Trophy size={12} className="text-indigo-400" /> Inspect Results
                      </button>
                    ) : (
                      <button
                        onClick={() => checkAndStartExam(exam.id)}
                        className="w-full py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-[10px] font-semibold uppercase tracking-wider transition-all flex justify-center items-center gap-1.5 active:scale-95 shadow-sm shadow-indigo-950/20"
                      >
                        Establish Secure Link <ChevronRight size={12} />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

      </main>

      {selectedInspectContestId && (
        <StudentResultInspector 
          contestId={selectedInspectContestId}
          studentId={user?.username || user?.email}
          onClose={() => setSelectedInspectContestId(null)}
        />
      )}
    </div>
  );
}
