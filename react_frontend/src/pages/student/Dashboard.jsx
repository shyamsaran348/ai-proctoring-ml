import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useNavigate, useLocation } from 'react-router-dom';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import StudentResultInspector from '../../components/exam/StudentResultInspector';
import { LogOut, BookOpen, Clock, CalendarClock, RefreshCw, AlertCircle, ArrowRight, Camera } from 'lucide-react';
import { Alert, Badge, Brand, Button, Card, EmptyState, IconButton, PageHeader } from '../../components/ui';
import { EXAM_TYPE_LABELS, formatDateTime, formatDuration, formatRelative, formatWindow } from '../../components/ui/format';

// Where an exam sits for this student, which decides the badge, the copy and the button.
function examState(exam) {
  if (exam.my_status === 'completed') return 'submitted';
  if (exam.my_status === 'active') return 'in_progress';
  return exam.availability || (exam.status === 'active' ? 'open' : 'closed');
}

const STATE_BADGE = {
  submitted: { tone: 'neutral', label: 'Submitted' },
  in_progress: { tone: 'warning', label: 'In progress' },
  open: { tone: 'success', label: 'Open now' },
  upcoming: { tone: 'accent', label: 'Upcoming' },
  closed: { tone: 'neutral', label: 'Closed' },
};

const SECTION_ORDER = ['in_progress', 'open', 'upcoming', 'submitted', 'closed'];

function ExamRow({ exam, onStart, onResults, starting }) {
  const state = examState(exam);
  const badge = STATE_BADGE[state];

  let timing;
  if (state === 'upcoming') timing = `Opens ${formatRelative(exam.start_time)} · ${formatDateTime(exam.start_time)}`;
  else if (state === 'open' || state === 'in_progress') timing = `Closes ${formatRelative(exam.end_time)} · ${formatDateTime(exam.end_time)}`;
  else timing = formatWindow(exam.start_time, exam.end_time);

  return (
    <li className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-[15px] font-semibold text-stone-900">{exam.title}</h3>
          <Badge tone={badge.tone}>{badge.label}</Badge>
        </div>
        {exam.description && <p className="mt-1 line-clamp-2 text-sm text-stone-600">{exam.description}</p>}
        <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-stone-500">
          <span className="inline-flex items-center gap-1.5"><CalendarClock size={14} aria-hidden="true" />{timing}</span>
          <span className="inline-flex items-center gap-1.5"><Clock size={14} aria-hidden="true" />{formatDuration(exam.duration_minutes)}</span>
          <span>{EXAM_TYPE_LABELS[exam.contest_type] || exam.contest_type}</span>
        </p>
      </div>
      <div className="shrink-0">
        {state === 'submitted' && <Button variant="secondary" onClick={() => onResults(exam.id)}>View results</Button>}
        {state === 'in_progress' && (
          <Button iconRight={ArrowRight} loading={starting} onClick={() => onStart(exam.id)}>Resume</Button>
        )}
        {state === 'open' && (
          <Button iconRight={ArrowRight} loading={starting} onClick={() => onStart(exam.id)}>Start exam</Button>
        )}
        {state === 'upcoming' && <Button variant="secondary" disabled>Not open yet</Button>}
        {state === 'closed' && <span className="text-[13px] text-stone-500">No longer available</span>}
      </div>
    </li>
  );
}

export default function Dashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { toast } = useToast();
  const [exams, setExams] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [startingId, setStartingId] = useState(null);
  const [selectedInspectContestId, setSelectedInspectContestId] = useState(null);

  // Show messages passed via navigation state (e.g. "ended by a proctor") once.
  useEffect(() => {
    if (location.state?.error) {
      toast.error(location.state.error, 8000);
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.state, location.pathname, navigate, toast]);

  const fetchExams = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const res = await api.get('/contests/', { params: { student_id: user?.username || user?.email } });
      setExams(res.data);
    } catch {
      setError('Your exams could not be loaded. Check your connection and try again.');
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  useEffect(() => { fetchExams(); }, [fetchExams]);

  const startExam = async (examId) => {
    setStartingId(examId);
    try {
      const res = await api.post(`/contests/${examId}/start_exam/`, { student_id: user?.email || user?.username });
      navigate(`/arena/${res.data.session_id}`);
    } catch (err) {
      toast.error(err.response?.data?.error || 'The exam could not be started.');
      fetchExams();
    } finally {
      setStartingId(null);
    }
  };

  const groups = useMemo(() => {
    const byState = {};
    exams.forEach((e) => { (byState[examState(e)] ||= []).push(e); });
    // Soonest first for things still ahead; most recent first for things done.
    const asc = (a, b) => new Date(a.start_time) - new Date(b.start_time);
    const desc = (a, b) => new Date(b.end_time) - new Date(a.end_time);
    ['in_progress', 'open', 'upcoming'].forEach((k) => byState[k]?.sort(asc));
    ['submitted', 'closed'].forEach((k) => byState[k]?.sort(desc));
    return byState;
  }, [exams]);

  const now = (groups.in_progress?.length || 0) + (groups.open?.length || 0);
  const sections = [
    { key: 'now', title: 'Available now', items: [...(groups.in_progress || []), ...(groups.open || [])] },
    { key: 'upcoming', title: 'Upcoming', items: groups.upcoming || [] },
    { key: 'past', title: 'Past', items: [...(groups.submitted || []), ...(groups.closed || [])] },
  ].filter((s) => s.items.length);

  const name = user?.first_name || user?.username || '';

  return (
    <div className="min-h-screen bg-stone-50">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-6">
          <Brand />
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-stone-600 sm:inline">{user?.username || user?.email}</span>
            <Button variant="ghost" size="sm" icon={LogOut} onClick={logout}>Sign out</Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-10">
        <PageHeader
          title={name ? `Hello, ${name}` : 'Your exams'}
          description={now
            ? `You have ${now} exam${now === 1 ? '' : 's'} you can take now.`
            : 'Exams you are enrolled in appear here with the times they are open.'}
          actions={<IconButton icon={RefreshCw} label="Refresh" onClick={fetchExams} />}
        />

        <Alert tone="info" icon={Camera} className="mb-8">
          Each exam uses your camera and microphone. Use a quiet, well-lit room and keep your face in view.
        </Alert>

        {error && <Alert icon={AlertCircle} className="mb-6">{error}</Alert>}

        {isLoading ? (
          <Card className="divide-y divide-stone-100">
            {[1, 2, 3].map((i) => (
              <div key={i} className="animate-pulse px-5 py-5">
                <div className="h-4 w-1/3 rounded bg-stone-200" />
                <div className="mt-3 h-3 w-2/3 rounded bg-stone-100" />
              </div>
            ))}
          </Card>
        ) : sections.length === 0 ? (
          <Card>
            <EmptyState icon={BookOpen} title="No exams yet"
              description="When your instructor adds you to an exam, it will appear here with the time it opens." />
          </Card>
        ) : (
          <div className="space-y-8">
            {sections.map((s) => (
              <section key={s.key} aria-labelledby={`sec-${s.key}`}>
                <h2 id={`sec-${s.key}`} className="mb-2 text-[13px] font-medium text-stone-500">
                  {s.title} <span className="tabular">({s.items.length})</span>
                </h2>
                <Card as="ul" className="divide-y divide-stone-100">
                  {s.items.map((exam) => (
                    <ExamRow key={exam.id} exam={exam} starting={startingId === exam.id}
                      onStart={startExam} onResults={setSelectedInspectContestId} />
                  ))}
                </Card>
              </section>
            ))}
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
