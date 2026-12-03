import React, { useCallback, useEffect, useState } from 'react';
import { Users, Eye, RefreshCw, VideoOff } from 'lucide-react';
import api from '../../services/api';

const formatClock = (seconds) => {
  const s = Math.max(0, seconds || 0);
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
};

const riskTone = (risk) => {
  if (risk === null || risk === undefined) return 'bg-slate-100 text-slate-400 border-slate-200';
  if (risk >= 0.7) return 'bg-rose-50 text-rose-600 border-rose-100';
  if (risk >= 0.3) return 'bg-amber-50 text-amber-600 border-amber-100';
  return 'bg-emerald-50 text-emerald-600 border-emerald-100';
};

/** Every in-progress exam session, so a proctor can open any student, not only flagged ones. */
export default function LiveSessions({ onDeepDive }) {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchSessions = useCallback(async () => {
    try {
      const res = await api.get('/active_sessions/');
      setSessions(Array.isArray(res.data) ? res.data : []);
      setError(null);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not load live sessions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSessions();
    const interval = setInterval(fetchSessions, 5000);
    return () => clearInterval(interval);
  }, [fetchSessions]);

  return (
    <div className="bg-white rounded-[32px] border border-slate-100 shadow-sm flex flex-col overflow-hidden max-h-[320px]">
      <div className="px-8 py-5 border-b border-slate-100 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-indigo-600 rounded-xl text-white"><Users size={18} /></div>
          <h2 className="text-sm font-black text-slate-900 uppercase tracking-widest">Live Sessions</h2>
          <span className="bg-slate-100 text-slate-500 text-[10px] font-black px-3 py-1 rounded-full uppercase tracking-widest border border-slate-200">
            {sessions.length} in progress
          </span>
        </div>
        <button onClick={fetchSessions} className="p-2 text-slate-400 hover:text-indigo-600 rounded-xl" title="Refresh">
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar">
        {error ? (
          <p className="p-6 text-xs font-bold text-rose-600">{error}</p>
        ) : sessions.length === 0 ? (
          <p className="p-6 text-xs font-bold text-slate-400 uppercase tracking-widest text-center">
            {loading ? 'Loading…' : 'No exams in progress.'}
          </p>
        ) : (
          <table className="w-full text-left">
            <thead className="text-[9px] font-black text-slate-400 uppercase tracking-widest bg-slate-50/60 sticky top-0">
              <tr>
                <th className="px-6 py-2">Student</th>
                <th className="px-3 py-2">Exam</th>
                <th className="px-3 py-2">Time left</th>
                <th className="px-3 py-2">Risk</th>
                <th className="px-3 py-2">Tab / Paste</th>
                <th className="px-6 py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {sessions.map((s) => (
                <tr key={s.session_id} className="text-xs hover:bg-slate-50/60">
                  <td className="px-6 py-3 font-black text-slate-800">{s.student}</td>
                  <td className="px-3 py-3 text-slate-500 truncate max-w-[160px]">{s.contest || 'Practice'}</td>
                  <td className="px-3 py-3 font-mono text-slate-600">
                    {formatClock(s.seconds_left)}
                    {s.paused && <span className="ml-2 text-[9px] font-black uppercase text-amber-600 bg-amber-50 border border-amber-100 px-1.5 py-0.5 rounded">Paused</span>}
                  </td>
                  <td className="px-3 py-3">
                    {s.live ? (
                      <span className={`px-2 py-0.5 rounded-lg border text-[10px] font-black ${riskTone(s.risk)}`}>
                        {(s.risk * 100).toFixed(0)}%{s.violation ? ` · ${s.violation.replace(/_/g, ' ')}` : ''}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-black text-slate-400 uppercase">
                        <VideoOff size={12} /> {s.proctoring ? 'No recent frames' : 'Not verified yet'}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-3 font-mono text-slate-500">{s.tab_switches} / {s.copy_paste_attempts}</td>
                  <td className="px-6 py-3 text-right">
                    <button
                      onClick={() => onDeepDive(s.session_id)}
                      className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest bg-slate-900 hover:bg-indigo-600 text-white px-3 py-1.5 rounded-lg"
                    >
                      <Eye size={12} /> Inspect
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
