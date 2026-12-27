import React, { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Code, ListChecks, Plus, Search, Sparkles, X } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { Badge, Button, Card, EmptyState, IconButton, Input, Modal, Segmented, Spinner } from '../ui';
import { cx } from '../ui/format';
import McqGenerator from './McqGenerator';

const move = (list, index, delta) => {
  const next = [...list];
  const target = index + delta;
  if (target < 0 || target >= next.length) return list;
  [next[index], next[target]] = [next[target], next[index]];
  return next;
};

function SelectedRow({ index, kind, title, meta, onUp, onDown, onRemove, first, last }) {
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <span className="w-6 shrink-0 text-sm text-stone-500 tabular">{index}.</span>
      {kind === 'code'
        ? <Code size={16} className="shrink-0 text-stone-400" aria-label="Coding problem" />
        : <ListChecks size={16} className="shrink-0 text-stone-400" aria-label="Multiple choice" />}
      <div className="min-w-0 flex-1">
        <p className="line-clamp-1 text-sm text-stone-900">{title}</p>
        <p className="text-xs text-stone-500">{meta}</p>
      </div>
      <div className="flex shrink-0">
        <IconButton icon={ArrowUp} size={14} label="Move up" onClick={onUp} disabled={first} />
        <IconButton icon={ArrowDown} size={14} label="Move down" onClick={onDown} disabled={last} />
        <IconButton icon={X} size={14} label="Remove from exam" onClick={onRemove} className="hover:bg-red-50 hover:text-red-700" />
      </div>
    </li>
  );
}

export default function ExamDesigner({ contestId, onClose }) {
  const { toast } = useToast();
  const [contest, setContest] = useState(null);
  const [available, setAvailable] = useState({ problems: [], mcqs: [] });
  const [selected, setSelected] = useState({ problems: [], mcqs: [] });
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [view, setView] = useState('structure'); // structure | generate
  const [bankTab, setBankTab] = useState('mcq');
  const [bankSearch, setBankSearch] = useState('');

  const fetchStructure = useCallback(async () => {
    try {
      setIsLoading(true);
      const [{ data }, contestRes] = await Promise.all([
        api.get(`/contests/${contestId}/exam_designer/`),
        api.get(`/contests/${contestId}/`),
      ]);
      setContest(contestRes.data);
      const inProblems = new Set(data.current_problems.map((cp) => cp.problem_id));
      const inMcqs = new Set(data.current_mcqs.map((cm) => cm.id));
      setAvailable({
        problems: data.all_problems.filter((p) => !inProblems.has(p.id)),
        mcqs: data.all_mcqs.filter((m) => !inMcqs.has(m.id)),
      });
      setSelected({
        problems: data.current_problems.map((cp) => ({
          ...data.all_problems.find((p) => p.id === cp.problem_id), limit: cp.time_limit_override || 60,
        })),
        mcqs: data.current_mcqs.map((cm) => data.all_mcqs.find((m) => m.id === cm.id)).filter(Boolean),
      });
    } catch {
      toast.error('The exam could not be loaded.');
    } finally {
      setIsLoading(false);
    }
  }, [contestId, toast]);

  useEffect(() => { fetchStructure(); }, [fetchStructure]);

  const change = (fn) => { fn(); setDirty(true); };
  const addProblem = (p) => change(() => {
    setAvailable((prev) => ({ ...prev, problems: prev.problems.filter((x) => x.id !== p.id) }));
    setSelected((prev) => ({ ...prev, problems: [...prev.problems, { ...p, limit: 60 }] }));
  });
  const removeProblem = (p) => change(() => {
    setSelected((prev) => ({ ...prev, problems: prev.problems.filter((x) => x.id !== p.id) }));
    setAvailable((prev) => ({ ...prev, problems: [...prev.problems, p] }));
  });
  const addMcq = (m) => change(() => {
    setAvailable((prev) => ({ ...prev, mcqs: prev.mcqs.filter((x) => x.id !== m.id) }));
    setSelected((prev) => ({ ...prev, mcqs: [...prev.mcqs, m] }));
  });
  const removeMcq = (m) => change(() => {
    setSelected((prev) => ({ ...prev, mcqs: prev.mcqs.filter((x) => x.id !== m.id) }));
    setAvailable((prev) => ({ ...prev, mcqs: [...prev.mcqs, m] }));
  });

  // Generated questions are already saved to this exam by add_mcqs; mirror them locally so
  // a later Save keeps them (update_structure detaches anything not in the list it is sent).
  const handleGenerated = (questions) => {
    setSelected((prev) => ({ ...prev, mcqs: [...prev.mcqs, ...questions] }));
    setView('structure');
  };

  const handleSave = async () => {
    try {
      setIsSaving(true);
      await api.post(`/contests/${contestId}/update_structure/`, {
        problems: selected.problems.map((p, i) => ({ id: p.id, order: i, limit: p.limit })),
        mcqs: selected.mcqs.map((m, i) => ({ id: m.id, order: i })),
      });
      toast.success('Exam questions saved.');
      setDirty(false);
      onClose();
    } catch {
      toast.error('The exam could not be saved.');
    } finally {
      setIsSaving(false);
    }
  };

  const totalMarks = selected.mcqs.reduce((sum, m) => sum + (m.marks || 0), 0);
  const total = selected.problems.length + selected.mcqs.length;
  const allowsMcq = !contest || contest.contest_type !== 'coding';
  const allowsCode = !contest || contest.contest_type !== 'mcq';
  const tab = !allowsCode ? 'mcq' : !allowsMcq ? 'coding' : bankTab;
  const term = bankSearch.trim().toLowerCase();
  const bankItems = tab === 'mcq'
    ? available.mcqs.filter((m) => (m.question_text || '').toLowerCase().includes(term))
    : available.problems.filter((p) => (p.title || '').toLowerCase().includes(term));

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={contest ? `Questions · ${contest.title}` : 'Questions'}
      description={view === 'generate' ? null : 'Pick questions from the bank or draft new ones from your notes, then save.'}
      footer={view === 'structure' && (
        <>
          {dirty && <span className="mr-auto self-center text-[13px] text-stone-500">Unsaved changes</span>}
          <Button variant="secondary" onClick={onClose}>Close</Button>
          <Button onClick={handleSave} loading={isSaving}>Save questions</Button>
        </>
      )}
    >
      {isLoading ? (
        <div className="py-20"><Spinner className="mx-auto" /></div>
      ) : view === 'generate' ? (
        <McqGenerator contestId={contestId} onBack={() => setView('structure')} onAdded={handleGenerated} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_minmax(0,360px)]">
          {/* In this exam */}
          <div className="min-w-0">
            <div className="mb-3 flex items-end justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-stone-900">In this exam</h3>
                <p className="text-[13px] text-stone-500 tabular">
                  {total} question{total === 1 ? '' : 's'}{selected.mcqs.length ? ` · ${totalMarks} multiple-choice marks` : ''}
                </p>
              </div>
              {allowsMcq && (
                <Button variant="secondary" size="sm" icon={Sparkles} onClick={() => setView('generate')}>Generate from notes</Button>
              )}
            </div>
            {total === 0 ? (
              <Card>
                <EmptyState icon={ListChecks} title="No questions yet"
                  description={allowsMcq ? 'Add questions from the bank, or generate a set from your lecture notes.' : 'Add coding problems from the bank.'}
                  action={allowsMcq && <Button icon={Sparkles} onClick={() => setView('generate')}>Generate from notes</Button>} />
              </Card>
            ) : (
              <Card as="ol" className="divide-y divide-stone-100">
                {selected.problems.map((p, i) => (
                  <SelectedRow key={`p${p.id}`} index={i + 1} kind="code" title={p.title}
                    meta={`Coding · ${p.difficulty}`} first={i === 0} last={i === selected.problems.length - 1}
                    onUp={() => change(() => setSelected((s) => ({ ...s, problems: move(s.problems, i, -1) })))}
                    onDown={() => change(() => setSelected((s) => ({ ...s, problems: move(s.problems, i, 1) })))}
                    onRemove={() => removeProblem(p)} />
                ))}
                {selected.mcqs.map((m, i) => (
                  <SelectedRow key={`m${m.id}`} index={selected.problems.length + i + 1} kind="mcq" title={m.question_text}
                    meta={`Multiple choice · ${m.marks} mark${m.marks === 1 ? '' : 's'}`}
                    first={i === 0} last={i === selected.mcqs.length - 1}
                    onUp={() => change(() => setSelected((s) => ({ ...s, mcqs: move(s.mcqs, i, -1) })))}
                    onDown={() => change(() => setSelected((s) => ({ ...s, mcqs: move(s.mcqs, i, 1) })))}
                    onRemove={() => removeMcq(m)} />
                ))}
              </Card>
            )}
          </div>

          {/* Bank */}
          <div className="min-w-0">
            <h3 className="mb-3 text-sm font-semibold text-stone-900">Question bank</h3>
            <Card>
              <div className="space-y-2 border-b border-stone-200 p-3">
                {allowsMcq && allowsCode && (
                  <Segmented ariaLabel="Bank section" value={bankTab} onChange={setBankTab} className="flex w-full [&>button]:flex-1"
                    options={[{ value: 'mcq', label: `Multiple choice (${available.mcqs.length})` }, { value: 'coding', label: `Coding (${available.problems.length})` }]} />
                )}
                <div className="relative">
                  <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" aria-hidden="true" />
                  <Input type="search" placeholder="Search the bank" aria-label="Search the bank" className="pl-9"
                    value={bankSearch} onChange={(e) => setBankSearch(e.target.value)} />
                </div>
              </div>
              {bankItems.length === 0 ? (
                <p className="px-4 py-8 text-center text-[13px] text-stone-500">
                  {term ? 'Nothing matches.' : 'Every question in the bank is already in this exam.'}
                </p>
              ) : (
                <ul className="max-h-[420px] divide-y divide-stone-100 overflow-y-auto">
                  {bankItems.map((q) => (
                    <li key={q.id} className="flex items-start gap-3 px-3 py-2.5">
                      <p className={cx('min-w-0 flex-1 text-[13px] text-stone-800', tab === 'mcq' && 'line-clamp-2')}>
                        {q.title || q.question_text}
                        {tab === 'coding' && <Badge className="ml-2">{q.difficulty}</Badge>}
                      </p>
                      <IconButton icon={Plus} label="Add to exam" onClick={() => (tab === 'mcq' ? addMcq(q) : addProblem(q))}
                        className="text-accent-700 hover:bg-accent-50 hover:text-accent-800" />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}
    </Modal>
  );
}
