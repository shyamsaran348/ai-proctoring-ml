import React, { useState } from 'react';
import { Camera, Mic, MousePointerClick, Users, Bot, Archive, AlertCircle, ChevronRight } from 'lucide-react';
import { Alert, Button, Checkbox } from '../ui';
import StepFrame from './StepFrame';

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
    <StepFrame step={0} wide title="Before you start: exam monitoring"
      description="This exam is proctored. Here is what is collected while you take it. Your camera and microphone stay off until you agree.">
      <dl className="divide-y divide-stone-100 rounded-md border border-stone-200">
        {SECTIONS.map((section) => {
          const Icon = section.icon;
          return (
            <div key={section.title} className="flex gap-3.5 px-4 py-3.5">
              <Icon size={18} className="mt-0.5 shrink-0 text-stone-500" aria-hidden="true" />
              <div>
                <dt className="text-sm font-medium text-stone-900">{section.title}</dt>
                <dd className="mt-0.5 text-[13px] leading-relaxed text-stone-600">{section.body}</dd>
              </div>
            </div>
          );
        })}
      </dl>

      <div className="mt-6">
        <Checkbox id="monitoring-consent" checked={checked} onChange={(e) => setChecked(e.target.checked)}
          label="I have read this and agree to be monitored as described for this exam." />
      </div>

      {error && <Alert icon={AlertCircle} className="mt-4">{error}</Alert>}

      <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button variant="secondary" size="lg" onClick={onDecline}>I don't agree</Button>
        <Button size="lg" iconRight={ChevronRight} onClick={onAccept} disabled={!checked} loading={saving}>
          {saving ? 'Saving…' : 'Agree and continue'}
        </Button>
      </div>
      <p className="mt-4 text-xs text-stone-500">
        If you don't agree, you won't start this exam. Contact your instructor to ask about other arrangements.
      </p>
    </StepFrame>
  );
}
