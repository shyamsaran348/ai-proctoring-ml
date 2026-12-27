import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Trash2, Pencil, Search, Database, Sparkles } from 'lucide-react';
import api from '../../services/api';
import QuestionEditor from './QuestionEditor';
import { useToast } from '../../context/ToastContext';
import { useConfirm } from '../../context/ConfirmContext';
import { Badge, Button, Card, EmptyState, IconButton, Input, PageHeader, Segmented, Spinner } from '../ui';
import { DIFFICULTY_LABELS, DIFFICULTY_TONE, TYPE_LABELS } from './mcqMeta';

export default function QuestionBank() {
  const [questions, setQuestions] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [tab, setTab] = useState('mcq');
  const [search, setSearch] = useState('');
  const [editor, setEditor] = useState(null); // { question } when open
  const { toast } = useToast();
  const confirm = useConfirm();

  const fetchResources = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await api.get(tab === 'coding' ? '/problems/' : '/mcqs/');
      setQuestions(res.data);
    } catch {
      setQuestions([]);
      toast.error('Questions could not be loaded.');
    } finally {
      setIsLoading(false);
    }
  }, [tab, toast]);

  useEffect(() => { fetchResources(); }, [fetchResources]);

  const handleDelete = async (q) => {
    const label = q.title || q.question_text || `#${q.id}`;
    const ok = await confirm({
      title: 'Delete this question?',
      message: `“${String(label).slice(0, 120)}” will be removed from the bank. This cannot be undone.`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.delete(`${tab === 'coding' ? '/problems/' : '/mcqs/'}${q.id}/`);
      toast.success('Question deleted.');
      fetchResources();
    } catch (err) {
      // 409 = students have already answered it (deleting would erase their grades)
      toast.error(err.response?.data?.error || err.response?.data?.detail || 'The question could not be deleted.');
    }
  };

  const term = search.trim().toLowerCase();
  const filtered = questions.filter((q) => (q.title || q.question_text || '').toLowerCase().includes(term));

  return (
    <div>
      <PageHeader
        title="Question bank"
        description="Questions you can reuse across exams. To draft questions from your notes, open an exam and choose Generate from notes."
        actions={<Button icon={Plus} onClick={() => setEditor({ question: null })}>New question</Button>}
      />

      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-stone-200 px-4 py-3">
          <Segmented ariaLabel="Question kind" value={tab} onChange={setTab}
            options={[{ value: 'mcq', label: 'Multiple choice' }, { value: 'coding', label: 'Coding' }]} />
          <div className="relative ml-auto w-full max-w-xs">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" aria-hidden="true" />
            <Input type="search" placeholder="Search questions" aria-label="Search questions" className="pl-9"
              value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>

        {isLoading ? (
          <div className="py-16"><Spinner className="mx-auto" /></div>
        ) : filtered.length === 0 ? (
          <EmptyState icon={Database}
            title={questions.length ? 'No questions match your search' : 'No questions yet'}
            description={questions.length ? 'Try a different word.' : 'Add a question, or generate some from your notes inside an exam.'} />
        ) : (
          <ul className="divide-y divide-stone-100">
            {filtered.map((q) => (
              <li key={q.id} className="group flex items-start gap-4 px-4 py-3.5 hover:bg-stone-50/60">
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-sm text-stone-900">{q.title || q.question_text}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-stone-500">
                    {q.difficulty && <Badge tone={DIFFICULTY_TONE[q.difficulty]}>{DIFFICULTY_LABELS[q.difficulty] || q.difficulty}</Badge>}
                    {q.question_type && <Badge>{TYPE_LABELS[q.question_type]}</Badge>}
                    {q.source === 'ai' && <Badge tone="accent" icon={Sparkles}>AI draft</Badge>}
                    <span>{tab === 'coding' ? `${q.points ?? 0} points` : `${q.marks} mark${q.marks === 1 ? '' : 's'}`}</span>
                    {tab === 'mcq' && <span>· {q.contest ? 'In an exam' : 'Not in an exam'}</span>}
                  </div>
                </div>
                <div className="flex shrink-0 gap-1">
                  <IconButton icon={Pencil} label="Edit" onClick={() => setEditor({ question: q })} />
                  <IconButton icon={Trash2} label="Delete" onClick={() => handleDelete(q)} className="hover:bg-red-50 hover:text-red-700" />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {editor && (
        <QuestionEditor type={tab} question={editor.question} onClose={() => setEditor(null)} onSave={fetchResources} />
      )}
    </div>
  );
}
