import React, { useState, useEffect, useCallback } from 'react';
import { Camera, Code, FileText, ListChecks } from 'lucide-react';
import { isMeasured, notMeasuredLabel } from '../../services/signalStatus';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';
import { useConfirm } from '../../context/ConfirmContext';
import { Alert, Badge, Button, Card, CardHeader, EmptyState, Field, Input, Modal, PageLoader, Segmented, Stat, Textarea } from '../ui';
import { cx } from '../ui/format';
import { CodeResults, McqResults } from '../exam/StudentResultInspector';

const pct = (v) => Math.max(0, Math.min(100, Number(v) * 100 || 0));

function Meter({ label, value, display, muted }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-[13px]">
        <span className="text-stone-600">{label}</span>
        <span className={cx('tabular', muted ? 'text-stone-400' : 'font-medium text-stone-900')}>{display}</span>
      </div>
      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-stone-100">
        <div className="h-full rounded-full bg-accent-600" style={{ width: `${muted ? 0 : value}%` }} />
      </div>
    </div>
  );
}

function Monitoring({ data, history, error }) {
  const latest = history.length ? history[history.length - 1] : null;
  const meta = latest?.meta_data || {};
  const sig = meta.signal_status;
  const audioMeasured = isMeasured(sig, 'uc6_audio');
  const gazeMeasured = isMeasured(sig, 'gam_gaze');
  const evidence = [...history].reverse().find((h) => h.frame_url);
  const flagged = history.filter((h) => h.violation).length;

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Student" value={<span className="text-lg">{data.student_id}</span>} />
        <Stat label="Current risk" value={`${pct(latest?.risk_score).toFixed(0)}%`} />
        <Stat label="Flagged moments" value={flagged} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
        <Card className="min-w-0">
          <CardHeader title="Timeline" description="Newest first. Each entry is one analysed camera frame." />
          {error ? <div className="p-5"><Alert>{error}</Alert></div>
            : history.length === 0 ? <EmptyState title="Nothing recorded yet" description="Entries appear as the student's camera frames are analysed." />
              : (
                <ol className="max-h-[460px] divide-y divide-stone-100 overflow-y-auto">
                  {[...history].reverse().map((event, idx) => {
                    const m = event.meta_data && typeof event.meta_data === 'object' ? event.meta_data : null;
                    return (
                      <li key={idx} className="px-5 py-3">
                        <div className="flex items-baseline justify-between gap-3">
                          <p className={cx('text-sm capitalize', event.violation ? 'font-medium text-red-800' : 'text-stone-700')}>
                            {event.violation ? event.violation.replace(/_/g, ' ') : 'No issue'}
                          </p>
                          <p className="shrink-0 text-[13px] text-stone-500 tabular">
                            {new Date(event.timestamp).toLocaleTimeString()} · <span className={event.risk_score > 0.7 ? 'font-medium text-red-800' : ''}>{pct(event.risk_score).toFixed(0)}%</span>
                          </p>
                        </div>
                        {m && (
                          <dl className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-stone-500">
                            {Object.entries(m).filter(([, v]) => ['number', 'string'].includes(typeof v)).map(([k, v]) => (
                              <div key={k} className="flex gap-1">
                                <dt>{k}</dt>
                                <dd className={isMeasured(m.signal_status, k) ? 'text-stone-700 tabular' : 'text-stone-400'}>
                                  {!isMeasured(m.signal_status, k) ? notMeasuredLabel(m.signal_status, k) : typeof v === 'number' ? v.toFixed(3) : v}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        )}
                      </li>
                    );
                  })}
                </ol>
              )}
        </Card>

        <div className="space-y-6">
          <Card className="space-y-4 px-5 py-4">
            <p className="text-sm font-semibold text-stone-900">Latest signals</p>
            <Meter label="Speech or noise" value={pct(meta.uc6_audio)} muted={!audioMeasured}
              display={audioMeasured ? `${pct(meta.uc6_audio).toFixed(0)}%` : notMeasuredLabel(sig, 'uc6_audio')} />
            <Meter label="Looking away" value={100 - pct(meta.gam_gaze ?? 1)} muted={!gazeMeasured}
              display={gazeMeasured ? `${(100 - pct(meta.gam_gaze ?? 1)).toFixed(0)}%` : notMeasuredLabel(sig, 'gam_gaze')} />
            <Meter label="Face present" value={pct(meta.uc3_presence)} display={`${pct(meta.uc3_presence).toFixed(0)}%`} />
          </Card>
          <Card className="overflow-hidden">
            <p className="px-4 py-3 text-sm font-semibold text-stone-900">Latest flagged frame</p>
            <div className="flex aspect-[4/3] items-center justify-center bg-stone-100 text-stone-400">
              {evidence ? <img src={evidence.frame_url} alt="Latest flagged camera frame" className="h-full w-full object-cover" />
                : <span className="flex flex-col items-center gap-1 text-[13px]"><Camera size={22} aria-hidden="true" />No frames saved</span>}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function EssayGrader({ sessionId }) {
  const { toast } = useToast();
  const [essay, setEssay] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [score, setScore] = useState(0);
  const [justification, setJustification] = useState('');
  const [rubrics, setRubrics] = useState({});

  useEffect(() => {
    (async () => {
      try {
        const res = await api.get(`/sessions/${sessionId}/upload_essay/`);
        setEssay(res.data);
        setScore(res.data.llm_score ?? 0);
        setJustification(res.data.evaluation_rubric?.detailed_justification || '');
        setRubrics(res.data.evaluation_rubric?.rubrics_eval || {});
      } catch {
        setEssay(null);
      } finally {
        setLoading(false);
      }
    })();
  }, [sessionId]);

  const save = async () => {
    setSaving(true);
    try {
      const res = await api.patch(`/sessions/${sessionId}/upload_essay/`, {
        llm_score: score,
        evaluation_rubric: { ...essay.evaluation_rubric, rubrics_eval: rubrics, detailed_justification: justification },
      });
      setEssay(res.data);
      toast.success('Grade saved.');
    } catch {
      toast.error('The grade could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <PageLoader />;
  if (!essay) return <EmptyState icon={FileText} title="No written answer" description="This student has not uploaded an answer script." />;

  const status = essay.evaluation_rubric?.status;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-md border border-stone-200 bg-stone-50 px-4 py-3">
          <FileText size={18} className="text-stone-500" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-stone-900">Answer script</p>
            <a href={essay.pdf_file_url} target="_blank" rel="noopener noreferrer" className="text-[13px] text-accent-700 hover:underline">Open PDF</a>
          </div>
          <Badge tone={status === 'pending_review' ? 'warning' : status === 'faculty_graded' ? 'success' : 'accent'}>
            {status === 'pending_review' ? 'Needs grading' : status === 'faculty_graded' ? 'Graded by faculty' : 'Graded by AI'}
          </Badge>
        </div>
        {essay.evaluation_rubric?.grader_error && (
          <Alert tone="warning">AI grader: {essay.evaluation_rubric.grader_error}</Alert>
        )}
        <Field label="Score (out of 100)" htmlFor="essay-score">
          <Input id="essay-score" type="number" min="0" max="100" value={score}
            onChange={(e) => setScore(Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0)))} className="w-32" />
        </Field>
        <Field label="Comments for the student" htmlFor="essay-just">
          <Textarea id="essay-just" rows={7} value={justification} onChange={(e) => setJustification(e.target.value)} />
        </Field>
        <Button onClick={save} loading={saving}>Save grade</Button>
      </div>
      <div className="space-y-3">
        <p className="text-sm font-semibold text-stone-900">Rubric</p>
        {Object.keys(rubrics).length === 0 && <p className="text-[13px] text-stone-500">No rubric scores yet.</p>}
        {Object.entries(rubrics).map(([key, val]) => (
          <Card key={key} className="space-y-2 px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-medium capitalize text-stone-900">{key.replace(/_/g, ' ')}</p>
              <span className="flex items-center gap-1.5 text-[13px] text-stone-500">
                <Input type="number" min="0" max={val.out_of} value={val.score} aria-label={`${key} score`} className="h-8 w-16 text-center"
                  onChange={(e) => {
                    const next = Math.min(val.out_of, Math.max(0, parseInt(e.target.value, 10) || 0));
                    setRubrics((prev) => ({ ...prev, [key]: { ...val, score: next } }));
                  }} />
                / {val.out_of}
              </span>
            </div>
            <Input value={val.feedback || ''} aria-label={`${key} feedback`} placeholder="Feedback"
              onChange={(e) => setRubrics((prev) => ({ ...prev, [key]: { ...val, feedback: e.target.value } }))} />
          </Card>
        ))}
      </div>
    </div>
  );
}

export default function SessionDeepDive({ sessionId, onClose }) {
  const { toast } = useToast();
  const confirm = useConfirm();
  const [data, setData] = useState(null);
  const [historyError, setHistoryError] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [tab, setTab] = useState('monitoring');
  const [submissions, setSubmissions] = useState(null);
  const [mcq, setMcq] = useState(null);

  const fetchHistory = useCallback(async () => {
    try {
      setHistoryError(null);
      const res = await api.get(`/sessions/${sessionId}/session_history/`);
      setData({ ...res.data, history: Array.isArray(res.data?.history) ? res.data.history : [] });
    } catch (err) {
      setData({ session_id: sessionId, student_id: 'Unknown', history: [] });
      setHistoryError(err.response?.data?.error || 'The monitoring history for this session could not be loaded.');
    } finally {
      setIsLoading(false);
    }
  }, [sessionId]);

  useEffect(() => { fetchHistory(); }, [fetchHistory]);

  useEffect(() => {
    if (tab === 'code' && submissions === null) {
      api.get(`/sessions/${sessionId}/submissions/`).then((r) => setSubmissions(r.data)).catch(() => setSubmissions([]));
    }
    if (tab === 'mcq' && mcq === null) {
      api.get(`/sessions/${sessionId}/mcq_results/`).then((r) => setMcq(r.data)).catch(() => setMcq({ total: 0 }));
    }
  }, [tab, sessionId, submissions, mcq]);

  const sendCommand = async (command, label) => {
    if (command === 'TERMINATE') {
      const ok = await confirm({
        title: 'End this student\u2019s exam?',
        message: 'Their attempt is submitted as it stands and they cannot continue. This cannot be undone.',
        confirmLabel: 'End exam', danger: true,
      });
      if (!ok) return;
    }
    try {
      await api.post(`/sessions/${sessionId}/send_command/`, { command });
      toast.success(label);
    } catch {
      toast.error('The command could not be sent. Check your connection and try again.');
    }
  };

  return (
    <Modal open onClose={onClose} size="xl"
      title={data ? `Session · ${data.student_id}` : 'Session'}
      description={`Session ${sessionId.split('-')[0]}`}
      footer={(
        <>
          <span className="mr-auto self-center text-[13px] text-stone-500">Send to the student:</span>
          <Button variant="secondary" onClick={() => sendCommand('WARN', 'Warning sent.')}>Send warning</Button>
          <Button variant="secondary" onClick={() => sendCommand('PAUSE', 'Exam paused.')}>Pause</Button>
          <Button variant="secondary" onClick={() => sendCommand('RESUME', 'Exam resumed.')}>Resume</Button>
          <Button variant="danger" onClick={() => sendCommand('TERMINATE', 'Exam ended.')}>End exam</Button>
        </>
      )}>
      <Segmented ariaLabel="Section" value={tab} onChange={setTab} className="mb-5"
        options={[
          { value: 'monitoring', label: 'Monitoring' },
          { value: 'mcq', label: 'Multiple choice' },
          { value: 'essay', label: 'Written answer' },
          { value: 'code', label: 'Code' },
        ]} />
      {tab === 'monitoring' && (isLoading ? <PageLoader /> : <Monitoring data={data} history={data.history} error={historyError} />)}
      {tab === 'mcq' && (mcq === null ? <PageLoader />
        : mcq.total ? <McqResults data={mcq} />
          : <EmptyState icon={ListChecks} title="No multiple-choice questions" description="This exam has none, or the attempt is still in progress." />)}
      {tab === 'essay' && <EssayGrader sessionId={sessionId} />}
      {tab === 'code' && (submissions === null ? <PageLoader />
        : submissions.length ? <CodeResults submissions={submissions} />
          : <EmptyState icon={Code} title="No code submitted" description="Submissions appear here when the student runs or submits code." />)}
    </Modal>
  );
}
