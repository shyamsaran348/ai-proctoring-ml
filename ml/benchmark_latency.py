"""
benchmark_latency.py
Measures parameters, checkpoint size and per-frame CPU inference latency of every TBIE
component, for the complexity tables in both papers.

Each component is timed on exactly the input the deployed engine feeds it once per frame
(proctoring_ml_module/engines + ml/engines, config.yaml):
  IDE  ResNet-50 embedder   1 x 3 x 224 x 224 image
  IIM  LSTM                 window 60  x 1   (UC2Engine, sequence_length 60)
  PAM  BiLSTM               window 60  x 6   (UC3PresenceEngine)
  LDD  BiLSTM               window 120 x 257 (UC4Engine)
  GAM  BiLSTM x2            window 120 x 6   (GAMEngine, max_history 120)
  HGDM BiLSTM x2            window 120 x 7   (HGDMEngine, seq_len 120)
  AAM  LSTM                 window 150 x 1   (UC6Engine, max_history 150)
  RFE  GRU                  window 300 x 7   (UC5Engine re-runs its full buffer, max_history 300)
                            (and 300 x 6 for the conference 6-signal configuration)
The timed region is the model forward pass under torch.no_grad() (input tensor prebuilt),
for batch size 1, repeated in ROUNDS interleaved rounds. Deployed checkpoints are loaded where they exist; AAM has no trained
checkpoint, so it is timed with initialised weights (latency does not depend on weight values).

Output: ml/uc5_risk_fusion/paper_results/latency.json
"""
import json
import os
import platform
import statistics
import subprocess
import sys
import time

import torch

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, ROOT)
from proctoring_ml_module.engines.uc3_engine import PresenceModel  # noqa: E402
from proctoring_ml_module.engines.uc4_engine import UC4DriftModel  # noqa: E402
from proctoring_ml_module.models.architectures import (  # noqa: E402
    GAM, HGDM, ResNetEmbedder, RiskFusionGRU, TemporalLSTM, UC6AudioNet)

MODEL_DIR = os.path.join(ROOT, "proctoring_ml_module", "models")
OUT = os.path.join(ROOT, "ml", "uc5_risk_fusion", "paper_results", "latency.json")
WARMUP, ITERS, ROUNDS = 30, 200, 5


def components():
    return [
        ("IDE", "ResNet-50", lambda: ResNetEmbedder(256, pretrained=False), "uc1_resnet_embedder.pth", (1, 3, 224, 224)),
        ("IIM", "LSTM", lambda: TemporalLSTM(1, 64, 2), "uc2_lstm.pth", (1, 60, 1)),
        ("PAM", "BiLSTM", PresenceModel, "presence_model.pth", (1, 60, 6)),
        ("LDD", "BiLSTM", UC4DriftModel, "uc4_drift_model.pth", (1, 120, 257)),
        ("GAM", "BiLSTM x2", GAM, "gam_model.pth", (1, 120, 6)),
        ("HGDM", "BiLSTM x2", HGDM, "hgdm_model.pth", (1, 120, 7)),
        ("AAM", "LSTM", lambda: UC6AudioNet(32), "uc6_audio.pth", (1, 150, 1)),
        ("RFE", "GRU (7-signal)", lambda: RiskFusionGRU(7, 32), "uc5_risk_gru_v3.pth", (1, 300, 7)),
        ("RFE6", "GRU (6-signal)", lambda: RiskFusionGRU(6, 32), None, (1, 300, 6)),
    ]


def time_model(model, shape):
    x = torch.randn(*shape)
    with torch.no_grad():
        for _ in range(WARMUP):
            model(x)
        ts = []
        for _ in range(ITERS):
            t0 = time.perf_counter()
            model(x)
            ts.append((time.perf_counter() - t0) * 1e3)
    ts.sort()
    return {"median_ms": statistics.median(ts), "mean_ms": statistics.fmean(ts),
            "p95_ms": ts[int(0.95 * len(ts)) - 1], "std_ms": statistics.pstdev(ts)}


def main():
    torch.manual_seed(0)
    res = {"load_average_at_start": os.getloadavg(), "timed_region": "model forward, batch 1, torch.no_grad, input prebuilt",
           "warmup": WARMUP, "iterations_per_round": ITERS, "rounds": ROUNDS, "torch": torch.__version__,
           "python": platform.python_version(), "machine": platform.machine(),
           "cpu": subprocess.run(["sysctl", "-n", "machdep.cpu.brand_string"], capture_output=True,
                                 text=True).stdout.strip() or platform.processor(),
           "components": {}}
    models = {}
    for key, arch, build, ckpt, shape in components():
        m = build()
        path = os.path.join(MODEL_DIR, ckpt) if ckpt else None
        loaded = bool(path and os.path.exists(path))
        if loaded:
            m.load_state_dict(torch.load(path, map_location="cpu"))
        m.eval()
        models[key] = (m, shape)
        res["components"][key] = {
            "architecture": arch, "input_shape": list(shape),
            "params": sum(p.numel() for p in m.parameters()),
            "checkpoint": ckpt, "checkpoint_loaded": loaded,
            "checkpoint_mb": round(os.path.getsize(path) / 2**20, 3) if loaded else None,
            "fp32_weights_mb": round(sum(p.numel() for p in m.parameters()) * 4 / 2**20, 3)}
    # ROUNDS interleaved rounds over all components, so a transient background load
    # cannot bias one component; the reported latency is the median of round medians.
    for threads in (1, torch.get_num_threads()):
        torch.set_num_threads(threads)
        rounds = {k: [] for k in models}
        for r in range(ROUNDS):
            for key, (m, shape) in models.items():
                rounds[key].append(time_model(m, shape))
        for key, rs in rounds.items():
            meds = [x["median_ms"] for x in rs]
            res["components"][key][f"threads_{threads}"] = {
                "median_ms": statistics.median(meds), "min_round_ms": min(meds), "max_round_ms": max(meds),
                "p95_ms": statistics.median(x["p95_ms"] for x in rs), "round_medians_ms": meds}
            print(f"threads={threads} {key:5s} {statistics.median(meds):8.2f} ms  "
                  f"[{min(meds):.2f}-{max(meds):.2f}]", flush=True)
    for threads in (1, torch.get_num_threads()):
        k = f"threads_{threads}"
        for cfg, keys in (("journal_total", ["IDE", "IIM", "PAM", "LDD", "GAM", "HGDM", "AAM", "RFE"]),
                          ("conference_total", ["IDE", "IIM", "PAM", "LDD", "GAM", "HGDM", "RFE6"])):
            res.setdefault(cfg, {})[k] = {
                "median_sum_ms": sum(res["components"][c][k]["median_ms"] for c in keys),
                "params": sum(res["components"][c]["params"] for c in keys)}
    res["threads_default"] = torch.get_num_threads()
    with open(OUT, "w") as f:
        json.dump(res, f, indent=1)
    print("wrote", OUT)
    print(json.dumps({k: res[k] for k in ("journal_total", "conference_total")}, indent=1))


if __name__ == "__main__":
    main()
