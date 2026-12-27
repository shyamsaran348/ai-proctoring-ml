import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import { Activity, BookOpen, Database, LogOut } from 'lucide-react';
import LiveAlertStream from '../../components/faculty/LiveAlertStream';
import ViolationGallery from '../../components/faculty/ViolationGallery';
import AssessmentVault from '../../components/faculty/AssessmentVault';
import QuestionBank from '../../components/faculty/QuestionBank';
import SessionDeepDive from '../../components/faculty/SessionDeepDive';
import ExamDesigner from '../../components/faculty/ExamDesigner';
import LiveSessions from '../../components/faculty/LiveSessions';
import { Brand, IconButton, PageHeader, Stat } from '../../components/ui';
import { cx } from '../../components/ui/format';

const NAV = [
  { id: 'assessments', label: 'Exams', icon: BookOpen },
  { id: 'overwatch', label: 'Monitoring', icon: Activity },
  { id: 'repository', label: 'Question bank', icon: Database },
];

function Monitoring({ onDeepDive }) {
  const [liveStats, setLiveStats] = useState({ active_sessions: 0, verified_students: 0, recent_anomalies: 0 });

  useEffect(() => {
    const fetchStats = async () => {
      try {
        const res = await api.get('/dashboard_stats/');
        setLiveStats(res.data);
      } catch {
        // keep the last numbers
      }
    };
    fetchStats();
    const interval = setInterval(fetchStats, 30000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div>
      <PageHeader title="Monitoring" description="Students taking exams right now, and anything the system has flagged." />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Taking an exam now" value={liveStats.active_sessions} />
        <Stat label="Identity verified" value={liveStats.verified_students} hint="Students with a confirmed face match" />
        <Stat label="Flags in the last 24 hours" value={liveStats.recent_anomalies} />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-6">
          <LiveSessions onDeepDive={onDeepDive} />
          <ViolationGallery onDeepDive={onDeepDive} />
        </div>
        <div className="min-w-0">
          <LiveAlertStream onDeepDive={onDeepDive} />
        </div>
      </div>
    </div>
  );
}

export default function CommandCenter() {
  const { user, logout } = useAuth();
  const [activeTab, setActiveTab] = useState('assessments');
  const [selectedSession, setSelectedSession] = useState(null);
  const [editingContestId, setEditingContestId] = useState(null);
  const [examsVersion, setExamsVersion] = useState(0);

  return (
    <div className="flex min-h-screen bg-stone-50">
      <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r border-stone-200 bg-white">
        <div className="px-5 py-5">
          <Brand subtitle="Faculty" />
        </div>
        <nav aria-label="Main" className="flex-1 space-y-0.5 px-3">
          {NAV.map((item) => {
            const { id, label } = item;
            const Icon = item.icon;
            const active = activeTab === id;
            return (
              <button key={id} type="button" onClick={() => setActiveTab(id)} aria-current={active ? 'page' : undefined}
                className={cx('flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors',
                  active ? 'bg-stone-100 font-medium text-stone-900' : 'text-stone-600 hover:bg-stone-50 hover:text-stone-900')}>
                <Icon size={16} className={active ? 'text-accent-700' : 'text-stone-400'} aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </nav>
        <div className="flex items-center gap-3 border-t border-stone-200 px-4 py-3">
          {/* Initials drawn locally: an external avatar service would receive the username. */}
          <div aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-100 text-[13px] font-semibold uppercase text-accent-800">
            {(user?.username || '?').slice(0, 1)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-stone-900">{user?.username || 'Faculty'}</p>
            <p className="text-xs text-stone-500">Faculty</p>
          </div>
          <IconButton icon={LogOut} label="Sign out" onClick={logout} />
        </div>
      </aside>

      <main className="min-w-0 flex-1 px-8 py-8 lg:px-10">
        <div className="mx-auto max-w-6xl">
          {activeTab === 'overwatch' && <Monitoring onDeepDive={setSelectedSession} />}
          {activeTab === 'assessments' && <AssessmentVault onOpenDesigner={setEditingContestId} refreshKey={examsVersion} />}
          {activeTab === 'repository' && <QuestionBank />}
        </div>
      </main>

      {selectedSession && <SessionDeepDive sessionId={selectedSession} onClose={() => setSelectedSession(null)} />}
      {editingContestId && (
        <ExamDesigner contestId={editingContestId}
          onClose={() => { setEditingContestId(null); setExamsVersion((v) => v + 1); }} />
      )}
    </div>
  );
}
