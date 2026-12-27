import React, { useState, useEffect } from 'react';
import { HelpCircle, CheckCircle2, RefreshCw, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button, Card, EmptyState, PageLoader } from '../ui';
import { cx } from '../ui/format';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';

export default function QuizWorkspace({ sessionId, mcqs }) {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState({}); // { questionId: selectedIndex }
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState(null);
  const { toast } = useToast();

  useEffect(() => {
    fetchExistingAnswers();
  }, [sessionId]);

  const fetchExistingAnswers = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await api.get(`/sessions/${sessionId}/submit_mcqs/`);
      const mapping = {};
      res.data.forEach(sub => {
        mapping[sub.question_id] = sub.selected_option;
      });
      setAnswers(mapping);
    } catch {
      setError("Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleSelectOption = async (qId, optionIdx) => {
    const previousAnswer = answers[qId];
    
    // Update state locally first for instant feedback
    setAnswers(prev => ({
      ...prev,
      [qId]: optionIdx
    }));

    try {
      setSyncing(true);
      // Autosave choice instantly in the backend
      await api.post(`/sessions/${sessionId}/submit_mcqs/`, {
        responses: [{ question_id: qId, selected: optionIdx }]
      });
    } catch (err) {
      // Revert state on failure
      setAnswers(prev => ({
        ...prev,
        [qId]: previousAnswer
      }));
      // 409 answers_closed: time is up or the attempt was already submitted.
      toast.error(err.response?.data?.code === 'answers_closed'
        ? err.response.data.error
        : 'Your answer was not saved. Check your connection and choose it again.');
    } finally {
      setSyncing(false);
    }
  };

  if (loading) {
    return <Card className="flex h-full min-h-[320px] items-center justify-center"><PageLoader label="Loading questions…" /></Card>;
  }

  if (error) {
    return (
      <Card className="flex h-full min-h-[320px] items-center justify-center">
        <EmptyState title="Your answers could not be loaded" description={error}
          action={<Button variant="secondary" onClick={fetchExistingAnswers}>Try again</Button>} />
      </Card>
    );
  }

  if (!mcqs || mcqs.length === 0) {
    return (
      <Card className="flex h-full min-h-[320px] items-center justify-center">
        <EmptyState icon={HelpCircle} title="No multiple-choice questions" description="This exam has no multiple-choice questions." />
      </Card>
    );
  }

  const currentQuestion = mcqs[currentIdx];
  const totalQuestions = mcqs.length;
  const answeredCount = Object.keys(answers).filter((k) => answers[k] !== undefined && answers[k] !== null).length;

  return (
    <div className="grid h-full min-h-0 gap-5 lg:grid-cols-[220px_1fr]">
      <Card className="flex min-h-0 flex-col p-4">
        <p className="text-sm font-medium text-stone-900">Questions</p>
        <p className="text-[13px] text-stone-500 tabular">{answeredCount} of {totalQuestions} answered</p>
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-stone-100">
          <div className="h-full bg-accent-600 transition-[width] duration-300" style={{ width: `${(answeredCount / totalQuestions) * 100}%` }} />
        </div>
        <div className="mt-4 grid grid-cols-5 gap-1.5 overflow-y-auto">
          {mcqs.map((q, idx) => {
            const isCurrent = idx === currentIdx;
            const isAnswered = answers[q.id] !== undefined && answers[q.id] !== null;
            return (
              <button key={q.id} type="button" onClick={() => setCurrentIdx(idx)}
                aria-label={`Question ${idx + 1}${isAnswered ? ', answered' : ''}`} aria-current={isCurrent ? 'step' : undefined}
                className={cx('flex aspect-square items-center justify-center rounded-md border text-[13px] tabular transition-colors',
                  isCurrent ? 'border-accent-700 bg-accent-700 text-white'
                    : isAnswered ? 'border-accent-200 bg-accent-50 text-accent-800'
                      : 'border-stone-200 text-stone-600 hover:bg-stone-50')}>
                {idx + 1}
              </button>
            );
          })}
        </div>
        <p className="mt-auto flex items-center gap-1.5 pt-4 text-xs text-stone-500">
          {syncing ? <><RefreshCw size={12} className="animate-spin" aria-hidden="true" /> Saving…</>
            : <><CheckCircle2 size={12} className="text-green-700" aria-hidden="true" /> Answers save automatically</>}
        </p>
      </Card>

      <Card className="flex min-h-0 flex-col overflow-y-auto px-6 py-6 sm:px-8">
        <div className="flex items-baseline justify-between gap-4">
          <p className="text-[13px] text-stone-500 tabular">Question {currentIdx + 1} of {totalQuestions}</p>
          <p className="text-[13px] text-stone-500">{currentQuestion.marks} mark{currentQuestion.marks === 1 ? '' : 's'}</p>
        </div>
        <p className="mt-3 whitespace-pre-wrap text-[17px] leading-relaxed text-stone-900">{currentQuestion.question_text}</p>

        <fieldset className="mt-6 space-y-2.5">
          <legend className="sr-only">Choose one answer</legend>
          {currentQuestion.options?.map((opt, optIdx) => {
            const isSelected = answers[currentQuestion.id] === optIdx;
            return (
              <label key={optIdx}
                className={cx('flex cursor-pointer items-start gap-3 rounded-md border px-4 py-3 text-sm transition-colors',
                  isSelected ? 'border-accent-600 bg-accent-50 text-stone-900' : 'border-stone-200 text-stone-700 hover:border-stone-300 hover:bg-stone-50')}>
                <input type="radio" name={`q-${currentQuestion.id}`} checked={isSelected}
                  onChange={() => handleSelectOption(currentQuestion.id, optIdx)}
                  className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-accent-700" />
                <span className="w-4 shrink-0 font-medium text-stone-500">{'ABCDEFGH'[optIdx]}</span>
                <span className="min-w-0 flex-1 leading-relaxed">{opt}</span>
              </label>
            );
          })}
        </fieldset>

        <div className="mt-auto flex items-center justify-between border-t border-stone-200 pt-5">
          <Button variant="secondary" icon={ChevronLeft} disabled={currentIdx === 0}
            onClick={() => setCurrentIdx((prev) => Math.max(0, prev - 1))}>Previous</Button>
          <Button variant="secondary" iconRight={ChevronRight} disabled={currentIdx === totalQuestions - 1}
            onClick={() => setCurrentIdx((prev) => Math.min(totalQuestions - 1, prev + 1))}>Next</Button>
        </div>
      </Card>
    </div>
  );
}
