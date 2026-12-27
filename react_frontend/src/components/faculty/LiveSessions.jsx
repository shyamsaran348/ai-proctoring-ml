import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Users, VideoOff } from 'lucide-react';
import api from '../../services/api';
import { Badge, Button, Card, CardHeader, EmptyState, IconButton } from '../ui';

const formatClock = (seconds) => {
  const s = Math.max(0, seconds || 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};

const riskTone = (risk) => (risk >= 0.7 ? 'danger' : risk >= 0.3 ? 'warning' : 'success');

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
      setError(err.response?.data?.error || 'Live sessions could not be loaded.');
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
    <Card>
      <CardHeader
        title="In progress"
        description={`${sessions.length} student${sessions.length === 1 ? '' : 's'} taking an exam now · updates every 5 seconds`}
        actions={<IconButton icon={RefreshCw} label="Refresh" onClick={fetchSessions} />}
      />
      {error ? (
        <p className="px-5 py-6 text-[13px] text-red-700">{error}</p>
      ) : sessions.length === 0 ? (
        <EmptyState icon={Users} title={loading ? 'Loading…' : 'No one is taking an exam right now'} className="py-10" />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-stone-200 text-[13px] text-stone-500">
              <tr>
                <th scope="col" className="px-5 py-2.5 font-medium">Student</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Exam</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Time left</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Risk</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Tab switches / pastes</th>
                <th scope="col" className="px-5 py-2.5"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {sessions.map((s) => (
                <tr key={s.session_id} className="hover:bg-stone-50/60">
                  <td className="px-5 py-3 font-medium text-stone-900">{s.student}</td>
                  <td className="max-w-[200px] truncate px-3 py-3 text-stone-600">{s.contest || 'Practice'}</td>
                  <td className="px-3 py-3 text-stone-700 tabular">
                    {formatClock(s.seconds_left)}
                    {s.paused && <Badge tone="warning" className="ml-2">Paused</Badge>}
                  </td>
                  <td className="px-3 py-3">
                    {s.live ? (
                      <Badge tone={riskTone(s.risk)}>
                        {(s.risk * 100).toFixed(0)}%{s.violation ? ` · ${s.violation.replace(/_/g, ' ')}` : ''}
                      </Badge>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-[13px] text-stone-500">
                        <VideoOff size={14} aria-hidden="true" /> {s.proctoring ? 'No recent frames' : 'Not verified yet'}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-stone-600 tabular">{s.tab_switches} / {s.copy_paste_attempts}</td>
                  <td className="px-5 py-3 text-right">
                    <Button variant="secondary" size="sm" onClick={() => onDeepDive(s.session_id)}>Open</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
