import React, { useState, useEffect, useCallback } from 'react';
import { CheckCircle2, XCircle, FileText, ListChecks, Lock } from 'lucide-react';
import api from '../../services/api';
import { Alert, Badge, Card, EmptyState, Modal, PageLoader, Segmented } from '../ui';
import { cx, formatDateTime } from '../ui/format';

function ScoreLine({ label, value, total, note }) {
  return (
    <div className="flex items-end justify-between gap-4 rounded-md border border-stone-200 bg-stone-50 px-4 py-3">
      <div>
        <p className="text-[13px] text-stone-500">{label}</p>
        {note && <p className="mt-0.5 text-xs text-stone-500">{note}</p>}
      </div>
      <p className="text-xl font-semibold text-stone-900 tabular">
        {value ?? '—'}<span className="text-sm font-normal text-stone-500"> / {total}</span>
      </p>
    </div>
  );
}

export function McqResults({ data }) {
  return (
    <div className="space-y-4">
      <ScoreLine label="Multiple choice" value={data.score} total={data.max_score}
        note={`${data.correct} of ${data.total} correct`} />
      {!data.released ? (
        <Alert tone="info" icon={Lock}>
          Correct answers and explanations are shown after the exam closes
          {data.release_at ? ` (${formatDateTime(data.release_at)})` : ''}.
        </Alert>
      ) : (
        <ol className="space-y-3">
          {data.questions.map((q, i) => (
            <li key={q.id}>
              <Card className="px-4 py-4">
                <div className="flex items-start gap-3">
                  {q.is_correct
                    ? <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-green-700" aria-label="Correct" />
                    : <XCircle size={18} className="mt-0.5 shrink-0 text-red-700" aria-label="Incorrect" />}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-stone-900">
                      <span className="text-stone-500 tabular">{i + 1}.</span> {q.question_text}
                    </p>
                    <ul className="mt-3 space-y-1.5">
                      {q.options.map((opt, idx) => {
                        const isAnswer = idx === q.correct_option;
                        const isChosen = idx === q.selected_option;
                        return (
                          <li key={idx} className={cx(
                            'flex items-start justify-between gap-3 rounded-md border px-3 py-2 text-sm',
                            isAnswer ? 'border-green-200 bg-green-50 text-green-900'
                              : isChosen ? 'border-red-200 bg-red-50 text-red-900'
                                : 'border-stone-200 text-stone-700',
                          )}>
                            <span>{opt}</span>
                            <span className="shrink-0 text-xs">
                              {isAnswer && 'Correct answer'}
                              {isChosen && !isAnswer && 'Your answer'}
                              {isChosen && isAnswer && ' · your answer'}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                    {q.selected_option === null && <p className="mt-2 text-xs text-stone-500">Not answered.</p>}
                    {q.explanation && (
                      <div className="mt-3 border-l-2 border-accent-200 pl-3 text-[13px] leading-relaxed text-stone-600">
                        <span className="font-medium text-stone-800">Why: </span>{q.explanation}
                      </div>
                    )}
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export function EssayResults({ essay }) {
  const graded = essay.llm_score !== null && essay.llm_score !== undefined;
  const rubric = essay.evaluation_rubric || {};
  return (
    <div className="space-y-4">
      <ScoreLine label="Written answer" value={graded ? essay.llm_score : null} total={100}
        note={graded ? 'Graded' : 'Waiting for grading'} />
      {rubric.rubrics_eval && (
        <Card className="divide-y divide-stone-100">
          {Object.entries(rubric.rubrics_eval).map(([key, val]) => (
            <div key={key} className="px-4 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-sm font-medium capitalize text-stone-900">{key.replace(/_/g, ' ')}</p>
                <p className="text-[13px] text-stone-600 tabular">{val.score} / {val.out_of}</p>
              </div>
              <div className="mt-2 h-1 overflow-hidden rounded-full bg-stone-100">
                <div className="h-full bg-accent-600" style={{ width: `${Math.min(100, (val.score / val.out_of) * 100)}%` }} />
              </div>
              {val.feedback && <p className="mt-2 text-[13px] leading-relaxed text-stone-600">{val.feedback}</p>}
            </div>
          ))}
        </Card>
      )}
      {graded && rubric.grammar_check?.corrections?.length > 0 && (
        <Card className="px-4 py-4">
          <p className="text-sm font-medium text-stone-900">Language corrections</p>
          <ul className="mt-2 space-y-2 text-[13px]">
            {rubric.grammar_check.corrections.map((c, i) => (
              <li key={i}><span className="text-red-800 line-through">{c.original}</span> → <span className="text-green-800">{c.correction}</span></li>
            ))}
          </ul>
        </Card>
      )}
      {rubric.detailed_justification && (
        <Card className="px-4 py-4">
          <p className="text-sm font-medium text-stone-900">Grader's comments</p>
          <p className="mt-2 whitespace-pre-wrap text-[13px] leading-relaxed text-stone-600">{rubric.detailed_justification}</p>
        </Card>
      )}
    </div>
  );
}

export function CodeResults({ submissions }) {
  const [selected, setSelected] = useState(submissions[0]);
  return (
    <div className="grid gap-4 md:grid-cols-[220px_1fr]">
      <Card as="ul" className="max-h-[480px] divide-y divide-stone-100 overflow-y-auto">
        {submissions.map((sub, idx) => (
          <li key={sub.id}>
            <button type="button" onClick={() => setSelected(sub)}
              className={cx('w-full px-3 py-2.5 text-left text-sm', selected?.id === sub.id ? 'bg-accent-50' : 'hover:bg-stone-50')}>
              <span className="flex items-center justify-between">
                <span className="font-medium text-stone-900">Attempt {submissions.length - idx}</span>
                <span className="text-[13px] text-stone-600 tabular">{sub.score}/{sub.max_score}</span>
              </span>
              <span className="mt-0.5 block text-xs text-stone-500">{sub.language} · {new Date(sub.submitted_at).toLocaleTimeString()}</span>
            </button>
          </li>
        ))}
      </Card>
      {selected && (
        <div className="min-w-0 space-y-3">
          <div className="flex items-center justify-between">
            <Badge tone={selected.status === 'accepted' ? 'success' : 'danger'}>{selected.status.replace(/_/g, ' ')}</Badge>
            <span className="text-sm text-stone-700 tabular">{selected.score} / {selected.max_score} marks</span>
          </div>
          {selected.error_message && (
            <pre className="overflow-x-auto rounded-md border border-red-200 bg-red-50 p-3 font-mono text-xs text-red-900">{selected.error_message}</pre>
          )}
          <pre className="max-h-72 overflow-auto rounded-md border border-stone-200 bg-stone-900 p-4 font-mono text-xs leading-relaxed text-stone-100"><code>{selected.code}</code></pre>
          {selected.test_results?.length > 0 && (
            <Card as="ul" className="divide-y divide-stone-100">
              {selected.test_results.map((tr) => (
                <li key={tr.id} className="px-3 py-2.5 text-[13px]">
                  <div className="flex items-center gap-2">
                    {tr.is_passed ? <CheckCircle2 size={14} className="text-green-700" /> : <XCircle size={14} className="text-red-700" />}
                    <span className="font-medium text-stone-800">{tr.test_case_name}</span>
                  </div>
                  {(tr.expected_output || tr.actual_output) && (
                    <p className="mt-1 truncate font-mono text-xs text-stone-500">
                      {tr.expected_output && <>expected {tr.expected_output} · </>}got {tr.actual_output || '(nothing)'}
                    </p>
                  )}
                </li>
              ))}
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

export default function StudentResultInspector({ contestId, studentId, onClose }) {
  const [submissions, setSubmissions] = useState([]);
  const [essay, setEssay] = useState(null);
  const [mcq, setMcq] = useState(null);
  const [tab, setTab] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data: session } = await api.get(`/contests/${contestId}/student_session/`, { params: { student_id: studentId } });
      const sid = session.session_id;
      const [m, e, s] = await Promise.allSettled([
        api.get(`/sessions/${sid}/mcq_results/`),
        api.get(`/sessions/${sid}/upload_essay/`),
        api.get(`/sessions/${sid}/submissions/`),
      ]);
      const mcqData = m.status === 'fulfilled' && m.value.data.total > 0 ? m.value.data : null;
      const essayData = e.status === 'fulfilled' ? e.value.data : null;
      const subs = s.status === 'fulfilled' ? s.value.data : [];
      setMcq(mcqData);
      setEssay(essayData);
      setSubmissions(subs);
      setTab(mcqData ? 'mcq' : essayData ? 'essay' : subs.length ? 'code' : null);
    } catch {
      setError('No results were found for this exam.');
    } finally {
      setLoading(false);
    }
  }, [contestId, studentId]);

  useEffect(() => { load(); }, [load]);

  const tabs = [
    mcq && { value: 'mcq', label: 'Multiple choice' },
    essay && { value: 'essay', label: 'Written answer' },
    submissions.length > 0 && { value: 'code', label: 'Code' },
  ].filter(Boolean);

  return (
    <Modal open onClose={onClose} size="lg" title="Your results"
      description="Scores for each part of the exam you submitted.">
      {loading ? <PageLoader label="Loading results…" />
        : error ? <EmptyState icon={FileText} title="No results yet" description={error} />
          : tabs.length === 0 ? (
            <EmptyState icon={ListChecks} title="Nothing to show"
              description="This attempt has no graded answers yet." />
          ) : (
            <div className="space-y-5">
              {tabs.length > 1 && <Segmented ariaLabel="Section" options={tabs} value={tab} onChange={setTab} />}
              {tab === 'mcq' && mcq && <McqResults data={mcq} />}
              {tab === 'essay' && essay && <EssayResults essay={essay} />}
              {tab === 'code' && <CodeResults submissions={submissions} />}
            </div>
          )}
    </Modal>
  );
}
