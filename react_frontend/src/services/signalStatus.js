// Per-expert measurement state reported by the ML engine (ProctoringEngine.process_frame,
// `signal_status`). When an expert did not measure anything this frame, its value is the
// neutral 0.5 fed to the fusion model, and it must not be displayed as a 50% reading.
const MEASURED = new Set(['live', 'volume_rule']);

const LABELS = {
  warming_up: 'Calibrating',
  no_input: 'No input',
  no_model: 'No trained model',
};

// Records without a status (older history) are treated as measured, as before.
export const isMeasured = (signalStatus, key) => {
  const s = signalStatus?.[key];
  return s === undefined || MEASURED.has(s);
};

export const notMeasuredLabel = (signalStatus, key) => LABELS[signalStatus?.[key]] || 'Not measured';
