"""
Reproducible numbers for the journal's "Temporal Smoothing and Strictness Validation"
section, computed with the *deployed* components:

  * RFE: proctoring_ml_module UC5Engine with the weights config.yaml points to
  * EMA alpha, uncertainty gate, strictness tiers, fast-recovery parameters:
    the `deployment` block of proctoring_ml_module/config.yaml
  * strike counter: proctoring_ml_module.deployment_policy.update_strikes
    (the same function the Django frame endpoint calls)

Scenario (seeded): 20 genuine frames -> 40 frames of sustained anomaly -> 40 genuine
frames, with per-signal AR(1) trajectories drawn from the class means used to train
the deployed RFE (ml/train_rfe_v4.py).

Run from the project root:
    django_backend/venv/bin/python scripts/validate_deployment_policy.py
"""
import contextlib
import io
import os
import sys

import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, ROOT)

from ml.train_rfe_v4 import ar1_process  # noqa: E402
from proctoring_ml_module.config_loader import load_config  # noqa: E402
from proctoring_ml_module.deployment_policy import resolve_tier, update_strikes  # noqa: E402
from proctoring_ml_module.engines.uc5_engine import UC5Engine  # noqa: E402

SEED = 7
PHASES = [("genuine", 20), ("anomalous", 40), ("genuine", 40)]
# Class means/stds of (S, U, P, D, G, H, A) used to train the deployed RFE
MEANS = {
    "genuine": [(0.74, 0.08), (0.12, 0.06), (0.88, 0.06), (0.12, 0.06), (0.88, 0.06), (0.92, 0.04), (0.12, 0.06)],
    "anomalous": [(0.55, 0.12), (0.35, 0.15), (0.45, 0.20), (0.50, 0.15), (0.40, 0.22), (0.45, 0.25), (0.50, 0.15)],
}


def build_stream(rng):
    chunks = []
    for phase, n in PHASES:
        sig = np.stack([ar1_process(m, s, n, rng=rng) for m, s in MEANS[phase]], axis=1)
        chunks.append(np.clip(sig, 0.0, 1.0))
    return np.concatenate(chunks)


def run(stream, cfg, fast_recovery=True):
    dep = cfg["deployment"]
    fr = dep["fast_recovery"]
    alpha = float(dep["ema_alpha"])
    with contextlib.redirect_stdout(io.StringIO()):
        rfe = UC5Engine(cfg)
    rfe.reset()
    raw, ema, sig, resets = [], [], [], []
    rho_s, clean = 0.0, 0
    for t, (S, U, P, D, G, H, A) in enumerate(stream):
        # Fast recovery (same rule as ProctoringEngine.process_frame)
        is_clean = S > fr["min_identity_sim"] and (1 - P) < fr["max_presence"] and (1 - G) < fr["max_gaze"]
        clean = clean + 1 if is_clean else 0
        if fast_recovery and fr.get("enabled", True) and clean >= fr["horizon_frames"]:
            rfe.reset()
            clean = 0
            resets.append(t)
        r, u = rfe.update(S, U, P, D, G, H, A)
        rho_s = alpha * rho_s + (1 - alpha) * r
        raw.append(r)
        ema.append(rho_s)
        sig.append(u)
    return np.array(raw), np.array(ema), np.array(sig), resets


def strikes_for(ema, sig, theta, dep, ignore_gate=False):
    k, peak, first_limit = 0, 0, None
    out = []
    for e, s in zip(ema, sig):
        k = update_strikes(k, e, 0.0 if ignore_gate else s, theta, dep)
        peak = max(peak, k)
        out.append(k)
    return np.array(out), peak


def first_cross(x, thr, start):
    idx = np.where(x[start:] > thr)[0]
    return int(idx[0]) + 1 if len(idx) else None  # frames after onset (1-based)


def main():
    cfg = load_config()
    dep = cfg["deployment"]
    stream = build_stream(np.random.default_rng(SEED))
    onset = PHASES[0][1]
    end_anom = onset + PHASES[1][1]

    raw, ema, sig, resets = run(stream, cfg)
    _, ema_noreco, _, _ = run(stream, cfg, fast_recovery=False)

    print("Deployment policy validation (seed %d)" % SEED)
    print("RFE weights :", cfg["models"]["uc5"]["path"])
    print("EMA alpha   : %.2f | uncertainty gate: %.2f | recovery horizon: %d frames"
          % (dep["ema_alpha"], dep["uncertainty_gate"], dep["fast_recovery"]["horizon_frames"]))
    print("=" * 78)
    print("Onset of sustained anomaly at frame %d (1-based frames after onset below)" % onset)
    for k in (1, 2, 5, 12):
        t = onset + k - 1
        print("  frame +%-2d  raw rho = %.4f   EMA rho = %.4f   sigma = %.4f" % (k, raw[t], ema[t], sig[t]))
    print("  max EMA during genuine lead-in: %.4f" % ema[:onset].max())
    print("-" * 78)
    for tier in ("low", "medium", "high"):
        _, theta, k_limit = resolve_tier(dep, tier)
        cross = first_cross(ema, theta, onset)
        _, peak_gated = strikes_for(ema, sig, theta, dep)
        k_open, peak_open = strikes_for(ema, sig, theta, dep, ignore_gate=True)
        hit = np.where(k_open >= k_limit)[0]
        print("  %-6s theta=%.2f K=%-2d | EMA crosses theta after %s frames | peak strikes: %d with model sigma, "
              "%d if gate open%s"
              % (tier, theta, k_limit, cross if cross else "never", peak_gated, peak_open,
                 (" (K reached at +%d)" % (hit[0] - onset + 1)) if len(hit) else " (K not reached)"))
    print("-" * 78)
    print("  sigma range over stream: %.4f .. %.4f  -> gate %s"
          % (sig.min(), sig.max(), "never opens" if sig.min() > dep["uncertainty_gate"] else "opens at times"))
    print("Recovery after anomaly ends (frame %d):" % end_anom)
    for k in (5, 15, 20, 30, 40):
        t = end_anom + k - 1
        if t < len(ema):
            print("  frame +%-2d  EMA with fast recovery = %.4f | without = %.4f" % (k, ema[t], ema_noreco[t]))
    print("  fast-recovery resets at frames:", resets or "none")


if __name__ == "__main__":
    main()
