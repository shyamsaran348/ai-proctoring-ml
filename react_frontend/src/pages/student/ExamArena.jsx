import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../../services/api';
import PreFlightCheck from '../../components/exam/PreFlightCheck';
import WebcamWidget from '../../components/exam/WebcamWidget';
import ExamAIBriefing from '../../components/exam/ExamAIBriefing';
import SafeZoneHud from '../../components/exam/SafeZoneHud';
import CodeEditor from '../../components/exam/CodeEditor';
import EssayWorkspace from '../../components/exam/EssayWorkspace';
import QuizWorkspace from '../../components/exam/QuizWorkspace';
import { Clock, AlertTriangle, Lock, EyeOff, Calculator, ShieldCheck, X } from 'lucide-react';
import { Brand, Button, Card, EmptyState, IconButton, PageLoader, Segmented } from '../../components/ui';
import { cx } from '../../components/ui/format';
import { useToast } from '../../context/ToastContext';
import ConfirmModal from '../../components/exam/ConfirmModal';

// Backend counters (ExamSession.tab_switches / copy_paste_attempts / right_click_attempts)
// key on these event names.
const EVENT_TYPE_MAP = { TAB_SWITCH: 'tab_switch', CLIPBOARD_ACCESS: 'copy_paste', RIGHT_CLICK: 'right_click' };

export default function ExamArena() {
  const { sessionId } = useParams();
  const navigate = useNavigate();

  const [sessionData, setSessionData] = useState(null);
  const [problemsList, setProblemsList] = useState([]);
  const [activeProblemId, setActiveProblemId] = useState(null);
  const [problem, setProblem] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isVerified, setIsVerified] = useState(false);
  const [isArenaActive, setIsArenaActive] = useState(false);
  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState('code');
  
  // High-level Risk Management State (bubbles up from Webcam Widget)
  const [riskData, setRiskData] = useState({ risk: 0, violation: null, components: {} });
  const [cameraConnected, setCameraConnected] = useState(true);
  const [timeLeft, setTimeLeft] = useState(3600); // Default 60 mins
  const [securityLogs, setSecurityLogs] = useState([]);
  const [isCalcOpen, setIsCalcOpen] = useState(false);
  const [calcExpression, setCalcExpression] = useState('');
  
  // Sentinel Enforcement State
  const [isLocked, setIsLocked] = useState(false);
  const [lockReason, setLockReason] = useState(null);
  const [isPaused, setIsPaused] = useState(false);
  
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const { toast } = useToast();

  // ─── Proctored Action Handlers ───
  const formatTime = useCallback((seconds) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  }, []);

  const triggerIronCurtain = useCallback((reason) => {
    setIsLocked(true);
    setLockReason(reason);
  }, []);

  const lastViolationAt = useRef({});

  const reportViolation = useCallback(async (type) => {
    if (!sessionId) return;
    // A single focus loss fires several browser events (blur + visibilitychange);
    // count each kind at most once per 2 s, and treat blur right after a tab switch as the same incident.
    const now = Date.now();
    const seen = lastViolationAt.current;
    if (now - (seen[type] || 0) < 2000) return;
    if (type === 'WINDOW_BLUR' && (document.hidden || now - (seen.TAB_SWITCH || 0) < 2000)) return;
    seen[type] = now;
    console.log(`Security Protocol Violation: ${type}`);
    setSecurityLogs(prev => [{
      id: Date.now(),
      type: type,
      timestamp: new Date().toLocaleTimeString(),
      severity: 'high'
    }, ...prev].slice(0, 5));

    try {
      // Browser-level security events are logged on the exam session
      // (ExamSession.suspicious_activities + counters), not the ML frame stream.
      await api.post(`/sessions/${sessionId}/event/`, {
        type: EVENT_TYPE_MAP[type] || type.toLowerCase(),
        description: `${type} at ${new Date().toISOString()}`
      });
    } catch (err) {
      console.error("Failed to report high-priority security event.", err);
    }
  }, [sessionId]);

  const processCommand = useCallback((cmd) => {
    console.log(`FACULTY COMMAND RECEIVED: ${cmd}`);
    if (cmd === 'WARN') {
      toast.warn("SENTINEL OVERWATCH: Behavioral Warning Issued by Faculty.");
    } else if (cmd === 'PAUSE') {
      setIsPaused(true);
      triggerIronCurtain('FACULTY_PAUSED_SESSION');
    } else if (cmd === 'RESUME') {
      setIsPaused(false);
      setIsLocked(false);
      setLockReason(null);
      // Resync with the server clock, which excluded the paused interval.
      api.get(`/sessions/${sessionId}/`)
        .then(res => { if (typeof res.data.seconds_left === 'number') setTimeLeft(res.data.seconds_left); })
        .catch(() => {});
    } else if (cmd === 'TERMINATE') {
      // Close the session server-side so it cannot simply be re-entered.
      api.post(`/sessions/${sessionId}/submit/`, { finalize: true })
        .catch(() => {})
        .finally(() => {
          if (document.fullscreenElement && document.exitFullscreen) {
            document.exitFullscreen().catch(() => {});
          }
          navigate('/dashboard', { state: { error: 'Your session was terminated by a proctor.' } });
        });
    }
  }, [triggerIronCurtain, navigate, toast, sessionId]);

  const handleRiskUpdate = useCallback((data) => {
    setRiskData(data);
    // is_active === false means the server has no live proctoring engine for this
    // session (e.g. it restarted) -- frames are not being analysed.
    setCameraConnected(data.components?.is_active !== false);
    if (data.last_command && data.last_command !== 'NONE') {
      processCommand(data.last_command);
    }
  }, [processCommand]);

  const handleCameraError = useCallback((errMsg) => {
    setCameraConnected(false);
    console.error(errMsg);
    reportViolation('CAMERA_UNAVAILABLE');
  }, [reportViolation]);

  const handleBiometricComplete = useCallback(async () => {
    setIsVerified(true);
  }, []);

  // ─── Effects & Lifecycle ───
  useEffect(() => {
    const fetchSessionInfo = async () => {
      try {
        const res = await api.get(`/sessions/${sessionId}/`);
        if (res.data.status === 'completed' || res.data.is_submitted) {
          toast.info("This assessment has already been submitted.");
          navigate('/dashboard', { replace: true });
          return;
        }
        setSessionData(res.data);
        // Server-side countdown, so reloading the page cannot restart the clock
        setTimeLeft(typeof res.data.seconds_left === 'number' ? res.data.seconds_left : (res.data.time_remaining || 3600));
        if (res.data.is_paused) {
          // Reloaded while a proctor has the session paused: stay locked.
          setIsPaused(true);
          setIsLocked(true);
          setLockReason('FACULTY_PAUSED_SESSION');
        }
        
        const hasProblems = (res.data.problems && res.data.problems.length > 0) || !!res.data.problem;
        if (res.data.contest_type === 'mcq') {
          setActiveWorkspaceTab('quiz');
        } else if (res.data.contest_type === 'descriptive') {
          setActiveWorkspaceTab('essay');
        } else if (!hasProblems && res.data.mcqs?.length > 0) {
          // Hybrid exam without coding problems: open on the quiz instead of an empty editor
          setActiveWorkspaceTab('quiz');
        }
        
        // Load the problems list
        if (res.data.problems && res.data.problems.length > 0) {
          setProblemsList(res.data.problems);
          setActiveProblemId(res.data.problems[0].id);
        } else if (res.data.problem) {
          const singleProb = { id: res.data.problem.id, title: res.data.problem.title };
          setProblemsList([singleProb]);
          setActiveProblemId(singleProb.id);
        }
      } catch {
        toast.error("Session invalid or expired.");
        navigate('/dashboard');
      } finally {
        setIsLoading(false);
      }
    };
    fetchSessionInfo();
  }, [sessionId, navigate, toast]);

  // Load active problem details
  useEffect(() => {
    if (!activeProblemId) return;
    const fetchProblemDetails = async () => {
      try {
        const probRes = await api.get(`/problems/${activeProblemId}/`);
        setProblem(probRes.data);
      } catch {
        console.error("Failed to load problem details.");
      }
    };
    fetchProblemDetails();
  }, [activeProblemId]);

  const handleActivateArena = () => {
    if (document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen()
        .then(() => {
          setIsArenaActive(true);
        })
        .catch(() => {
          // Browser configuration fallback
          setIsArenaActive(true);
        });
    } else {
      setIsArenaActive(true);
    }
  };

  const executeFinalizeAttempt = useCallback(async () => {
    setIsConfirmModalOpen(false);
    try {
      await api.post(`/sessions/${sessionId}/submit/`, {
        finalize: true
      });
      toast.success("Exam submitted. Your answers have been saved.");
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
      setTimeout(() => {
        navigate('/dashboard');
      }, 1500);
    } catch (err) {
      toast.error("Failed to finalize session: " + (err.response?.data?.error || "Unknown error"));
    }
  }, [sessionId, toast, navigate]);

  const handleFinalizeAttempt = () => {
    setIsConfirmModalOpen(true);
  };

  // Countdown (pure state update; side effects live in the effect below)
  useEffect(() => {
    if (!isArenaActive || isPaused) return;
    const timer = setInterval(() => {
      setTimeLeft(prev => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [isArenaActive, isPaused]);

  // Auto-submit exactly once when time runs out
  const autoSubmittedRef = useRef(false);
  useEffect(() => {
    if (isArenaActive && timeLeft === 0 && !autoSubmittedRef.current) {
      autoSubmittedRef.current = true;
      console.log("Time expired. Triggering auto-submit...");
      executeFinalizeAttempt();
    }
  }, [isArenaActive, timeLeft, executeFinalizeAttempt]);

  useEffect(() => {
    if (!isArenaActive) return;
    const handleVisibilityChange = () => {
      if (document.hidden) {
        reportViolation('TAB_SWITCH');
      }
    };
    const handleBlur = () => {
      // Blur usually fires just before visibilitychange; wait briefly so a tab switch
      // is recorded once (as TAB_SWITCH) rather than twice.
      setTimeout(() => reportViolation('WINDOW_BLUR'), 300);
    };
    const handleFullscreenChange = () => {
      if (!document.fullscreenElement) {
        reportViolation('FULLSCREEN_EXIT');
      }
    };
    const handleCutCopyPaste = (e) => {
      e.preventDefault();
      toast.error("Cut, copy and paste are disabled during the exam.");
      reportViolation('CLIPBOARD_ACCESS');
    };
    window.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleBlur);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('copy', handleCutCopyPaste);
    document.addEventListener('cut', handleCutCopyPaste);
    document.addEventListener('paste', handleCutCopyPaste);
    return () => {
      window.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('copy', handleCutCopyPaste);
      document.removeEventListener('cut', handleCutCopyPaste);
      document.removeEventListener('paste', handleCutCopyPaste);
    };
  }, [isArenaActive, reportViolation, toast]);


  if (isLoading) {
    return <div className="min-h-screen bg-stone-50 pt-[20vh]"><PageLoader label="Opening your exam…" /></div>;
  }

  if (!isVerified) {
    return <PreFlightCheck sessionId={sessionId} onVerified={handleBiometricComplete} />;
  }

  const examTitle = sessionData?.contest_title || sessionData?.problem?.title || 'Exam';
  const lowTime = timeLeft <= 300;

  if (!isArenaActive) {
    return (
      <div className="min-h-screen bg-stone-50 px-4 py-16">
        <div className="mx-auto max-w-lg">
          <Brand className="mb-8 justify-center" />
          <Card className="px-7 py-7">
            <p className="flex items-center gap-1.5 text-[13px] font-medium text-green-800">
              <ShieldCheck size={15} aria-hidden="true" /> Identity confirmed
            </p>
            <h1 className="mt-2 font-serif text-2xl font-semibold text-stone-900">{examTitle}</h1>
            <p className="mt-1 text-sm text-stone-600">
              You have <span className="font-medium text-stone-900 tabular">{formatTime(timeLeft)}</span>. The timer starts when you press Start, and the exam opens in full screen.
            </p>
            <ul className="mt-6 space-y-2.5 border-t border-stone-200 pt-5 text-sm text-stone-700">
              <li className="flex gap-2.5"><span className="text-stone-400">1.</span>Stay in full screen until you submit.</li>
              <li className="flex gap-2.5"><span className="text-stone-400">2.</span>Keep your face in view. Your camera and microphone are monitored.</li>
              <li className="flex gap-2.5"><span className="text-stone-400">3.</span>Switching tabs, leaving full screen and copy-paste are recorded.</li>
              <li className="flex gap-2.5"><span className="text-stone-400">4.</span>Answers save as you go. When time runs out, the exam is submitted for you.</li>
            </ul>
            <Button size="lg" className="mt-7 w-full" onClick={handleActivateArena}>Start exam</Button>
          </Card>
        </div>
      </div>
    );
  }

  const hasCode = sessionData?.contest_type !== 'mcq' && sessionData?.contest_type !== 'descriptive';
  const workspaceTabs = [
    hasCode && { value: 'code', label: 'Coding' },
    sessionData?.contest_type === 'hybrid' && { value: 'quiz', label: 'Multiple choice' },
    sessionData?.contest_type === 'hybrid' && { value: 'essay', label: 'Written answer' },
  ].filter(Boolean);

  return (
    <div className="flex h-screen flex-col bg-stone-100">
      {riskData.risk >= 0.9 && (
        <div role="alert" className="flex items-center justify-center gap-2 bg-red-700 px-4 py-1.5 text-[13px] text-white">
          <AlertTriangle size={14} aria-hidden="true" />
          A proctor has been alerted: {riskData.violation?.replace(/_/g, ' ') || 'repeated unusual activity'}.
        </div>
      )}

      {/* Lock screen: tab switch or proctor pause */}
      {isLocked && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-stone-900/70 p-6 animate-fade-in">
          <Card className="w-full max-w-md px-7 py-7 shadow-xl">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-red-50 text-red-700">
              {isPaused ? <Lock size={20} aria-hidden="true" /> : <EyeOff size={20} aria-hidden="true" />}
            </div>
            <h2 className="mt-4 text-lg font-semibold text-stone-900">{isPaused ? 'Your exam is paused' : 'Come back to the exam'}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-stone-600">
              {isPaused
                ? 'A proctor paused your exam. Your timer is stopped. Please wait here; it will continue when they resume it.'
                : 'You left the exam window. This has been recorded. Switching tabs or windows is not allowed.'}
            </p>
            {lockReason && <p className="mt-4 rounded-md bg-stone-50 px-3 py-2 font-mono text-xs text-stone-500">{lockReason}</p>}
            {!isPaused && (
              <Button className="mt-6 w-full" onClick={() => { setIsLocked(false); setLockReason(null); }}>Return to the exam</Button>
            )}
          </Card>
        </div>
      )}

      <header className="relative z-20 flex h-14 shrink-0 items-center justify-between border-b border-stone-200 bg-white px-5">
        <div className="flex min-w-0 items-center gap-3">
          <Brand className="shrink-0 [&>div:last-child]:hidden sm:[&>div:last-child]:block" />
          <span className="h-5 w-px bg-stone-200" aria-hidden="true" />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-stone-900">{examTitle}</p>
            <p className="flex items-center gap-1.5 text-xs text-stone-500">
              <span className={cameraConnected ? 'h-1.5 w-1.5 rounded-full bg-green-600' : 'h-1.5 w-1.5 rounded-full bg-amber-500'} aria-hidden="true" />
              {cameraConnected ? 'Monitoring on' : 'Monitoring reconnecting'}
            </p>
          </div>
        </div>

        <div role="timer" aria-live="off" aria-label="Time left"
          className={cx('absolute left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-md border px-3 py-1.5',
            lowTime ? 'border-red-200 bg-red-50 text-red-800' : 'border-stone-200 bg-stone-50 text-stone-900')}>
          <Clock size={15} aria-hidden="true" className={lowTime ? '' : 'text-stone-500'} />
          <span className="font-mono text-base font-medium tabular">{formatTime(timeLeft)}</span>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" icon={Calculator} onClick={() => setIsCalcOpen(!isCalcOpen)}>Calculator</Button>
          <Button size="sm" onClick={handleFinalizeAttempt}>Submit exam</Button>
        </div>
      </header>

      {problemsList.length > 1 && (
        <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-stone-200 bg-white px-5 py-2">
          {problemsList.map((p, idx) => (
            <button key={p.id} type="button" onClick={() => setActiveProblemId(p.id)}
              className={cx('whitespace-nowrap rounded-md px-3 py-1.5 text-[13px] transition-colors',
                activeProblemId === p.id ? 'bg-stone-100 font-medium text-stone-900' : 'text-stone-600 hover:bg-stone-50')}>
              {idx + 1}. {p.title}
            </button>
          ))}
        </div>
      )}

      <main className="flex min-h-0 flex-1">
        {/* Left: problem and monitoring */}
        <aside className="flex w-[400px] shrink-0 flex-col overflow-y-auto border-r border-stone-200 bg-white">
          <div className="flex-1 px-6 py-6">
            {problem ? (
              <div className="space-y-5">
                <div>
                  <h2 className="font-serif text-xl font-semibold text-stone-900">{problem.title}</h2>
                  <p className="mt-1 text-[13px] capitalize text-stone-500">{problem.difficulty} · {problem.points} points</p>
                </div>
                <div className="whitespace-pre-wrap text-sm leading-relaxed text-stone-700">{problem.problem_statement || problem.description}</div>
                {problem.input_format && (
                  <section><h3 className="mb-1 text-[13px] font-semibold text-stone-900">Input</h3>
                    <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-stone-600">{problem.input_format}</p></section>
                )}
                {problem.output_format && (
                  <section><h3 className="mb-1 text-[13px] font-semibold text-stone-900">Output</h3>
                    <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-stone-600">{problem.output_format}</p></section>
                )}
                {problem.sample_input && (
                  <section><h3 className="mb-1 text-[13px] font-semibold text-stone-900">Sample input</h3>
                    <pre className="overflow-x-auto rounded-md bg-stone-50 p-3 font-mono text-xs text-stone-800">{problem.sample_input}</pre></section>
                )}
                {problem.sample_output && (
                  <section><h3 className="mb-1 text-[13px] font-semibold text-stone-900">Sample output</h3>
                    <pre className="overflow-x-auto rounded-md bg-stone-50 p-3 font-mono text-xs text-stone-800">{problem.sample_output}</pre></section>
                )}
              </div>
            ) : activeProblemId ? (
              <PageLoader label="Loading the problem…" />
            ) : (
              <div className="py-6">
                <h2 className="font-serif text-xl font-semibold text-stone-900">{examTitle}</h2>
                <p className="mt-2 text-sm text-stone-600">
                  {sessionData?.contest_type === 'mcq' || sessionData?.contest_type === 'descriptive'
                    ? 'Answer the questions on the right. Your answers save as you go.'
                    : 'No coding problem is assigned to this exam.'}
                </p>
              </div>
            )}
          </div>

          <div className="space-y-4 border-t border-stone-200 bg-stone-50 px-5 py-5">
            <WebcamWidget sessionId={sessionId} onRiskUpdate={handleRiskUpdate} onError={handleCameraError} />
            <SafeZoneHud riskScore={riskData.risk} violationType={riskData.violation} connected={cameraConnected} />
            <ExamAIBriefing riskData={riskData} connected={cameraConnected} />
            <div>
              <p className="mb-2 text-[13px] font-medium text-stone-700">Recorded events</p>
              {securityLogs.length === 0 ? (
                <p className="text-[13px] text-stone-500">None so far.</p>
              ) : (
                <ul className="max-h-40 space-y-1 overflow-y-auto">
                  {securityLogs.map((log) => (
                    <li key={log.id} className="flex items-center justify-between rounded border border-stone-200 bg-white px-2.5 py-1.5 text-xs">
                      <span className="capitalize text-stone-700">{String(log.type).replace(/_/g, ' ').toLowerCase()}</span>
                      <span className="text-stone-400 tabular">{log.timestamp}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </aside>

        {/* Right: workspace */}
        <div className="flex min-h-0 flex-1 flex-col p-5">
          {workspaceTabs.length > 1 && (
            <Segmented ariaLabel="Workspace" className="mb-4 self-start" value={activeWorkspaceTab}
              onChange={setActiveWorkspaceTab} options={workspaceTabs} />
          )}
          <div className="min-h-0 flex-1">
            {activeWorkspaceTab === 'code' && (activeProblemId ? (
              <CodeEditor sessionId={sessionId} problemId={activeProblemId} />
            ) : (
              <Card className="flex h-full min-h-[320px] items-center justify-center">
                <EmptyState title="No coding problems" description="This exam has no coding problems assigned." />
              </Card>
            ))}
            {activeWorkspaceTab === 'essay' && (
              <EssayWorkspace sessionId={sessionId} problemId={activeProblemId} descriptiveQuestions={sessionData?.descriptive_questions || []} />
            )}
            {activeWorkspaceTab === 'quiz' && <QuizWorkspace sessionId={sessionId} mcqs={sessionData?.mcqs || []} />}
          </div>
        </div>
      </main>

      {isCalcOpen && (
        <div className="fixed bottom-5 right-5 z-50 w-64 rounded-lg border border-stone-200 bg-white p-4 shadow-xl animate-fade-in">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[13px] font-medium text-stone-700">Calculator</span>
            <IconButton icon={X} size={14} label="Close calculator" onClick={() => setIsCalcOpen(false)} className="h-7 w-7" />
          </div>
          <div className="mb-3 min-h-[44px] overflow-x-auto rounded-md border border-stone-200 bg-stone-50 px-3 py-2 text-right font-mono text-lg text-stone-900 tabular">
            {calcExpression || '0'}
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {['C', '(', ')', '/', '7', '8', '9', '*', '4', '5', '6', '-', '1', '2', '3', '+', '0', '.', '←', '='].map((char) => {
              const handleBtnClick = () => {
                if (char === 'C') {
                  setCalcExpression('');
                } else if (char === '=') {
                  try {
                    const sanitized = calcExpression.replace(/[^0-9+\-*/().]/g, '');
                    const result = Function(`"use strict"; return (${sanitized})`)();
                    setCalcExpression(String(result));
                  } catch {
                    setCalcExpression('Error');
                  }
                } else if (char === '←') {
                  setCalcExpression((prev) => prev.slice(0, -1));
                } else {
                  setCalcExpression((prev) => (prev === 'Error' ? char : prev + char));
                }
              };
              return (
                <button key={char} type="button" onClick={handleBtnClick}
                  aria-label={char === '←' ? 'Backspace' : char === 'C' ? 'Clear' : char}
                  className={cx('h-9 rounded-md text-sm font-medium transition-colors',
                    char === '=' ? 'bg-accent-700 text-white hover:bg-accent-800'
                      : ['/', '*', '-', '+', 'C', '(', ')', '←'].includes(char) ? 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                        : 'border border-stone-200 bg-white text-stone-900 hover:bg-stone-50')}>
                  {char}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={isConfirmModalOpen}
        title="Submit your exam?"
        message="You won't be able to change your answers after this. Monitoring stops when you submit."
        confirmText="Submit exam"
        cancelText="Keep working"
        onConfirm={executeFinalizeAttempt}
        onCancel={() => setIsConfirmModalOpen(false)}
      />
    </div>
  );
}
