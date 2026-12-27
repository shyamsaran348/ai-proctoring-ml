import React, { useState, useEffect } from 'react';
import { Upload, FileText, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';
import { Alert, Badge, Button, Card, CardHeader, Spinner } from '../ui';
import { EssayResults } from './StudentResultInspector';
import api from '../../services/api';
import { useConfirm } from '../../context/ConfirmContext';

export default function EssayWorkspace({ sessionId, descriptiveQuestions = [] }) {
  const confirm = useConfirm();
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [scanStep, setScanStep] = useState(0);
  const [essayData, setEssayData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    // Attempt to load existing essay submission for this session if any exists
    fetchExistingEssay();
  }, [sessionId]);

  const fetchExistingEssay = async () => {
    try {
      const res = await api.get(`/sessions/${sessionId}/upload_essay/`);
      if (res.data) {
        setEssayData(res.data);
      }
    } catch (err) {
      // 404 is normal if no essay has been submitted yet
      if (err.response?.status !== 404) {
        console.error("Error loading essay details:", err);
      }
    }
  };

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
      setError(null);
    }
  };

  const submitForGrading = async () => {
    if (!file) return;
    setUploading(true);
    setScanStep(1);
    setError(null);
    try {
      const form = new FormData();
      form.append('file', file);
      setScanStep(2);
      // Upload the actual answer script; the backend stores it and runs AI grading.
      const res = await api.post(`/sessions/${sessionId}/upload_essay/`, form, {
        headers: { 'Content-Type': undefined },
        timeout: 120000, // grading can take a while
      });
      setScanStep(3);
      if (res.data && res.data.ok) {
        await fetchExistingEssay();
      } else {
        setError("The server did not confirm the submission.");
      }
    } catch (err) {
      setError(err.response?.data?.error || "The upload failed. Check your connection and try again.");
    } finally {
      setUploading(false);
      setScanStep(0);
    }
  };

  const scanStepsText = [
    '',
    'Preparing your answer script…',
    'Uploading and grading. This can take up to a minute…',
    'Finishing…',
  ];

  return (
    <Card className="flex h-full flex-col overflow-hidden">
      <CardHeader
        title="Written answer"
        description="Write your answers on paper, then upload a scan or photo as a PDF or image."
        actions={essayData && <Badge tone="success" icon={CheckCircle2}>Submitted</Badge>}
      />
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
        {descriptiveQuestions?.length > 0 && !uploading && (
          <section>
            <h3 className="mb-2 text-[13px] font-medium text-stone-700">Questions</h3>
            <ol className="divide-y divide-stone-100 rounded-md border border-stone-200">
              {descriptiveQuestions.map((dq, idx) => (
                <li key={dq.id || idx} className="flex gap-3 px-4 py-3 text-sm">
                  <span className="w-5 shrink-0 text-stone-500 tabular">{idx + 1}.</span>
                  <p className="flex-1 leading-relaxed text-stone-800">{dq.question_text}</p>
                  <span className="shrink-0 text-[13px] text-stone-500">{dq.max_marks} marks</span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {uploading ? (
          <div className="flex min-h-[240px] flex-col items-center justify-center rounded-md border border-stone-200 bg-stone-50 px-6 text-center">
            <Spinner size={22} />
            <p className="mt-3 text-sm text-stone-700">{scanStepsText[scanStep]}</p>
            <div className="mt-4 h-1 w-48 overflow-hidden rounded-full bg-stone-200">
              <div className="h-full bg-accent-600 transition-[width] duration-500" style={{ width: `${(scanStep / 3) * 100}%` }} />
            </div>
          </div>
        ) : error ? (
          <Alert icon={AlertCircle} title="Your answer was not submitted"
            action={<Button variant="secondary" size="sm" onClick={() => setError(null)}>Try again</Button>}>
            {error}
          </Alert>
        ) : !essayData ? (
          <label className="relative flex min-h-[220px] cursor-pointer flex-col items-center justify-center rounded-md border border-dashed border-stone-300 bg-stone-50 px-6 text-center hover:border-stone-400">
            <input type="file" accept=".pdf,image/*" onChange={handleFileChange} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Choose your answer script" />
            <Upload size={22} className="text-stone-400" aria-hidden="true" />
            {file ? (
              <div className="relative z-10 mt-3 space-y-3">
                <p className="flex items-center justify-center gap-2 text-sm text-stone-800">
                  <FileText size={16} className="text-stone-500" aria-hidden="true" />{file.name}
                  <span className="text-stone-500">· {(file.size / 1024).toFixed(0)} KB</span>
                </p>
                <div className="flex justify-center gap-2">
                  <Button variant="secondary" size="sm" onClick={(e) => { e.preventDefault(); setFile(null); }}>Choose another</Button>
                  <Button size="sm" onClick={(e) => { e.preventDefault(); submitForGrading(); }}>Submit answer</Button>
                </div>
              </div>
            ) : (
              <>
                <p className="mt-3 text-sm font-medium text-stone-800">Choose or drop your answer script</p>
                <p className="mt-1 text-[13px] text-stone-500">PDF, PNG or JPEG, up to 10 MB</p>
              </>
            )}
          </label>
        ) : (
          <>
            <EssayResults essay={essayData} />
            <Button variant="secondary" icon={RefreshCw} onClick={async () => {
              if (await confirm({
                title: 'Replace your answer?',
                message: 'Your current answer script and its grade will be replaced by the new upload.',
                confirmLabel: 'Replace',
              })) {
                setEssayData(null);
                setFile(null);
              }
            }}>Upload a different script</Button>
          </>
        )}
      </div>
    </Card>
  );
}
