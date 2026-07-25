import React, { useEffect, useState, useRef } from 'react';
import { ShieldCheck, OctagonAlert, ShieldAlert, Zap } from 'lucide-react';

export default function SafeZoneHud({ riskScore, violationType, connected }) {
  const [hudState, setHudState] = useState({ class: 'risk-safe', text: 'Safe Zone Active', Icon: ShieldCheck });
  const [hint, setHint] = useState('');
  const prevRisk = useRef(riskScore);
  const [isRecovering, setIsRecovering] = useState(false);
  
  // A secondary piece of state that tracks live unacknowledged faculty warnings
  const [facultyWarning, setFacultyWarning] = useState(null);

  useEffect(() => {
    if (!connected) {
       setHudState({ class: 'bg-gray-100 text-gray-500 border-gray-200', text: 'Camera Offline', Icon: ShieldAlert });
       setHint('Sentinel Link Disconnected. Please check your camera.');
       return;
    }
    
    // Recovery Detection (Risk trending down)
    if (riskScore < prevRisk.current && riskScore > 0.1) {
       setIsRecovering(true);
       setTimeout(() => setIsRecovering(false), 1000);
    }
    prevRisk.current = riskScore;

    // Hint Logic based on detailed violation types
    let currentHint = '';
    if (riskScore >= 0.3) {
        switch(violationType) {
            case 'FACE_NOT_DETECTED': currentHint = 'Ensure your full face is visible to the camera.'; break;
            case 'IDENTITY_MISMATCH': currentHint = 'Face identity does not match reference. Remove masks/glasses.'; break;
            case 'LOOKING_AWAY': currentHint = 'Please look directly at the exam screen.'; break;
            case 'OFFSCREEN_GAZE': currentHint = 'Multiple eye-tracking deviations detected. Focus on the screen.'; break;
            case 'BEYOND_SCREEN_BOUNDARY': currentHint = 'You are moving outside the safe zone. Please re-center.'; break;
            case 'MULTIPLE_FACES_DETECTED': currentHint = 'Ensure you are the only person in the camera frame.'; break;
            case 'SOPHISTICATED_AUDIO_ANOMALY': currentHint = 'High background noise detected. Maintain silence.'; break;
            default: currentHint = 'System detecting unusual patterns. Please stay focused.';
        }
    }
    setHint(currentHint);

    if (riskScore >= 0.7) {
      setHudState({ class: 'risk-danger', text: violationType?.replace(/_/g, ' ') || 'Critical Anomaly', Icon: OctagonAlert });
    } else if (riskScore >= 0.3) {
      setHudState({ class: 'risk-warning', text: 'Warning: Policy Deviation', Icon: ShieldAlert });
    } else {
      setHudState({ class: 'risk-safe', text: 'Safe Zone Active', Icon: ShieldCheck });
    }
  }, [riskScore, violationType, connected]);

  const { class: hudClass, text, Icon } = hudState;

  return (
    <div className="flex flex-col gap-3 w-full">
        <div className={`flex items-center justify-between px-5 py-4 rounded-xl border ${hudClass} transition-all duration-300 shadow-sm relative overflow-hidden backdrop-blur-sm group`}>
           {/* Subtle Background Overlay */}
           <div className="absolute inset-0 bg-gradient-to-r from-slate-900/10 to-transparent opacity-10"></div>
           
           {/* Recovery Pulse */}
           {isRecovering && (
              <div className="absolute inset-0 bg-emerald-500/5 animate-pulse pointer-events-none"></div>
           )}
 
           <div className="flex items-center space-x-4 z-10 w-full">
              <div className="relative">
                <div className={`p-2 bg-slate-900/40 rounded-lg border border-current/10 transition-transform duration-300 ${riskScore >= 0.7 ? 'scale-105' : ''}`}>
                    <Icon size={20} className={riskScore >= 0.7 ? 'text-rose-400' : ''} />
                </div>
                {isRecovering && (
                   <div className="absolute -top-1 -right-1 bg-emerald-500 text-white p-0.5 rounded-full animate-bounce shadow">
                      <Zap size={8} fill="currentColor" />
                   </div>
                )}
              </div>
 
              <div className="flex-1">
                 <h3 className="font-semibold text-sm leading-tight tracking-wide text-slate-100 uppercase">{text}</h3>
                 
                 {hint && riskScore >= 0.3 ? (
                   <p className="text-xs font-medium mt-0.5 text-amber-400 opacity-90 animate-pulse flex items-center gap-1.5">
                     <span className="w-1 h-1 rounded-full bg-amber-400"></span>
                     {hint}
                   </p>
                 ) : (
                   <div className="flex items-center gap-2.5 mt-0.5">
                      <p className="text-[10px] font-mono tracking-wider opacity-60">
                         {connected ? `Telemetry Risk: ${(riskScore * 100).toFixed(0)}%` : 'Link Initializing...'}
                      </p>
                      <div className="flex items-center gap-1 opacity-50">
                         <div className={`w-1 h-1 rounded-full ${connected ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'}`}></div>
                         <span className="text-[9px] font-mono tracking-tight">TBIE Engine 7-Signals</span>
                      </div>
                   </div>
                 )}
              </div>
 
              {/* Dynamic Status Bars */}
              <div className="flex space-x-1 opacity-80 ml-4">
                 <div className={`w-1.5 h-4 rounded transition-all duration-300 ${riskScore < 0.3 && connected ? 'bg-emerald-500 h-6' : 'bg-slate-800 opacity-30'}`}></div>
                 <div className={`w-1.5 h-4 rounded transition-all duration-300 ${riskScore >= 0.3 && riskScore < 0.7 && connected ? 'bg-amber-500 h-6 animate-pulse' : 'bg-slate-800 opacity-30'}`}></div>
                 <div className={`w-1.5 h-4 rounded transition-all duration-300 ${riskScore >= 0.7 && connected ? 'bg-rose-500 h-6 animate-pulse' : 'bg-slate-800 opacity-30'}`}></div>
              </div>
           </div>
        </div>

        {/* Faculty Warning Flash Message */}
        {facultyWarning && (
          <div className="bg-red-600 animate-pulse rounded-xl p-4 text-white font-bold flex flex-col shadow-2xl relative overflow-hidden">
              <div className="absolute top-0 right-0 p-2 opacity-50"><OctagonAlert size={48} /></div>
              <span className="uppercase text-red-200 text-xs tracking-widest mb-1 z-10">Live Faculty Intervention</span>
              <span className="text-lg z-10 mb-4">{facultyWarning}</span>
              <button 
                 onClick={() => setFacultyWarning(null)}
                 className="bg-white/20 hover:bg-white/30 text-white rounded-lg px-4 py-2 mt-auto w-fit transition-colors z-10 font-bold tracking-wide shadow-md"
              >
                 I Understand - Resume Exam
              </button>
          </div>
        )}
    </div>
  );
}
