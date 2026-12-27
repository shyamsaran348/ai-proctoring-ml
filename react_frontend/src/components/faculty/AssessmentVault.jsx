import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Search, Users, Clock, CalendarClock, MoreHorizontal, BookOpen, Globe, Lock } from 'lucide-react';
import api from '../../services/api';
import ExamForm from './ExamForm';
import { useToast } from '../../context/ToastContext';
import { useConfirm } from '../../context/ConfirmContext';
import { Badge, Button, Card, EmptyState, Input, PageHeader, Segmented, Spinner } from '../ui';
import { EXAM_TYPE_LABELS, formatDuration, formatRelative, formatWindow } from '../ui/format';

const AVAILABILITY = {
  open: { tone: 'success', label: 'Open' },
  upcoming: { tone: 'accent', label: 'Scheduled' },
  closed: { tone: 'neutral', label: 'Closed' },
};

function questionSummary(counts = {}) {
  const parts = [];
  if (counts.mcq) parts.push(`${counts.mcq} multiple choice`);
  if (counts.coding) parts.push(`${counts.coding} coding`);
  if (counts.descriptive) parts.push(`${counts.descriptive} written`);
  return parts.length ? parts.join(', ') : 'No questions yet';
}

function RowMenu({ exam, onSettings, onToggle }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    const close = () => setOpen(false);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [open]);
  return (
    <div className="relative">
      <button type="button" aria-label="More actions" aria-haspopup="menu" aria-expanded={open}
        onClick={(e) => { e.stopPropagation(); setOpen((v) => !v); }}
        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-stone-500 hover:bg-stone-100 hover:text-stone-800">
        <MoreHorizontal size={16} aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-9 z-20 w-44 rounded-md border border-stone-200 bg-white py-1 shadow-lg">
          <button role="menuitem" type="button" onClick={onSettings} className="block w-full px-3 py-1.5 text-left text-sm text-stone-700 hover:bg-stone-50">
            Settings and access
          </button>
          <button role="menuitem" type="button" onClick={onToggle}
            className={`block w-full px-3 py-1.5 text-left text-sm hover:bg-stone-50 ${exam.status === 'active' ? 'text-red-700' : 'text-stone-700'}`}>
            {exam.status === 'active' ? 'Close exam now' : 'Reopen exam'}
          </button>
        </div>
      )}
    </div>
  );
}

export default function AssessmentVault({ onOpenDesigner, refreshKey = 0 }) {
  const [exams, setExams] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [form, setForm] = useState(null); // { exam } when open; exam null = create
  const { toast } = useToast();
  const confirm = useConfirm();

  const fetchExams = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await api.get('/contests/');
      setExams(res.data);
    } catch {
      setExams([]);
      toast.error('Exams could not be loaded.');
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  useEffect(() => { fetchExams(); }, [fetchExams, refreshKey]);

  // Exams are closed rather than deleted: deletion would cascade to student sessions and grades.
  const toggleExamStatus = async (exam) => {
    const closing = exam.status === 'active';
    const ok = await confirm({
      title: closing ? `Close “${exam.title}”?` : `Reopen “${exam.title}”?`,
      message: closing
        ? 'Students will no longer be able to start it, even inside its time window. Attempts in progress can still be submitted.'
        : 'Students can start it again during its time window.',
      confirmLabel: closing ? 'Close exam' : 'Reopen exam',
      danger: closing,
    });
    if (!ok) return;
    try {
      await api.patch(`/contests/${exam.id}/`, { status: closing ? 'completed' : 'active' });
      toast.success(closing ? 'Exam closed.' : 'Exam reopened.');
      fetchExams();
    } catch (err) {
      toast.error(err.response?.data?.error || err.response?.data?.detail || 'The exam could not be updated.');
    }
  };

  const counts = exams.reduce((acc, e) => ({ ...acc, [e.availability]: (acc[e.availability] || 0) + 1 }), {});
  const term = search.trim().toLowerCase();
  const visible = exams
    .filter((e) => filter === 'all' || e.availability === filter)
    .filter((e) => (e.title || '').toLowerCase().includes(term));

  return (
    <div>
      <PageHeader
        title="Exams"
        description="Schedule exams, choose who can take them and add questions."
        actions={<Button icon={Plus} onClick={() => setForm({ exam: null })}>New exam</Button>}
      />

      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-stone-200 px-4 py-3">
          <Segmented ariaLabel="Filter exams" value={filter} onChange={setFilter}
            options={[
              { value: 'all', label: `All (${exams.length})` },
              { value: 'open', label: `Open (${counts.open || 0})` },
              { value: 'upcoming', label: `Scheduled (${counts.upcoming || 0})` },
              { value: 'closed', label: `Closed (${counts.closed || 0})` },
            ]} />
          <div className="relative ml-auto w-full max-w-xs">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" aria-hidden="true" />
            <Input type="search" placeholder="Search exams" aria-label="Search exams" className="pl-9"
              value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>

        {isLoading ? (
          <div className="py-16"><Spinner className="mx-auto" /></div>
        ) : visible.length === 0 ? (
          <EmptyState icon={BookOpen}
            title={exams.length ? 'No exams match' : 'No exams yet'}
            description={exams.length ? 'Try another filter or search.' : 'Create an exam, set when it is open and choose who can take it.'}
            action={!exams.length && <Button icon={Plus} onClick={() => setForm({ exam: null })}>New exam</Button>} />
        ) : (
          <ul className="divide-y divide-stone-100">
            {visible.map((exam) => {
              const av = AVAILABILITY[exam.availability] || AVAILABILITY.closed;
              const isPrivate = exam.visibility !== 'public';
              const when = exam.availability === 'upcoming' ? `opens ${formatRelative(exam.start_time)}`
                : exam.availability === 'open' ? `closes ${formatRelative(exam.end_time)}` : null;
              return (
                <li key={exam.id} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" onClick={() => onOpenDesigner(exam.id)}
                        className="text-left text-[15px] font-semibold text-stone-900 hover:text-accent-700 hover:underline">
                        {exam.title}
                      </button>
                      <Badge tone={av.tone}>{av.label}</Badge>
                      {exam.status !== 'active' && exam.availability === 'closed' && <span className="text-xs text-stone-500">closed manually</span>}
                    </div>
                    <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-stone-500">
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarClock size={14} aria-hidden="true" />{formatWindow(exam.start_time, exam.end_time)}
                        {when && <span className="text-stone-400">· {when}</span>}
                      </span>
                      <span className="inline-flex items-center gap-1.5"><Clock size={14} aria-hidden="true" />{formatDuration(exam.duration_minutes)}</span>
                      <span className="inline-flex items-center gap-1.5">
                        {isPrivate ? <Lock size={14} aria-hidden="true" /> : <Globe size={14} aria-hidden="true" />}
                        {isPrivate ? `${exam.participants_count} selected student${exam.participants_count === 1 ? '' : 's'}` : 'All students'}
                      </span>
                    </p>
                    <p className="mt-1 text-[13px] text-stone-500">
                      {EXAM_TYPE_LABELS[exam.contest_type]} · {questionSummary(exam.question_counts)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button variant="secondary" size="sm" onClick={() => onOpenDesigner(exam.id)}>Questions</Button>
                    <Button variant="ghost" size="sm" icon={Users} onClick={() => setForm({ exam })}>Access</Button>
                    <RowMenu exam={exam} onSettings={() => setForm({ exam })} onToggle={() => toggleExamStatus(exam)} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {form && (
        <ExamForm
          exam={form.exam}
          onClose={() => setForm(null)}
          onSaved={(saved, { created }) => {
            fetchExams();
            if (created) onOpenDesigner(saved.id);
          }}
        />
      )}
    </div>
  );
}
