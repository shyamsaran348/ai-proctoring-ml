import React, { useState } from 'react';
import { Plus, Sparkles, X } from 'lucide-react';
import api from '../../services/api';
import { Alert, Button, Field, IconButton, Input, Select, Textarea } from '../ui';
import { cx } from '../ui/format';
import { DIFFICULTY_LABELS, QUESTION_TYPES } from './mcqMeta';

const LETTERS = 'ABCDEFGH';

// Editable fields of one multiple-choice question. `value` holds question_text, options,
// correct_option, explanation, difficulty, question_type and marks; `onChange` gets a patch.
export default function McqFields({ value, onChange, idPrefix = 'mcq', compact = false }) {
  const [explaining, setExplaining] = useState(false);
  const [aiError, setAiError] = useState(null);
  const options = value.options || [];

  const setOption = (idx, text) => onChange({ options: options.map((o, i) => (i === idx ? text : o)) });
  const removeOption = (idx) => {
    const next = options.filter((_, i) => i !== idx);
    let correct = value.correct_option;
    if (idx === correct) correct = 0;
    else if (idx < correct) correct -= 1;
    onChange({ options: next, correct_option: correct });
  };

  const suggestExplanation = async () => {
    setExplaining(true);
    setAiError(null);
    try {
      const res = await api.post('/mcqs/explain/', {
        question_text: value.question_text,
        options,
        correct_option: value.correct_option,
      }, { timeout: 60000 });
      onChange({ explanation: res.data.explanation });
    } catch (err) {
      setAiError(err.response?.data?.error || 'No explanation could be suggested.');
    } finally {
      setExplaining(false);
    }
  };

  return (
    <div className="space-y-4">
      <Field label="Question" htmlFor={`${idPrefix}-text`}>
        <Textarea id={`${idPrefix}-text`} rows={compact ? 2 : 3} required value={value.question_text}
          onChange={(e) => onChange({ question_text: e.target.value })} />
      </Field>

      <fieldset>
        <legend className="mb-1.5 text-[13px] font-medium text-stone-800">Options <span className="font-normal text-stone-500">· select the correct one</span></legend>
        <div className="space-y-2">
          {options.map((opt, idx) => {
            const correct = value.correct_option === idx;
            return (
              <div key={idx} className={cx('flex items-center gap-2 rounded-md border px-2 py-1',
                correct ? 'border-green-300 bg-green-50' : 'border-stone-200')}>
                <input type="radio" name={`${idPrefix}-correct`} checked={correct}
                  onChange={() => onChange({ correct_option: idx })}
                  aria-label={`Option ${LETTERS[idx]} is correct`}
                  className="h-4 w-4 shrink-0 cursor-pointer accent-green-700" />
                <span className="w-4 shrink-0 text-[13px] font-medium text-stone-500">{LETTERS[idx]}</span>
                <input value={opt} required onChange={(e) => setOption(idx, e.target.value)}
                  aria-label={`Option ${LETTERS[idx]}`}
                  className="h-8 min-w-0 flex-1 bg-transparent text-sm text-stone-900 outline-none" />
                {options.length > 2 && (
                  <IconButton icon={X} size={14} label={`Remove option ${LETTERS[idx]}`} onClick={() => removeOption(idx)} className="h-7 w-7" />
                )}
              </div>
            );
          })}
        </div>
        {options.length < 6 && (
          <Button variant="ghost" size="sm" icon={Plus} className="mt-2" onClick={() => onChange({ options: [...options, ''] })}>
            Add option
          </Button>
        )}
      </fieldset>

      <Field label="Explanation" htmlFor={`${idPrefix}-explanation`}
        hint="Shown to students with their results after the exam closes.">
        <Textarea id={`${idPrefix}-explanation`} rows={2} value={value.explanation || ''}
          onChange={(e) => onChange({ explanation: e.target.value })}
          placeholder="Why the correct answer is right." />
        <div className="mt-2 flex items-center gap-3">
          <Button variant="secondary" size="sm" icon={Sparkles} loading={explaining} onClick={suggestExplanation}
            disabled={!value.question_text?.trim() || options.some((o) => !o.trim())}>
            Suggest with AI
          </Button>
        </div>
        {aiError && <Alert tone="warning" className="mt-2">{aiError}</Alert>}
      </Field>

      <div className="grid grid-cols-3 gap-3">
        <Field label="Difficulty" htmlFor={`${idPrefix}-difficulty`}>
          <Select id={`${idPrefix}-difficulty`} value={value.difficulty || ''} onChange={(e) => onChange({ difficulty: e.target.value })}>
            <option value="">Not set</option>
            {Object.entries(DIFFICULTY_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </Field>
        <Field label="Type" htmlFor={`${idPrefix}-type`}>
          <Select id={`${idPrefix}-type`} value={value.question_type || ''} onChange={(e) => onChange({ question_type: e.target.value })}>
            <option value="">Not set</option>
            {QUESTION_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </Select>
        </Field>
        <Field label="Marks" htmlFor={`${idPrefix}-marks`}>
          <Input id={`${idPrefix}-marks`} type="number" min="1" value={value.marks ?? 1}
            onChange={(e) => onChange({ marks: parseInt(e.target.value, 10) || 1 })} />
        </Field>
      </div>
    </div>
  );
}
