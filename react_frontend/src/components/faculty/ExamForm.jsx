import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Search } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { Alert, Button, Checkbox, Field, Input, Modal, Segmented, Spinner, Textarea } from '../ui';
import { formatDuration, toLocalInput } from '../ui/format';

const TYPE_OPTIONS = [
  { value: 'mcq', label: 'Multiple choice' },
  { value: 'coding', label: 'Coding' },
  { value: 'descriptive', label: 'Written answer' },
  { value: 'hybrid', label: 'Mixed' },
];

// Next round hour, so a new exam doesn't open "right now" by accident.
function defaultWindow() {
  const start = new Date();
  start.setMinutes(0, 0, 0);
  start.setHours(start.getHours() + 1);
  const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
  return { start: toLocalInput(start), end: toLocalInput(end) };
}

function errorText(err, fallback) {
  const data = err.response?.data;
  if (!data) return fallback;
  if (typeof data === 'string') return fallback;
  if (data.error || data.detail) return data.error || data.detail;
  // DRF field errors: {"end_time": ["..."]}
  const first = Object.values(data).flat()[0];
  return typeof first === 'string' ? first : fallback;
}

function StudentPicker({ students, selected, onChange }) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const visible = students.filter((s) => !q
    || s.username.toLowerCase().includes(q)
    || (s.email || '').toLowerCase().includes(q)
    || `${s.first_name || ''} ${s.last_name || ''}`.toLowerCase().includes(q));
  const allVisibleSelected = visible.length > 0 && visible.every((s) => selected.has(s.username));

  const toggle = (username) => {
    const next = new Set(selected);
    if (next.has(username)) next.delete(username); else next.add(username);
    onChange(next);
  };
  const toggleVisible = () => {
    const next = new Set(selected);
    visible.forEach((s) => (allVisibleSelected ? next.delete(s.username) : next.add(s.username)));
    onChange(next);
  };

  return (
    <div className="rounded-md border border-stone-300">
      <div className="flex items-center gap-2 border-b border-stone-200 px-3 py-2">
        <Search size={15} className="shrink-0 text-stone-400" aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name, username or email"
          aria-label="Search students"
          className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-stone-400"
        />
        <button type="button" onClick={toggleVisible} disabled={!visible.length}
          className="shrink-0 text-[13px] font-medium text-accent-700 hover:underline disabled:opacity-40">
          {allVisibleSelected ? 'Clear these' : q ? 'Select matches' : 'Select all'}
        </button>
      </div>
      <ul className="max-h-56 divide-y divide-stone-100 overflow-y-auto">
        {visible.length === 0 ? (
          <li className="px-3 py-6 text-center text-[13px] text-stone-500">
            {students.length ? 'No students match.' : 'No student accounts exist yet.'}
          </li>
        ) : visible.map((s) => {
          const name = `${s.first_name || ''} ${s.last_name || ''}`.trim();
          return (
            <li key={s.id}>
              <Checkbox
                className="px-3 py-2 hover:bg-stone-50"
                checked={selected.has(s.username)}
                onChange={() => toggle(s.username)}
                label={name || s.username}
                description={name ? `${s.username} · ${s.email}` : s.email}
              />
            </li>
          );
        })}
      </ul>
      <p className="border-t border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-600 rounded-b-md">
        {selected.size} of {students.length} students selected
      </p>
    </div>
  );
}

// Create a new exam (exam = null) or edit an existing one's settings, schedule and access.
export default function ExamForm({ exam = null, onClose, onSaved }) {
  const isEdit = Boolean(exam);
  const { toast } = useToast();
  const initial = useMemo(() => (exam
    ? { start: toLocalInput(exam.start_time), end: toLocalInput(exam.end_time) }
    : defaultWindow()), [exam]);

  const [title, setTitle] = useState(exam?.title || '');
  const [description, setDescription] = useState(exam?.description || '');
  const [contestType, setContestType] = useState(exam?.contest_type || 'mcq');
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [duration, setDuration] = useState(exam?.duration_minutes ?? 60);
  const [access, setAccess] = useState(exam && exam.visibility !== 'public' ? 'selected' : 'everyone');
  const [students, setStudents] = useState([]);
  const [selected, setSelected] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const errorRef = useRef(null);

  // The form is long; bring a new error into view instead of leaving it above the fold.
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [error]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [users, enrolled] = await Promise.all([
          api.get('/users/'),
          exam ? api.get(`/contests/${exam.id}/participants/`) : Promise.resolve({ data: { usernames: [] } }),
        ]);
        if (cancelled) return;
        setStudents(users.data.filter((u) => !u.is_staff));
        setSelected(new Set(enrolled.data.usernames));
      } catch {
        if (!cancelled) setError('The student list could not be loaded.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [exam]);

  const startDate = start ? new Date(start) : null;
  const endDate = end ? new Date(end) : null;
  const windowMinutes = startDate && endDate ? Math.round((endDate - startDate) / 60000) : 0;
  const windowInvalid = startDate && endDate && endDate <= startDate;
  const durationLong = !windowInvalid && windowMinutes > 0 && Number(duration) > windowMinutes;

  const handleSave = async (e) => {
    e.preventDefault();
    setError(null);
    if (!title.trim()) return setError('Give the exam a title.');
    if (!startDate || !endDate) return setError('Set when the exam opens and closes.');
    if (windowInvalid) return setError('The exam must close after it opens.');
    const minutes = parseInt(duration, 10);
    if (!(minutes >= 1 && minutes <= 1440)) return setError('Duration must be between 1 and 1440 minutes.');
    if (access === 'selected' && selected.size === 0) {
      return setError('Choose at least one student, or make the exam available to everyone.');
    }

    setSaving(true);
    const payload = {
      title: title.trim(),
      description,
      contest_type: contestType,
      start_time: startDate.toISOString(),
      end_time: endDate.toISOString(),
      duration_minutes: minutes,
      visibility: access === 'selected' ? 'private' : 'public',
    };
    try {
      const res = isEdit
        ? await api.patch(`/contests/${exam.id}/`, payload)
        : await api.post('/contests/', { ...payload, status: 'active' });
      if (access === 'selected') {
        await api.put(`/contests/${res.data.id}/participants/`, { usernames: [...selected] });
      }
      toast.success(isEdit ? 'Exam updated.' : 'Exam created. Now add its questions.');
      onSaved?.(res.data, { created: !isEdit });
      onClose();
    } catch (err) {
      setError(errorText(err, 'The exam could not be saved.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={isEdit ? 'Exam settings' : 'New exam'}
      description={isEdit ? exam.title : 'Set the schedule and who can take it. You add questions next.'}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="exam-form" loading={saving}>{isEdit ? 'Save changes' : 'Create exam'}</Button>
        </>
      )}
    >
      <form id="exam-form" onSubmit={handleSave} className="space-y-7">
        {error && <div ref={errorRef}><Alert icon={AlertCircle}>{error}</Alert></div>}

        <section className="space-y-4">
          <Field label="Title" htmlFor="exam-title" required>
            <Input id="exam-title" value={title} onChange={(e) => setTitle(e.target.value)}
              placeholder="Data structures, midterm 1" autoFocus={!isEdit} />
          </Field>
          <Field label="Instructions for students" htmlFor="exam-desc" hint="Shown on the student's exam list and before they start.">
            <Textarea id="exam-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)}
              placeholder="Calculators are not allowed. Answer every question." />
          </Field>
          <Field label="Question format">
            <Segmented ariaLabel="Question format" options={TYPE_OPTIONS} value={contestType} onChange={setContestType} />
          </Field>
        </section>

        <section className="space-y-4 border-t border-stone-200 pt-6">
          <div>
            <h3 className="text-sm font-semibold text-stone-900">Schedule</h3>
            <p className="mt-0.5 text-[13px] text-stone-500">
              Students can start any time while the exam is open. Each attempt lasts the set duration, but never runs past the closing time.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Opens" htmlFor="exam-start">
              <Input id="exam-start" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
            </Field>
            <Field label="Closes" htmlFor="exam-end" error={windowInvalid ? 'Must be after the opening time.' : null}>
              <Input id="exam-end" type="datetime-local" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
            </Field>
            <Field label="Duration (minutes)" htmlFor="exam-duration"
              hint={durationLong ? null : (Number(duration) > 0 ? formatDuration(Number(duration)) : null)}
              error={durationLong ? `Longer than the ${formatDuration(windowMinutes)} window.` : null}>
              <Input id="exam-duration" type="number" min="1" max="1440" value={duration}
                onChange={(e) => setDuration(e.target.value)} />
            </Field>
          </div>
        </section>

        <section className="space-y-4 border-t border-stone-200 pt-6">
          <div>
            <h3 className="text-sm font-semibold text-stone-900">Who can take it</h3>
            <p className="mt-0.5 text-[13px] text-stone-500">Selected students see the exam; nobody else does.</p>
          </div>
          <Segmented ariaLabel="Access" value={access} onChange={setAccess}
            options={[{ value: 'everyone', label: 'All students' }, { value: 'selected', label: 'Selected students' }]} />
          {access === 'selected' && (
            loading ? <div className="py-6"><Spinner className="mx-auto" /></div>
              : <StudentPicker students={students} selected={selected} onChange={setSelected} />
          )}
        </section>

      </form>
    </Modal>
  );
}
