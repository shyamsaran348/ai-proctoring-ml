import React, { useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, FileText, KeyRound, RotateCcw, Sparkles, Trash2, Upload, X } from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { Alert, Badge, Button, Card, Checkbox, Field, IconButton, Input, Segmented, Textarea } from '../ui';
import McqFields from './McqFields';
import { DIFFICULTY_LABELS, DIFFICULTY_TONE, QUESTION_TYPES, TYPE_LABELS } from './mcqMeta';

const MIN_NOTES = 80;
const MAX_COUNT = 30;

function DraftCard({ draft, index, onChange, onRemove }) {
  const [editing, setEditing] = useState(false);
  return (
    <Card className="px-4 py-4">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 w-6 shrink-0 text-sm text-stone-500 tabular">{index + 1}.</span>
        <div className="min-w-0 flex-1">
          {editing ? (
            <McqFields value={draft} onChange={onChange} idPrefix={`draft-${draft.key}`} compact />
          ) : (
            <>
              <p className="text-sm font-medium text-stone-900">{draft.question_text}</p>
              <ol className="mt-2.5 space-y-1">
                {draft.options.map((opt, i) => (
                  <li key={i} className={i === draft.correct_option
                    ? 'flex gap-2 text-sm font-medium text-green-800' : 'flex gap-2 text-sm text-stone-600'}>
                    <span className="w-4 shrink-0">{'ABCDEF'[i]}</span>
                    <span>{opt}{i === draft.correct_option && <span className="sr-only"> (correct)</span>}</span>
                  </li>
                ))}
              </ol>
              {draft.explanation && (
                <p className="mt-2.5 border-l-2 border-stone-200 pl-3 text-[13px] leading-relaxed text-stone-600">{draft.explanation}</p>
              )}
            </>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {draft.difficulty && <Badge tone={DIFFICULTY_TONE[draft.difficulty]}>{DIFFICULTY_LABELS[draft.difficulty]}</Badge>}
            {draft.question_type && <Badge>{TYPE_LABELS[draft.question_type]}</Badge>}
            <span className="ml-auto" />
            <Button variant="ghost" size="sm" onClick={() => setEditing((v) => !v)}>{editing ? 'Done' : 'Edit'}</Button>
          </div>
        </div>
        <IconButton icon={Trash2} label="Discard this question" onClick={onRemove} className="hover:bg-red-50 hover:text-red-700" />
      </div>
    </Card>
  );
}

// Faculty: paste notes (and/or upload a document), choose how many questions, the difficulty
// and the kinds of question, review the AI drafts, then add the ones you keep to the exam.
export default function McqGenerator({ contestId, onBack, onAdded }) {
  const { toast } = useToast();
  const fileRef = useRef(null);
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState(null);
  const [count, setCount] = useState(10);
  const [difficulty, setDifficulty] = useState('mixed');
  const [types, setTypes] = useState(['conceptual', 'application']);
  const [focus, setFocus] = useState('');
  const [marks, setMarks] = useState(1);
  const [drafts, setDrafts] = useState([]);
  const [generating, setGenerating] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState(null);
  const [notConfigured, setNotConfigured] = useState(false);

  const notesOk = notes.trim().length >= MIN_NOTES || file;
  const countNum = parseInt(count, 10);
  const countOk = countNum >= 1 && countNum <= MAX_COUNT;
  const canGenerate = notesOk && countOk && types.length > 0 && !generating;

  const toggleType = (t) => setTypes((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));

  const generate = async ({ more = false } = {}) => {
    setGenerating(true);
    setError(null);
    const form = new FormData();
    form.append('notes', notes);
    if (file) form.append('file', file);
    form.append('count', String(countNum));
    form.append('difficulty', difficulty);
    types.forEach((t) => form.append('question_types', t));
    form.append('focus', focus);
    // Questions already on screen should not come back again.
    if (more) drafts.forEach((d) => form.append('avoid', d.question_text));
    try {
      const res = await api.post(`/contests/${contestId}/generate_mcqs/`, form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 120000,
      });
      const stamp = Date.now();
      const fresh = res.data.drafts.map((d, i) => ({ ...d, marks: Number(marks) || 1, key: `${stamp}-${i}` }));
      setDrafts((prev) => (more ? [...prev, ...fresh] : fresh));
      if (res.data.returned < res.data.requested) {
        toast.info(`${res.data.returned} of ${res.data.requested} questions passed the quality checks.`);
      }
    } catch (err) {
      const data = err.response?.data;
      if (data?.code === 'ai_not_configured') setNotConfigured(true);
      else setError(data?.error || 'The questions could not be generated. Try again.');
    } finally {
      setGenerating(false);
    }
  };

  const addToExam = async () => {
    setAdding(true);
    setError(null);
    try {
      const questions = drafts.map((d) => {
        const q = { ...d, source: 'ai' };
        delete q.key;
        return q;
      });
      const res = await api.post(`/contests/${contestId}/add_mcqs/`, { questions });
      toast.success(`${res.data.questions.length} question${res.data.questions.length === 1 ? '' : 's'} added to the exam.`);
      onAdded(res.data.questions);
    } catch (err) {
      setError(err.response?.data?.error || 'The questions could not be added.');
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,380px)_1fr]">
      {/* Settings */}
      <div className="space-y-5">
        <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={onBack} className="-ml-2">Back to exam</Button>
        <div>
          <h3 className="font-serif text-xl font-semibold text-stone-900">Generate from notes</h3>
          <p className="mt-1 text-[13px] text-stone-600">
            Questions are drafted only from what you provide. Nothing is added until you review it.
          </p>
        </div>

        {notConfigured && (
          <Alert tone="warning" icon={KeyRound} title="AI is not set up on this server">
            Add <code className="font-mono">GEMINI_API_KEY</code> to <code className="font-mono">django_backend/.env</code> and
            restart the backend. You can still write questions by hand in the question bank.
          </Alert>
        )}

        <Field label="Notes" htmlFor="gen-notes"
          hint={file ? 'Optional when a document is attached.' : `Paste lecture notes, a chapter summary or key points. At least ${MIN_NOTES} characters.`}>
          <Textarea id="gen-notes" rows={9} value={notes} onChange={(e) => setNotes(e.target.value)}
            placeholder="A binary search tree keeps keys in sorted order: every key in a node's left subtree is smaller…" />
          <p className="mt-1 text-right text-xs text-stone-400 tabular">{notes.trim().length.toLocaleString()} characters</p>
        </Field>

        <div>
          <p className="mb-1.5 text-[13px] font-medium text-stone-800">Document <span className="font-normal text-stone-500">· optional</span></p>
          {file ? (
            <div className="flex items-center gap-2 rounded-md border border-stone-200 bg-stone-50 px-3 py-2 text-sm">
              <FileText size={16} className="shrink-0 text-stone-500" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-stone-800">{file.name}</span>
              <IconButton icon={X} size={14} label="Remove document" className="h-7 w-7"
                onClick={() => { setFile(null); if (fileRef.current) fileRef.current.value = ''; }} />
            </div>
          ) : (
            <Button variant="secondary" size="sm" icon={Upload} onClick={() => fileRef.current?.click()}>Attach PDF or text file</Button>
          )}
          <input ref={fileRef} type="file" accept=".pdf,.txt,.md" className="hidden"
            onChange={(e) => {
              const f = e.target.files[0];
              if (f && f.size > 10 * 1024 * 1024) { toast.error('The document must be 10 MB or smaller.'); e.target.value = ''; return; }
              setFile(f || null);
            }} />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Number of questions" htmlFor="gen-count" error={!countOk ? `1 to ${MAX_COUNT}` : null}>
            <Input id="gen-count" type="number" min="1" max={MAX_COUNT} value={count} onChange={(e) => setCount(e.target.value)} />
          </Field>
          <Field label="Marks each" htmlFor="gen-marks">
            <Input id="gen-marks" type="number" min="1" value={marks} onChange={(e) => setMarks(e.target.value)} />
          </Field>
        </div>

        <Field label="Difficulty">
          <Segmented ariaLabel="Difficulty" value={difficulty} onChange={setDifficulty} className="flex w-full [&>button]:flex-1"
            options={[{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }, { value: 'mixed', label: 'Mixed' }]} />
          {difficulty === 'mixed' && <p className="mt-1 text-xs text-stone-500">About a third each of easy, medium and hard.</p>}
        </Field>

        <fieldset>
          <legend className="mb-2 text-[13px] font-medium text-stone-800">Kinds of question</legend>
          <div className="space-y-2.5">
            {QUESTION_TYPES.map((t) => (
              <Checkbox key={t.value} label={t.label} description={t.description}
                checked={types.includes(t.value)} onChange={() => toggleType(t.value)} />
            ))}
          </div>
          {types.length === 0 && <p className="mt-1.5 text-xs text-red-700">Choose at least one.</p>}
        </fieldset>

        <Field label="Instructions" htmlFor="gen-focus" hint="Optional. For example: focus on section 3; use Python for code; avoid questions about dates.">
          <Textarea id="gen-focus" rows={2} value={focus} onChange={(e) => setFocus(e.target.value)} maxLength={1000} />
        </Field>

        <Button size="lg" icon={Sparkles} className="w-full" loading={generating} disabled={!canGenerate}
          onClick={() => generate()}>
          {generating ? 'Drafting questions…' : drafts.length ? 'Start over with new drafts' : 'Draft questions'}
        </Button>
      </div>

      {/* Review */}
      <div className="min-w-0">
        {error && <Alert icon={AlertCircle} className="mb-4">{error}</Alert>}
        {drafts.length === 0 ? (
          <div className="flex h-full min-h-[320px] flex-col items-center justify-center rounded-lg border border-dashed border-stone-300 px-6 text-center">
            <Sparkles size={22} className="text-stone-400" aria-hidden="true" />
            <p className="mt-3 text-sm font-medium text-stone-800">{generating ? 'Reading your notes…' : 'Drafts appear here'}</p>
            <p className="mt-1 max-w-sm text-[13px] text-stone-500">
              {generating ? 'This usually takes 10–30 seconds.' : 'Check each question and answer, edit or discard any you don\u2019t want, then add the rest to the exam.'}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="sticky top-0 z-10 -mx-1 flex flex-wrap items-center gap-2 bg-white/95 px-1 py-2 backdrop-blur">
              <p className="mr-auto text-sm text-stone-700"><span className="font-medium tabular">{drafts.length}</span> draft{drafts.length === 1 ? '' : 's'} to review</p>
              <Button variant="secondary" size="sm" icon={RotateCcw} loading={generating} disabled={!canGenerate}
                onClick={() => generate({ more: true })}>Draft more</Button>
              <Button size="sm" loading={adding} onClick={addToExam}>Add {drafts.length} to exam</Button>
            </div>
            <Alert tone="info">AI can be wrong. Check every answer key before adding.</Alert>
            <ol className="space-y-3">
              {drafts.map((d, i) => (
                <li key={d.key}>
                  <DraftCard draft={d} index={i}
                    onChange={(p) => setDrafts((prev) => prev.map((x) => (x.key === d.key ? { ...x, ...p } : x)))}
                    onRemove={() => setDrafts((prev) => prev.filter((x) => x.key !== d.key))} />
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </div>
  );
}
