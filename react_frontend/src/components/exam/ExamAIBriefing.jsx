import React from 'react';
import { Shield, Eye, User, Cpu, AlertCircle } from 'lucide-react';

export default function ExamAIBriefing({ riskData, connected }) {
  const { risk, violation, components } = riskData;

  const getStatusColor = (val) => {
    if (val > 0.7) return 'text-rose-400 bg-rose-500/5 border-rose-500/20';
    if (val > 0.4) return 'text-amber-400 bg-amber-500/5 border-amber-500/20';
    return 'text-emerald-400 bg-emerald-500/5 border-emerald-500/20';
  };

  return (
    <div className="glass-card rounded-xl p-5 mt-4">
      <div className="flex items-center justify-between mb-5">
        <h3 className="text-xs font-semibold text-slate-200 uppercase tracking-wider flex items-center gap-2">
          <Cpu size={16} className="text-indigo-400" /> 
          Proctoring Telemetry
        </h3>
        <div className={`px-2 py-0.5 rounded text-[9px] font-mono uppercase border ${connected ? 'text-emerald-400 bg-emerald-500/5 border-emerald-500/20' : 'text-rose-400 bg-rose-500/5 border-rose-500/20'}`}>
          {connected ? 'Syncing Live' : 'Link Offline'}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {/* Face Detection */}
        <div className={`p-3 rounded-lg border transition-all ${getStatusColor(components?.face_score || 0)}`}>
          <div className="flex items-center gap-2 mb-1">
            <User size={13} className="opacity-80" />
            <span className="text-[9px] font-mono uppercase tracking-tight opacity-70">Identity Lock</span>
          </div>
          <div className="text-sm font-semibold">{(components?.face_score || 0) > 0.5 ? 'DETECTED' : 'UNSTABLE'}</div>
        </div>

        {/* Gaze Analysis */}
        <div className={`p-3 rounded-lg border transition-all ${getStatusColor(components?.gaze_score || 0)}`}>
          <div className="flex items-center gap-2 mb-1">
            <Eye size={13} className="opacity-80" />
            <span className="text-[9px] font-mono uppercase tracking-tight opacity-70">Ocular Focus</span>
          </div>
          <div className="text-sm font-semibold">{(components?.gaze_score || 0) < 0.3 ? 'CENTERED' : 'DIVERTED'}</div>
        </div>
      </div>

      {violation && (
        <div className="mt-5 p-3 bg-rose-950/20 border border-rose-500/30 text-rose-400 rounded-lg">
          <div className="flex items-center gap-2.5">
            <AlertCircle size={16} />
            <div>
              <div className="text-[9px] font-mono uppercase opacity-75 leading-none mb-0.5">Policy Deviation Registered</div>
              <div className="font-semibold text-xs uppercase leading-tight">{violation.replace(/_/g, ' ')}</div>
            </div>
          </div>
        </div>
      )}

      {!violation && risk > 0.1 && (
        <div className="mt-5 flex items-center gap-2 p-3 bg-slate-900/30 rounded-lg border border-slate-800/80">
          <div className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping"></div>
          <p className="text-[9px] font-mono text-slate-400 uppercase tracking-wider">
            Risk potential: <span className="text-slate-200 font-semibold">{(risk * 100).toFixed(0)}%</span>
          </p>
        </div>
      )}
    </div>
  );
}
