import React, { useState, useEffect } from 'react';
import { Wifi, Camera, Mic, AlertCircle, CheckCircle, ChevronRight, Monitor } from 'lucide-react';
import { Alert, Button, Checkbox, Spinner } from '../ui';
import StepFrame from './StepFrame';
import { useNavigate } from 'react-router-dom';
import api from '../../services/api';
import BiometricOnboarding from './BiometricOnboarding';
import MonitoringConsent from './MonitoringConsent';

function StatusIcon({ status }) {
  return (status === 'success'
    ? <CheckCircle size={18} className="text-green-700" aria-label="Working" />
    : status === 'error' ? <AlertCircle size={18} className="text-red-700" aria-label="Problem" />
      : <Spinner size={16} />);
}

function CheckRow({ icon, label, detail, status }) {
  const Icon = icon;
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <Icon size={18} className="shrink-0 text-stone-500" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-stone-900">{label}</p>
        {detail && <p className="text-[13px] text-stone-500">{detail}</p>}
      </div>
      <StatusIcon status={status} />
    </li>
  );
}


export default function PreFlightCheck({ sessionId, onVerified }) {
  // 0: Consent (before any camera access), 1: Connectivity, 2: Hardware, 3: Rules, 4: Identity
  const [currentStep, setCurrentStep] = useState(0);
  const [checks, setChecks] = useState({
    network: { status: 'idle', latency: null },
    camera: { status: 'idle' },
    mic: { status: 'idle' },
    screen: { status: 'idle' },
    fullscreen: { status: 'idle' }
  });
  const [error, setError] = useState(null);
  const [agreed, setAgreed] = useState(false);
  const [consentSaving, setConsentSaving] = useState(false);
  const [consentError, setConsentError] = useState(null);
  const navigate = useNavigate();

  const acceptConsent = async () => {
    setConsentSaving(true);
    setConsentError(null);
    try {
      await api.post(`/sessions/${sessionId}/consent/`, { agree: true });
      setCurrentStep(1);
    } catch (err) {
      setConsentError(err.response?.data?.error || 'Could not record your consent. Check your connection and try again.');
    } finally {
      setConsentSaving(false);
    }
  };

  // Step 1: Network Check
  useEffect(() => {
    if (currentStep === 1) {
      runNetworkCheck();
    } else if (currentStep === 2) {
      runHardwareCheck();
    }
  }, [currentStep]);

  const runNetworkCheck = async () => {
    setChecks(prev => ({ ...prev, network: { ...prev.network, status: 'loading' } }));
    const startTime = Date.now();
    try {
      // Small ping to check latency (fetch only rejects on network failure, so check status too)
      const res = await fetch('/api/health-check/', { method: 'GET', credentials: 'include', cache: 'no-store' });
      if (!res.ok) throw new Error(`Health check failed with status ${res.status}`);
      const latency = Date.now() - startTime;
      setChecks(prev => ({ 
        ...prev, 
        network: { status: 'success', latency } 
      }));
    } catch {
      setChecks(prev => ({ ...prev, network: { ...prev.network, status: 'error' } }));
    }
  };

  // Step 2: Hardware Check
  const runHardwareCheck = async () => {
    setError(null);
    setChecks(prev => ({ 
      ...prev, 
      camera: { status: 'loading' },
      mic: { status: 'loading' },
      screen: { status: 'loading' }
    }));
    
    // Multiple displays: `screen.isExtended` (Window Management API, Chromium) is the only
    // reliable signal. A width threshold would wrongly reject single 4K / ultrawide monitors.
    const hasMultipleDisplays = window.screen?.isExtended === true;
    if (hasMultipleDisplays) {
      setChecks(prev => ({ 
        ...prev, 
        camera: { status: 'error' },
        mic: { status: 'error' },
        screen: { status: 'error' }
      }));
      setError("More than one display is connected. Disconnect external monitors, then check again.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      stream.getTracks().forEach(track => track.stop());
      setChecks(prev => ({ 
        ...prev, 
        camera: { status: 'success' },
        mic: { status: 'success' },
        screen: { status: 'success' }
      }));
    } catch {
      setChecks(prev => ({ 
        ...prev, 
        camera: { status: 'error' },
        mic: { status: 'error' },
        screen: { status: 'error' }
      }));
      setError("The browser blocked the camera or microphone. Allow access in the address bar, then check again.");
    }
  };

  if (currentStep === 0) {
    return (
      <MonitoringConsent
        onAccept={acceptConsent}
        onDecline={() => navigate('/dashboard')}
        saving={consentSaving}
        error={consentError}
      />
    );
  }

  if (currentStep === 4) {
    return <BiometricOnboarding sessionId={sessionId} onVerified={onVerified} />;
  }

  if (currentStep === 1) {
    const n = checks.network;
    return (
      <StepFrame step={1} title="Checking your connection" description="Your camera frames are sent to the exam server, so a steady connection matters.">
        <ul className="rounded-md border border-stone-200">
          <CheckRow icon={Wifi} label="Exam server" status={n.status}
            detail={n.status === 'loading' ? 'Measuring…' : n.status === 'error' ? 'Not reachable' : n.latency ? `Responded in ${n.latency} ms` : null} />
        </ul>
        {n.status === 'error' && (
          <Alert icon={AlertCircle} className="mt-4" action={<Button variant="secondary" size="sm" onClick={runNetworkCheck}>Try again</Button>}>
            The exam server could not be reached. Check your internet connection.
          </Alert>
        )}
        <Button size="lg" className="mt-6 w-full" iconRight={ChevronRight} disabled={n.status !== 'success'} onClick={() => setCurrentStep(2)}>
          Continue
        </Button>
      </StepFrame>
    );
  }

  if (currentStep === 2) {
    return (
      <StepFrame step={2} title="Camera and microphone" description="Your browser will ask for permission. Allow both, then continue.">
        <ul className="divide-y divide-stone-100 rounded-md border border-stone-200">
          <CheckRow icon={Camera} label="Camera" status={checks.camera.status} />
          <CheckRow icon={Mic} label="Microphone" status={checks.mic.status} />
          <CheckRow icon={Monitor} label="Single display" detail="External monitors must be disconnected" status={checks.screen.status} />
        </ul>
        {error && <Alert icon={AlertCircle} className="mt-4">{error}</Alert>}
        <div className="mt-6 flex gap-3">
          <Button variant="secondary" size="lg" onClick={runHardwareCheck}>Check again</Button>
          <Button size="lg" className="flex-1" iconRight={ChevronRight}
            disabled={checks.camera.status !== 'success' || checks.screen.status !== 'success'} onClick={() => setCurrentStep(3)}>
            Continue
          </Button>
        </div>
      </StepFrame>
    );
  }

  return (
    <StepFrame step={3} title="Exam rules" description="Please read these before you continue.">
      <ol className="space-y-3 text-sm text-stone-700">
        {[
          'Stay in view of your camera for the whole exam.',
          'No other people, phones or notes in the room unless your instructor allows them.',
          'Keep your eyes on this screen. Looking away often is flagged.',
          'Monitoring is automatic. Your instructor can see flagged moments, and sustained high-risk behaviour can end the exam.',
        ].map((rule, i) => (
          <li key={i} className="flex gap-3"><span className="w-4 shrink-0 text-stone-400 tabular">{i + 1}.</span>{rule}</li>
        ))}
      </ol>
      <div className="mt-6 border-t border-stone-200 pt-5">
        <Checkbox checked={agreed} onChange={(e) => setAgreed(e.target.checked)} label="I have read the rules and will follow them." />
      </div>
      <Button size="lg" className="mt-6 w-full" iconRight={ChevronRight} disabled={!agreed} onClick={() => setCurrentStep(4)}>
        Confirm my identity
      </Button>
    </StepFrame>
  );
}
