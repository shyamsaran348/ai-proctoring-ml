import React, { useState, useEffect } from 'react';
import { 
  ShieldCheck, 
  Wifi, 
  Camera, 
  Mic, 
  AlertCircle, 
  CheckCircle, 
  ChevronRight,
  Info,
  FileCheck
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import api from '../../services/api';
import BiometricOnboarding from './BiometricOnboarding';
import MonitoringConsent from './MonitoringConsent';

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
      setError("Multiple displays connected. Please disconnect external monitors before starting the examination.");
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
      setError("Hardware access denied. Please enable camera and microphone permissions.");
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

  return (
    <div className="fixed inset-0 bg-slate-900 flex items-center justify-center p-4 z-50 overflow-y-auto">
      <div className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full overflow-hidden flex flex-col md:flex-row min-h-[500px]">
        {/* Progress Sidebar */}
        <div className="bg-indigo-600 p-8 md:w-1/3 text-white flex flex-col">
          <div className="mb-auto">
            <ShieldCheck size={40} className="mb-6 opacity-90" />
            <h2 className="text-2xl font-bold mb-8">System Readiness</h2>
            
            <div className="space-y-6">
              {[
                { label: 'Consent', icon: <FileCheck size={18} />, step: 0 },
                { label: 'Connectivity', icon: <Wifi size={18} />, step: 1 },
                { label: 'Hardware', icon: <Camera size={18} />, step: 2 },
                { label: 'Exam Rules', icon: <Info size={18} />, step: 3 },
                { label: 'Identity', icon: <Camera size={18} />, step: 4 },
              ].map((item, idx) => (
                <div 
                  key={idx} 
                  className={`flex items-center gap-3 transition-opacity ${currentStep >= item.step ? 'opacity-100' : 'opacity-40'}`}
                >
                  <div className={`p-2 rounded-lg ${currentStep === item.step ? 'bg-white text-indigo-600' : 'bg-indigo-500/30'}`}>
                    {item.icon}
                  </div>
                  <span className="text-sm font-semibold tracking-wide uppercase">{item.label}</span>
                  {currentStep > item.step && <CheckCircle size={16} className="ml-auto text-emerald-400" />}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Content Area */}
        <div className="p-10 flex-1 flex flex-col">
          {currentStep === 1 && (
            <div className="flex-1 animate-in fade-in slide-in-from-bottom-4 duration-500">
              <h3 className="text-2xl font-black text-slate-900 mb-4">Checking Connection</h3>
              <p className="text-slate-500 mb-8 font-medium italic">Checking your connection to the proctoring server...</p>
              
              <div className="bg-slate-50 p-6 rounded-2xl border border-slate-100 mb-8">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className={`p-3 rounded-xl ${checks.network.status === 'success' ? 'bg-emerald-100 text-emerald-700' : 'bg-indigo-100 text-indigo-700'}`}>
                      <Wifi size={24} />
                    </div>
                    <div>
                      <h4 className="font-bold text-slate-800">Server Latency</h4>
                      <p className="text-sm text-slate-500">{checks.network.status === 'loading' ? 'Measuring...' : checks.network.latency ? `${checks.network.latency}ms` : 'Ready'}</p>
                    </div>
                  </div>
                  {checks.network.status === 'success' && <CheckCircle className="text-emerald-500" />}
                </div>
              </div>

              {checks.network.status === 'error' && (
                <div className="mb-4 p-4 bg-red-50 text-red-700 border border-red-100 rounded-xl flex items-center justify-between gap-3 text-sm font-bold">
                  <span className="flex items-center gap-2"><AlertCircle size={18} /> Cannot reach the proctoring server.</span>
                  <button onClick={runNetworkCheck} className="px-3 py-1.5 bg-white border border-red-200 rounded-lg text-xs uppercase tracking-wider hover:bg-red-100">Retry</button>
                </div>
              )}

              <button
                onClick={() => setCurrentStep(2)}
                disabled={checks.network.status !== 'success'}
                className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-bold flex items-center justify-center gap-2 hover:bg-indigo-700 transition-all disabled:opacity-50 mt-auto shadow-lg shadow-indigo-100"
              >
                Check Camera & Microphone <ChevronRight size={20} />
              </button>
            </div>
          )}

          {currentStep === 2 && (
            <div className="flex-1 animate-in fade-in slide-in-from-right-4 duration-500">
              <h3 className="text-2xl font-black text-slate-900 mb-4">Camera & Microphone</h3>
              <p className="text-slate-500 mb-8 font-medium">Make sure your camera and microphone are working.</p>
              
              <div className="space-y-4 mb-8">
                <div className="flex items-center justify-between p-4 bg-slate-50 rounded-xl border border-slate-100">
                  <div className="flex items-center gap-3">
                    <Camera size={20} className="text-slate-600" />
                    <span className="font-bold text-slate-800">Primary Camera</span>
                  </div>
                  {checks.camera.status === 'success' ? <CheckCircle className="text-emerald-500" /> : <div className="w-5 h-5 border-2 border-slate-300 border-t-indigo-600 rounded-full animate-spin"></div>}
                </div>
                <div className="flex items-center justify-between p-4 bg-slate-50 rounded-xl border border-slate-100">
                  <div className="flex items-center gap-3">
                    <Mic size={20} className="text-slate-600" />
                    <span className="font-bold text-slate-800">Microphone</span>
                  </div>
                  {checks.mic.status === 'success' ? <CheckCircle className="text-emerald-500" /> : <div className="w-5 h-5 border-2 border-slate-300 border-t-indigo-600 rounded-full animate-spin"></div>}
                </div>
                <div className="flex items-center justify-between p-4 bg-slate-50 rounded-xl border border-slate-100">
                  <div className="flex items-center gap-3">
                    <ShieldCheck size={20} className="text-slate-600" />
                    <span className="font-bold text-slate-800">Display Check (Single Monitor)</span>
                  </div>
                  {checks.screen.status === 'success' ? <CheckCircle className="text-emerald-500" /> : checks.screen.status === 'error' ? <AlertCircle className="text-red-500" /> : <div className="w-5 h-5 border-2 border-slate-300 border-t-indigo-600 rounded-full animate-spin"></div>}
                </div>
              </div>

              {error && (
                <div className="mb-6 p-4 bg-red-50 text-red-700 border border-red-100 rounded-xl flex items-center gap-3 text-sm font-bold">
                  <AlertCircle size={18} /> {error}
                </div>
              )}

              <div className="flex gap-4 mt-auto">
                <button 
                  onClick={runHardwareCheck}
                  className="flex-1 py-4 bg-slate-100 text-slate-700 rounded-2xl font-bold hover:bg-slate-200 transition-all"
                >
                  Retry Access
                </button>
                <button 
                  onClick={() => setCurrentStep(3)}
                  disabled={checks.camera.status !== 'success' || checks.screen.status !== 'success'}
                  className="flex-[2] py-4 bg-indigo-600 text-white rounded-2xl font-bold flex items-center justify-center gap-2 hover:bg-indigo-700 transition-all shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Continue to Exam Rules <ChevronRight size={20} />
                </button>
              </div>
            </div>
          )}

          {currentStep === 3 && (
            <div className="flex-1 animate-in fade-in zoom-in-95 duration-500">
              <h3 className="text-2xl font-black text-slate-900 mb-6">Exam Rules</h3>
              
              <div className="bg-indigo-50 p-6 rounded-2xl border border-indigo-100 mb-8">
                <ul className="space-y-4">
                  {[
                    "Remain within the camera's field of view at all times.",
                    "No unauthorized personnel or devices allowed.",
                    "Keep your eyes focused on the primary display.",
                    "The assessment environment is monitored by AI."
                  ].map((rule, i) => (
                    <li key={i} className="flex gap-3 text-sm font-medium text-slate-700">
                      <div className="w-5 h-5 bg-indigo-200 rounded-full flex-shrink-0 flex items-center justify-center text-[10px] text-indigo-700 font-black">{i+1}</div>
                      {rule}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex items-start gap-3 mb-8 bg-slate-50 p-4 rounded-xl">
                <input type="checkbox" id="agree" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer" />
                <label htmlFor="agree" className="text-xs font-bold text-slate-600 leading-tight cursor-pointer">
                  I have read the exam rules and will follow them.
                </label>
              </div>

              <button 
                onClick={() => setCurrentStep(4)}
                disabled={!agreed}
                className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-bold flex items-center justify-center gap-2 hover:bg-indigo-700 transition-all shadow-lg mt-auto disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Verify My Identity <ChevronRight size={20} />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
