import React from 'react';
import { ShieldCheck, ShieldAlert, OctagonAlert, VideoOff } from 'lucide-react';
import { cx } from '../ui/format';

const HINTS = {
  FACE_NOT_DETECTED: 'Make sure your whole face is visible to the camera.',
  IDENTITY_MISMATCH: 'Your face does not match your registered photo. Remove anything covering it.',
  LOOKING_AWAY: 'Look at the exam screen.',
  OFFSCREEN_GAZE: 'Your eyes have left the screen several times. Keep your focus on the exam.',
  BEYOND_SCREEN_BOUNDARY: 'You are moving out of the camera view. Sit back in the centre.',
  MULTIPLE_FACES_DETECTED: 'Only you should be in the camera view.',
  SOPHISTICATED_AUDIO_ANOMALY: 'There is a lot of background noise. Keep the room quiet.',
};

// The student's one-line status: all clear, a warning with what to fix, or a serious flag.
export default function SafeZoneHud({ riskScore, violationType, connected }) {
  let tone;
  let title;
  let hint = null;
  let Icon;
  if (!connected) {
    tone = 'neutral'; title = 'Camera not connected'; Icon = VideoOff;
    hint = 'Check that your camera is plugged in and allowed in the browser.';
  } else if (riskScore >= 0.7) {
    tone = 'danger'; Icon = OctagonAlert;
    title = violationType ? violationType.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) : 'Serious issue detected';
    hint = HINTS[violationType] || 'Unusual activity is being recorded. Stay focused on the exam.';
  } else if (riskScore >= 0.3) {
    tone = 'warning'; Icon = ShieldAlert; title = 'Unusual activity';
    hint = HINTS[violationType] || 'Unusual activity is being recorded. Stay focused on the exam.';
  } else {
    tone = 'success'; Icon = ShieldCheck; title = 'All clear';
  }

  const tones = {
    neutral: 'border-stone-200 bg-white text-stone-700',
    success: 'border-green-200 bg-green-50 text-green-900',
    warning: 'border-amber-200 bg-amber-50 text-amber-900',
    danger: 'border-red-200 bg-red-50 text-red-900',
  };

  return (
    <div role="status" aria-live="polite" className={cx('flex items-start gap-3 rounded-md border px-3.5 py-3', tones[tone])}>
      <Icon size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-sm font-medium">{title}</p>
          {connected && <p className="text-xs opacity-75 tabular">Risk {(riskScore * 100).toFixed(0)}%</p>}
        </div>
        {hint && <p className="mt-0.5 text-[13px] leading-snug opacity-90">{hint}</p>}
      </div>
    </div>
  );
}
