import React, { useState } from 'react';
import { Camera, Mic, MousePointerClick, Users, Bot, Archive, AlertCircle, ChevronRight } from 'lucide-react';

// Shown before the exam asks for camera or microphone access. Each statement here must
// match what the app actually does; update it whenever the data collected changes.
const SECTIONS = [
  {
    icon: Camera,
    title: 'Camera',
    body: 'About every 1.5 seconds a camera frame is sent to the exam server and checked by AI models for your face, head movement, eye direction and other people in view. Frames are not kept, with two exceptions: a photo of your face taken at the identity check, and a frame saved when the system flags high risk (at most one every 30 seconds).',
  },
  {
    icon: Mic,
    title: 'Microphone',
    body: 'Only the loudness level is sent. No audio is recorded or stored.',
  },
  {
    icon: MousePointerClick,
    title: 'Activity',
    body: 'Switching tabs or windows, leaving full screen, cut, copy or paste attempts, and losing camera access are logged with the session.',
  },
  {
    icon: Bot,
    title: 'Automated decisions',
    body: 'The AI produces a risk score for your session. If high risk continues, your exam can be ended automatically. Faculty can also warn you, pause your exam or end it.',
  },
  {
    icon: Users,
    title: 'Who can see it',
    body: 'Faculty accounts on this exam system can see your photos, flagged frames, risk scores and activity log.',
  },
  {
    icon: Archive,
    title: 'How long it is kept',
    body: 'Data is stored on the exam server and is not deleted automatically. Ask your instructor how long your institution keeps it.',
  },
];

export default function MonitoringConsent({ onAccept, onDecline, saving, error }) {
  const [checked, setChecked] = useState(false);

  return (
    // Centre inside a min-h-full wrapper: centring the scroll container itself would cut
    // off the top of the card on short screens.
    <div className="fixed inset-0 bg-slate-900 z-50 overflow-y-auto">
      <div className="min-h-full flex items-center justify-center p-4 sm:p-8">
      <div className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full p-8 sm:p-10">
        <h2 className="text-2xl font-black text-slate-900">Before you start: exam monitoring</h2>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          This exam is proctored. Read what is collected while you take it. Your camera and microphone
          stay off until you agree.
        </p>

        <ul className="mt-6 space-y-4">
          {SECTIONS.map(({ icon, title, body }) => {
            const Icon = icon;
            return (
            <li key={title} className="flex gap-4">
              <div className="shrink-0 w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <Icon size={20} aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">{title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{body}</p>
              </div>
            </li>
            );
          })}
        </ul>

        <div className="mt-8 flex items-start gap-3 bg-slate-50 p-4 rounded-xl">
          <input
            type="checkbox"
            id="monitoring-consent"
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
            className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
          />
          <label htmlFor="monitoring-consent" className="text-sm font-semibold text-slate-700 leading-snug cursor-pointer">
            I have read this and agree to be monitored as described for this exam.
          </label>
        </div>

        {error && (
          <div role="alert" className="mt-4 p-4 bg-red-50 text-red-700 border border-red-100 rounded-xl flex items-center gap-3 text-sm font-bold">
            <AlertCircle size={18} aria-hidden="true" /> {error}
          </div>
        )}

        <div className="mt-6 flex flex-col-reverse sm:flex-row gap-3">
          <button
            type="button"
            onClick={onDecline}
            className="sm:flex-1 py-4 rounded-2xl font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors"
          >
            I don't agree
          </button>
          <button
            type="button"
            onClick={onAccept}
            disabled={!checked || saving}
            className="sm:flex-[2] py-4 bg-indigo-600 text-white rounded-2xl font-bold flex items-center justify-center gap-2 hover:bg-indigo-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving ? 'Saving...' : <>Agree and Continue <ChevronRight size={20} aria-hidden="true" /></>}
          </button>
        </div>
        <p className="mt-4 text-xs text-slate-500 text-center">
          If you don't agree, you won't start this exam. Contact your instructor to ask about other arrangements.
        </p>
      </div>
      </div>
    </div>
  );
}
