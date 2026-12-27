import React from 'react';
import { isMeasured, notMeasuredLabel } from '../../services/signalStatus';
import { cx } from '../ui/format';

function Tile({ label, value, tone }) {
  const tones = { ok: 'text-green-800', warn: 'text-amber-800', bad: 'text-red-800', muted: 'text-stone-500' };
  return (
    <div className="rounded-md border border-stone-200 bg-white px-3 py-2.5">
      <p className="text-xs text-stone-500">{label}</p>
      <p className={cx('mt-0.5 text-sm font-medium', tones[tone])}>{value}</p>
    </div>
  );
}

// Two plain readouts of what the monitoring currently sees.
export default function ExamAIBriefing({ riskData }) {
  const { components } = riskData;
  // Map backend telemetry (see MLProctoringAdapter.latest_status) to the two tiles.
  const identitySim = Number(components?.uc1_identity_sim ?? 0);
  const numFaces = components?.num_faces;
  const identityOk = identitySim >= 0.5 && numFaces !== 0;
  // GAM outputs an *attentiveness* probability (1 = attentive), so diversion = 1 - G.
  const gazeDiversion = 1 - Number(components?.gam_gaze ?? 1);
  const hasTelemetry = components && components.is_active !== undefined;
  const gazeMeasured = isMeasured(components?.signal_status, 'gam_gaze');

  const identity = !hasTelemetry ? ['Waiting…', 'muted'] : identityOk ? ['Matched', 'ok'] : numFaces === 0 ? ['No face', 'bad'] : ['Unclear', 'warn'];
  const gaze = !hasTelemetry ? ['Waiting…', 'muted']
    : !gazeMeasured ? [notMeasuredLabel(components.signal_status, 'gam_gaze'), 'muted']
      : gazeDiversion <= 0.7 ? ['On screen', 'ok'] : ['Looking away', 'warn'];

  return (
    <div className="grid grid-cols-2 gap-2">
      <Tile label="Face" value={identity[0]} tone={identity[1]} />
      <Tile label="Eyes" value={gaze[0]} tone={gaze[1]} />
    </div>
  );
}
