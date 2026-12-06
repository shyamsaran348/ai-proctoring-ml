"""
generate_multisignal_dataset.py
Procedural 6-/7-signal session dataset for the RFE experiments in the papers.

Signals per frame (column order):
    0 S  identity similarity          (high = genuine)
    1 U  identity instability         (high = anomalous)
    2 P  presence probability         (high = present)
    3 D  long-horizon drift           (high = anomalous)
    4 G  gaze attentiveness           (high = attentive)
    5 H  head-gaze decoupling score   (high = anomalous; 1 - HGDM coupling prob.)
    6 A  acoustic anomaly score       (high = anomalous)

Design
------
* S, U, P, D builders for the four identity/presence classes are copied verbatim
  from scripts/generate_noisy_dataset.py (the generator behind the previously
  published 4-signal results), so those classes keep exactly the same signal
  distributions.
* G, H, A follow the benchmark distributions stated in the papers
  (G: N(0.80,0.12) vs N(0.55,0.18); H: N(0.12,0.08) vs N(0.35,0.15);
   A: N(0.12,0.08) vs N(0.40,0.15)) and the behaviours the journal describes:
  side-monitor scanning as a cyclic pattern with a ~2.5 s period (75 frames at
  30 FPS) and phone use as a sustained gaze drop with head-gaze decoupling.
* Genuine sessions include natural short glances away and microphone clicks,
  so gaze/acoustic evidence overlaps between classes at the frame level.
* Datasets are balanced (50% genuine); anomalous sessions are split equally
  across the anomaly classes of each configuration:
    visual6 (conference, 6 signals): impersonation, drift, absence, flicker,
                                     side-scan, phone                 -> 6 classes
    av7     (journal,    7 signals): the six above + acoustic         -> 7 classes
  A is generated for every session; the conference experiments simply do not
  use it.

All randomness flows from one seeded generator, so the files are reproducible.
"""
import argparse
import os

import numpy as np
from sklearn.utils import shuffle

SEQ_LEN = 120
SCAN_PERIOD = 75  # frames (~2.5 s at 30 FPS)

CLASS_NAMES = [
    "genuine", "abrupt_impersonation", "sophisticated_drift", "presence_absence",
    "flickering_substitution", "side_monitor_scanning", "phone_usage", "acoustic_anomaly",
]
CONFIG_CLASSES = {
    "visual6": [1, 2, 3, 4, 5, 6],
    "av7": [1, 2, 3, 4, 5, 6, 7],
}


class Generator:
    def __init__(self, seed):
        self.rng = np.random.default_rng(seed)

    # ---------------- primitives (verbatim semantics from generate_noisy_dataset.py) ---
    def ar1_signal(self, mean, std, length=SEQ_LEN, phi=0.85):
        noise = self.rng.normal(0, std * np.sqrt(1 - phi ** 2), size=length)
        signal = np.zeros(length)
        signal[0] = self.rng.normal(mean, std)
        for t in range(1, length):
            signal[t] = phi * signal[t - 1] + (1 - phi) * mean + noise[t]
        return np.clip(signal, 0.0, 1.0)

    def inject_noise_bursts(self, signal, p=0.05, magnitude=0.3):
        out = signal.copy()
        mask = self.rng.random(len(out)) < p
        out[mask] += self.rng.uniform(-magnitude, magnitude, size=mask.sum())
        return np.clip(out, 0.0, 1.0)

    def inject_block_drop(self, signal, start, duration, drop_by=0.25):
        out = signal.copy()
        end = min(start + duration, len(out))
        out[start:end] = np.clip(out[start:end] - drop_by, 0.0, 1.0)
        return out

    @staticmethod
    def ramp(start_val, end_val, length):
        return np.linspace(start_val, end_val, length)

    # ---------------- S, U, P, D (verbatim from generate_noisy_dataset.py) -----------
    def sudp_genuine(self):
        uc1 = self.ar1_signal(mean=0.75, std=0.15)
        uc2 = self.ar1_signal(mean=0.15, std=0.10)
        uc3 = self.ar1_signal(mean=0.85, std=0.10)
        uc4 = self.ar1_signal(mean=0.08, std=0.06)
        for _ in range(self.rng.integers(1, 4)):
            start = self.rng.integers(0, SEQ_LEN - 10)
            uc3 = self.inject_block_drop(uc3, int(start), self.rng.integers(2, 6), drop_by=0.35)
        uc1 = self.inject_noise_bursts(uc1, p=0.04, magnitude=0.2)
        uc2 = self.inject_noise_bursts(uc2, p=0.04, magnitude=0.15)
        uc3 = self.inject_noise_bursts(uc3, p=0.03, magnitude=0.15)
        uc4 = self.inject_noise_bursts(uc4, p=0.04, magnitude=0.10)
        return [uc1, uc2, uc3, uc4], None

    def sudp_abrupt(self):
        switch = int(self.rng.integers(40, 80))
        uc1_pre = self.ar1_signal(mean=0.78, std=0.12, length=switch)
        uc2_pre = self.ar1_signal(mean=0.13, std=0.09, length=switch)
        uc3_pre = self.ar1_signal(mean=0.86, std=0.09, length=switch)
        uc4_pre = self.ar1_signal(mean=0.07, std=0.05, length=switch)
        post = SEQ_LEN - switch
        uc1_post = self.ar1_signal(mean=0.60, std=0.15, length=post)
        uc2_post = self.ar1_signal(mean=0.30, std=0.12, length=post)
        uc3_post = self.ar1_signal(mean=0.82, std=0.10, length=post)
        uc4_post = self.ar1_signal(mean=0.22, std=0.10, length=post)
        uc1 = self.inject_noise_bursts(np.concatenate([uc1_pre, uc1_post]), p=0.05, magnitude=0.2)
        uc2 = self.inject_noise_bursts(np.concatenate([uc2_pre, uc2_post]), p=0.04, magnitude=0.12)
        uc3 = self.inject_noise_bursts(np.concatenate([uc3_pre, uc3_post]), p=0.03, magnitude=0.12)
        uc4 = self.inject_noise_bursts(np.concatenate([uc4_pre, uc4_post]), p=0.04, magnitude=0.10)
        return [uc1, uc2, uc3, uc4], None

    def sudp_drift(self):
        uc1_stable = self.ar1_signal(mean=0.78, std=0.12, length=SEQ_LEN // 3)
        uc1_decay = self.ar1_signal(mean=0.70, std=0.14, length=SEQ_LEN // 3)
        uc1_drift = self.ar1_signal(mean=0.62, std=0.16, length=SEQ_LEN - 2 * (SEQ_LEN // 3))
        uc1 = self.inject_noise_bursts(np.concatenate([uc1_stable, uc1_decay, uc1_drift]), p=0.05, magnitude=0.18)
        uc2 = self.inject_noise_bursts(self.ar1_signal(mean=0.17, std=0.10), p=0.04, magnitude=0.12)
        uc3 = self.inject_noise_bursts(self.ar1_signal(mean=0.84, std=0.10), p=0.03, magnitude=0.13)
        uc4_base = self.ar1_signal(mean=0.08, std=0.05)
        uc4 = np.clip(uc4_base + self.ramp(0.05, 0.35, SEQ_LEN) + self.rng.normal(0, 0.04, SEQ_LEN), 0.0, 1.0)
        return [uc1, uc2, uc3, uc4], None

    def sudp_absence(self):
        out_start = int(self.rng.integers(30, 70))
        out_dur = int(self.rng.integers(20, 50))
        uc1 = self.ar1_signal(mean=0.72, std=0.15)
        uc2 = self.ar1_signal(mean=0.18, std=0.10)
        uc3 = self.ar1_signal(mean=0.84, std=0.10)
        uc4 = self.ar1_signal(mean=0.08, std=0.05)
        out_end = min(out_start + out_dur, SEQ_LEN)
        uc3 = self.inject_block_drop(uc3, out_start, out_dur, drop_by=0.65)
        uc1[out_start:out_end] = np.clip(uc1[out_start:out_end] + self.rng.normal(0, 0.3, out_end - out_start), 0.0, 1.0)
        uc2[out_start:out_end] += 0.15
        uc1 = self.inject_noise_bursts(uc1, p=0.05, magnitude=0.2)
        uc2 = np.clip(self.inject_noise_bursts(uc2, p=0.04, magnitude=0.12), 0.0, 1.0)
        uc3 = self.inject_noise_bursts(uc3, p=0.04, magnitude=0.12)
        uc4 = self.inject_noise_bursts(uc4, p=0.04, magnitude=0.08)
        return [uc1, uc2, uc3, uc4], (out_start, out_end)

    def sudp_flicker(self):
        uc1 = self.inject_noise_bursts(self.ar1_signal(mean=0.67, std=0.18), p=0.10, magnitude=0.28)
        uc2 = self.inject_noise_bursts(self.ar1_signal(mean=0.22, std=0.14), p=0.10, magnitude=0.20)
        uc3 = self.inject_noise_bursts(self.ar1_signal(mean=0.78, std=0.14), p=0.08, magnitude=0.22)
        uc4 = self.inject_noise_bursts(self.ar1_signal(mean=0.15, std=0.10), p=0.06, magnitude=0.15)
        return [uc1, uc2, uc3, uc4], None

    # ---------------- G, H, A ---------------------------------------------------------
    def gha_genuine(self):
        """Attentive, coupled head/eyes, quiet room -- with natural glances and mic clicks."""
        g = self.ar1_signal(mean=0.80, std=0.12)
        h = self.ar1_signal(mean=0.12, std=0.08)
        a = self.ar1_signal(mean=0.12, std=0.08)
        for _ in range(self.rng.integers(1, 4)):  # brief natural glances away
            start, dur = int(self.rng.integers(0, SEQ_LEN - 8)), int(self.rng.integers(2, 7))
            g = self.inject_block_drop(g, start, dur, drop_by=0.30)
            h[start:start + dur] = np.clip(h[start:start + dur] + 0.10, 0.0, 1.0)
        a = self.inject_noise_bursts(a, p=0.04, magnitude=0.30)  # mic clicks / coughs
        g = self.inject_noise_bursts(g, p=0.04, magnitude=0.15)
        h = self.inject_noise_bursts(h, p=0.04, magnitude=0.10)
        return g, h, a

    def gha_side_scan(self):
        """Cyclic sideways search (~2.5 s period): periodic attentiveness dips, mild decoupling."""
        g, h, a = self.gha_genuine()
        depth = self.rng.uniform(0.25, 0.45)
        phase = self.rng.uniform(0, 2 * np.pi)
        t = np.arange(SEQ_LEN)
        cycle = 0.5 + 0.5 * np.sin(2 * np.pi * t / SCAN_PERIOD + phase)
        g = np.clip(g - depth * cycle, 0.0, 1.0)
        h = np.clip(h + 0.25 * cycle * self.rng.uniform(0.5, 1.0) + self.rng.normal(0, 0.04, SEQ_LEN), 0.0, 1.0)
        return g, h, a

    def gha_phone(self):
        """Sustained downward gaze with a still head: low attentiveness + head-gaze decoupling."""
        g, h, a = self.gha_genuine()
        start, dur = int(self.rng.integers(20, 60)), int(self.rng.integers(40, 80))
        end = min(start + dur, SEQ_LEN)
        g[start:end] = self.ar1_signal(mean=0.50, std=0.16, length=end - start)
        h[start:end] = self.ar1_signal(mean=0.40, std=0.15, length=end - start)
        return g, h, a

    def gha_acoustic(self):
        """1-3 sustained segments of background speech / chatter."""
        g, h, a = self.gha_genuine()
        for _ in range(self.rng.integers(1, 4)):
            start, dur = int(self.rng.integers(0, SEQ_LEN - 15)), int(self.rng.integers(15, 41))
            end = min(start + dur, SEQ_LEN)
            a[start:end] = self.ar1_signal(mean=0.45, std=0.15, length=end - start)
        return g, h, a

    def gha_flicker(self):
        """Flickering substitution affects all channels (paper taxonomy: 'All')."""
        g = self.inject_noise_bursts(self.ar1_signal(mean=0.65, std=0.16), p=0.08, magnitude=0.22)
        h = self.inject_noise_bursts(self.ar1_signal(mean=0.22, std=0.12), p=0.08, magnitude=0.15)
        a = self.inject_noise_bursts(self.ar1_signal(mean=0.18, std=0.10), p=0.06, magnitude=0.25)
        return g, h, a

    # ---------------- sessions ----------------------------------------------------------
    def session(self, cls):
        if cls == 1:
            sudp, _ = self.sudp_abrupt()
            g, h, a = self.gha_genuine()
        elif cls == 2:
            sudp, _ = self.sudp_drift()
            g, h, a = self.gha_genuine()
        elif cls == 3:
            sudp, (s, e) = self.sudp_absence()
            g, h, a = self.gha_genuine()
            g[s:e] = np.clip(self.rng.normal(0.15, 0.10, e - s), 0.0, 1.0)  # no face -> no gaze
            h[s:e] = np.clip(h[s:e] + self.rng.normal(0, 0.15, e - s), 0.0, 1.0)
        elif cls == 4:
            sudp, _ = self.sudp_flicker()
            g, h, a = self.gha_flicker()
        elif cls in (0, 5, 6, 7):
            sudp, _ = self.sudp_genuine()
            g, h, a = {0: self.gha_genuine, 5: self.gha_side_scan,
                       6: self.gha_phone, 7: self.gha_acoustic}[cls]()
        else:
            raise ValueError(cls)
        return np.stack(sudp + [g, h, a], axis=1)


def build(config, n=5000, seed=2026):
    gen = Generator(seed)
    anomaly_classes = CONFIG_CLASSES[config]
    n_gen = n // 2
    n_anom = n - n_gen
    per, extra = divmod(n_anom, len(anomaly_classes))
    classes = [0] * n_gen
    for i, c in enumerate(anomaly_classes):
        classes += [c] * (per + (1 if i < extra else 0))
    X = np.array([gen.session(c) for c in classes], dtype=np.float32)
    cls = np.array(classes, dtype=np.int64)
    y = (cls > 0).astype(np.float32)
    X, y, cls = shuffle(X, y, cls, random_state=seed)
    return X, y, cls


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(os.path.dirname(__file__), "datasets"))
    ap.add_argument("--seed", type=int, default=2026)
    args = ap.parse_args()
    for config in CONFIG_CLASSES:
        X, y, cls = build(config, seed=args.seed)
        path = os.path.join(args.out, f"multisignal_{config}.npz")
        np.savez_compressed(path, X=X, y=y, cls=cls, class_names=np.array(CLASS_NAMES))
        print(f"{config}: X{X.shape}  genuine={int((y == 0).sum())}  anomalous={int((y == 1).sum())}  "
              f"per-class={np.bincount(cls, minlength=len(CLASS_NAMES)).tolist()}  -> {path}")
        for i, name in enumerate("SUPDGHA"):
            print(f"   {name}: genuine mean {X[y == 0, :, i].mean():.3f}   anomalous mean {X[y == 1, :, i].mean():.3f}")


if __name__ == "__main__":
    main()
