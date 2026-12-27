import React, { useState } from 'react';
import { AlertCircle } from 'lucide-react';
import api from '../../services/api';
import { Alert, Button, Field, Input, Modal, Select, Textarea } from '../ui';
import McqFields from './McqFields';

const EMPTY_CODING = {
  title: '', difficulty: 'easy', points: 10, problem_statement: '',
  input_format: '', output_format: '', constraints: '', sample_input: '', sample_output: '',
};
const EMPTY_MCQ = {
  question_text: '', options: ['', '', '', ''], correct_option: 0, marks: 1,
  explanation: '', difficulty: '', question_type: '',
};

function errorText(err) {
  const data = err.response?.data;
  if (data?.error || data?.detail) return data.error || data.detail;
  if (data && typeof data === 'object') {
    return Object.entries(data).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${Array.isArray(v) ? v.join(', ') : v}`).join('; ');
  }
  return 'The question could not be saved.';
}

export default function QuestionEditor({ type, question, onClose, onSave }) {
  const isNew = !question;
  const isCoding = type === 'coding';
  const [formData, setFormData] = useState(question ? { ...(isCoding ? EMPTY_CODING : EMPTY_MCQ), ...question }
    : (isCoding ? EMPTY_CODING : EMPTY_MCQ));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const patch = (p) => setFormData((prev) => ({ ...prev, ...p }));
  const handleChange = (e) => patch({ [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const endpoint = isCoding ? '/problems/' : '/mcqs/';
      if (isNew) await api.post(endpoint, formData);
      else await api.put(`${endpoint}${question.id}/`, formData);
      onSave();
      onClose();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const title = `${isNew ? 'New' : 'Edit'} ${isCoding ? 'coding problem' : 'multiple-choice question'}`;

  return (
    <Modal open onClose={onClose} size="lg" title={title}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="question-form" loading={saving}>{isNew ? 'Add question' : 'Save changes'}</Button>
        </>
      )}>
      <form id="question-form" onSubmit={handleSubmit} className="space-y-4">
        {error && <Alert icon={AlertCircle}>{error}</Alert>}
        {isCoding ? (
          <>
            <div className="grid gap-4 sm:grid-cols-[1fr_160px_120px]">
              <Field label="Title" htmlFor="p-title">
                <Input id="p-title" name="title" required value={formData.title} onChange={handleChange} />
              </Field>
              <Field label="Difficulty" htmlFor="p-diff">
                <Select id="p-diff" name="difficulty" value={formData.difficulty} onChange={handleChange}>
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </Select>
              </Field>
              <Field label="Points" htmlFor="p-points">
                <Input id="p-points" name="points" type="number" min="0" value={formData.points} onChange={handleChange} />
              </Field>
            </div>
            <Field label="Problem statement" htmlFor="p-statement">
              <Textarea id="p-statement" name="problem_statement" rows={6} required value={formData.problem_statement} onChange={handleChange} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Input format" htmlFor="p-in">
                <Textarea id="p-in" name="input_format" rows={3} value={formData.input_format} onChange={handleChange} />
              </Field>
              <Field label="Output format" htmlFor="p-out">
                <Textarea id="p-out" name="output_format" rows={3} value={formData.output_format} onChange={handleChange} />
              </Field>
            </div>
            <Field label="Constraints" htmlFor="p-cons">
              <Textarea id="p-cons" name="constraints" rows={2} value={formData.constraints} onChange={handleChange} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Sample input" htmlFor="p-sin">
                <Textarea id="p-sin" name="sample_input" rows={3} className="font-mono text-[13px]" value={formData.sample_input} onChange={handleChange} />
              </Field>
              <Field label="Sample output" htmlFor="p-sout">
                <Textarea id="p-sout" name="sample_output" rows={3} className="font-mono text-[13px]" value={formData.sample_output} onChange={handleChange} />
              </Field>
            </div>
          </>
        ) : (
          <McqFields value={formData} onChange={patch} idPrefix="qe" />
        )}
      </form>
    </Modal>
  );
}
