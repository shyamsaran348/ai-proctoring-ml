"""
run_paper_experiments.py
Re-runs every RFE result reported in the conference (6-signal, visual) and journal
(7-signal, audio-visual) papers on the 6-/7-signal datasets from
generate_multisignal_dataset.py, plus a reproduction check of the earlier 4-signal
result.

Methodology (unchanged from the original Phase 10-15 scripts):
  RiskFusionGRU (hidden 32), BCEWithLogits on the final timestep, Adam lr 1e-3,
  cosine schedule, 60 epochs, batch 64, stratified 80/20 split (random_state 42).
  Ablation zero-masks a channel (as in evaluate_noisy.py). Baselines B1-B4 follow
  evaluate_baselines.py; calibration follows evaluate_calibration.py (10 bins).
Additions:
  * Every GRU-based number is the mean +- std over 5 training seeds (42-46).
  * B1 thresholds are midpoints of the per-channel class means on the TRAINING split.
  * Trajectory statistics use the mean risk curve over all test sessions of a class.

Usage (from project root):
  django_backend/venv/bin/python ml/uc5_risk_fusion/run_paper_experiments.py [--quick]
Outputs: ml/uc5_risk_fusion/paper_results/{reproduction,conference,journal}.json
"""
import argparse
import json
import os
import sys
import time

import numpy as np
import torch
import torch.nn as nn
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, brier_score_loss, roc_auc_score
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.abspath(os.path.join(HERE, "..", "..")))
from ml.uc5_risk_fusion.fusion_model import RiskFusionGRU  # noqa: E402

OUT_DIR = os.path.join(HERE, "paper_results")
DATA_DIR = os.path.join(HERE, "datasets")
SIGNALS = ["S", "U", "P", "D", "G", "H", "A"]
EXPERT = {"S": "IDE", "U": "IIM", "P": "PAM", "D": "LDD", "G": "GAM", "H": "HGDM", "A": "AAM"}
CLASS_NAMES = ["genuine", "abrupt_impersonation", "sophisticated_drift", "presence_absence",
               "flickering_substitution", "side_monitor_scanning", "phone_usage", "acoustic_anomaly"]
SPLIT_SEED = 42
N_BINS = 10
DEVICE = torch.device("cpu")
torch.set_num_threads(max(1, os.cpu_count() - 1))


# ----------------------------------------------------------------- metrics
def ece_and_bins(y, p, n_bins=N_BINS):
    edges = np.linspace(0, 1, n_bins + 1)
    ece, bins = 0.0, []
    for i in range(n_bins):
        lo, hi = edges[i], edges[i + 1]
        m = (p >= lo) & ((p < hi) if i < n_bins - 1 else (p <= hi))
        if m.sum() == 0:
            bins.append({"lo": lo, "hi": hi, "count": 0, "mean_pred": None, "frac_pos": None})
            continue
        mp, fp = float(p[m].mean()), float(y[m].mean())
        ece += m.sum() / len(y) * abs(mp - fp)
        bins.append({"lo": lo, "hi": hi, "count": int(m.sum()), "mean_pred": mp, "frac_pos": fp})
    return float(ece), bins


def brier_decomp(y, p, n_bins=N_BINS):
    edges = np.linspace(0, 1, n_bins + 1)
    o_bar, rel, res = y.mean(), 0.0, 0.0
    for i in range(n_bins):
        lo, hi = edges[i], edges[i + 1]
        m = (p >= lo) & ((p < hi) if i < n_bins - 1 else (p <= hi))
        if m.sum() == 0:
            continue
        w = m.sum() / len(y)
        rel += w * (p[m].mean() - y[m].mean()) ** 2
        res += w * (y[m].mean() - o_bar) ** 2
    return {"reliability": float(rel), "resolution": float(res), "uncertainty": float(o_bar * (1 - o_bar))}


def metrics(y, p):
    ece, _ = ece_and_bins(y, p)
    return {"roc_auc": float(roc_auc_score(y, p)), "pr_auc": float(average_precision_score(y, p)),
            "brier": float(brier_score_loss(y, p)), "ece": ece, "accuracy": float(((p >= 0.5) == (y == 1)).mean())}


def summarize(runs):
    keys = runs[0].keys()
    return {k: {"mean": float(np.mean([r[k] for r in runs])), "std": float(np.std([r[k] for r in runs])),
                "runs": [float(r[k]) for r in runs]} for k in keys}


# ----------------------------------------------------------------- models
def train_gru(Xtr, ytr, seed, epochs):
    torch.manual_seed(seed)
    np.random.seed(seed)
    model = RiskFusionGRU(input_dim=Xtr.shape[2], hidden_dim=32).to(DEVICE)
    opt = torch.optim.Adam(model.parameters(), lr=1e-3)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=epochs)
    crit = nn.BCEWithLogitsLoss()
    X, Y = torch.from_numpy(Xtr), torch.from_numpy(ytr)
    g = torch.Generator().manual_seed(seed)
    for _ in range(epochs):
        model.train()
        perm = torch.randperm(len(X), generator=g)
        for i in range(0, len(X), 64):
            idx = perm[i:i + 64]
            opt.zero_grad()
            _, logit = model(X[idx])
            crit(logit, Y[idx]).backward()
            opt.step()
        sched.step()
    model.eval()
    return model


@torch.no_grad()
def predict_gru(model, X):
    traj, final = model(torch.from_numpy(X))
    return torch.sigmoid(final).numpy(), torch.sigmoid(traj).numpy()


class FlatMLP(nn.Module):
    def __init__(self, d):
        super().__init__()
        self.net = nn.Sequential(nn.Linear(d, 128), nn.ReLU(), nn.Dropout(0.3),
                                 nn.Linear(128, 64), nn.ReLU(), nn.Dropout(0.3), nn.Linear(64, 1))

    def forward(self, x):
        return self.net(x).squeeze(-1)


def train_mlp(Xtr, ytr, seed, epochs):
    torch.manual_seed(seed)
    model = FlatMLP(Xtr.shape[1] * Xtr.shape[2])
    opt = torch.optim.Adam(model.parameters(), lr=1e-3)
    crit = nn.BCEWithLogitsLoss()
    X, Y = torch.from_numpy(Xtr.reshape(len(Xtr), -1)), torch.from_numpy(ytr)
    g = torch.Generator().manual_seed(seed)
    for _ in range(epochs):
        model.train()
        perm = torch.randperm(len(X), generator=g)
        for i in range(0, len(X), 64):
            idx = perm[i:i + 64]
            opt.zero_grad()
            crit(model(X[idx]), Y[idx]).backward()
            opt.step()
    model.eval()
    return model


def logreg_scores(Ftr, ytr, Fte):
    sc = StandardScaler().fit(Ftr)
    lr = LogisticRegression(max_iter=1000, random_state=SPLIT_SEED).fit(sc.transform(Ftr), ytr)
    return lr.predict_proba(sc.transform(Fte))[:, 1]


def threshold_rule(Xtr, ytr, Xte):
    """B1: fraction of frames where any channel crosses the midpoint of its class means."""
    g, a = Xtr[ytr == 0].mean(axis=(0, 1)), Xtr[ytr == 1].mean(axis=(0, 1))
    thr, upward = (g + a) / 2, a > g
    viol = np.where(upward, Xte > thr, Xte < thr)
    return viol.any(axis=2).mean(axis=1)


# ----------------------------------------------------------------- parallel training
WORKERS = 4


def _train_job(job):
    """Pool worker: train one seeded GRU and return its weights (results do not depend on scheduling)."""
    key, Xtr, ytr, seed, epochs = job
    torch.set_num_threads(2)
    model = train_gru(Xtr, ytr, seed, epochs)
    return key, Xtr.shape[2], {k: v.clone() for k, v in model.state_dict().items()}


def train_many(jobs, log, tag):
    """jobs: list of (key, Xtr, ytr, seed, epochs) -> {key: trained model}."""
    import multiprocessing as mp
    out = {}
    ctx = mp.get_context("spawn")
    with ctx.Pool(WORKERS) as pool:
        for i, (key, dim, state) in enumerate(pool.imap_unordered(_train_job, jobs), 1):
            m = RiskFusionGRU(input_dim=dim, hidden_dim=32)
            m.load_state_dict(state)
            m.eval()
            out[key] = m
            if i % 5 == 0 or i == len(jobs):
                log(f"[{tag}] trained {i}/{len(jobs)} models")
    return out


# ----------------------------------------------------------------- experiment suite
def run_suite(name, X, y, cls, channels, seeds, epochs, log):
    t0 = time.time()
    idx = np.arange(len(X))
    itr, ite = train_test_split(idx, test_size=0.2, stratify=y, random_state=SPLIT_SEED)
    Xc = X[:, :, channels]
    Xtr, Xte, ytr, yte, cte = Xc[itr], Xc[ite], y[itr], y[ite], cls[ite]
    sig = [SIGNALS[c] for c in channels]
    R = {"name": name, "signals": sig, "n_sessions": int(len(X)), "n_train": int(len(itr)), "n_test": int(len(ite)),
         "seeds": seeds, "epochs": epochs, "class_counts_test": {CLASS_NAMES[c]: int((cte == c).sum()) for c in np.unique(cte)}}

    # ---- every GRU configuration in this suite: (tag, train array, test array) ----
    def zero(A, j):
        B = A.copy()
        B[:, :, j] = 0.0
        return B

    configs = {("full",): (Xtr, Xte)}
    for j, s in enumerate(sig):
        configs[("ind", s)] = (np.ascontiguousarray(Xtr[:, :, [j]]), np.ascontiguousarray(Xte[:, :, [j]]))
        configs[("abl", s)] = (zero(Xtr, j), zero(Xte, j))
    if "G" in sig:
        base = [sig.index(k) for k in "SUPD"]
        for label, cols in (("SUPD", base), ("SUPDG", base + [sig.index("G")])):
            configs[("gaze", label)] = (np.ascontiguousarray(Xtr[:, :, cols]), np.ascontiguousarray(Xte[:, :, cols]))
    for T in (30, 60):
        configs[("seq", T)] = (np.ascontiguousarray(Xtr[:, -T:, :]), np.ascontiguousarray(Xte[:, -T:, :]))

    jobs = [(cfg + (s,), tr, ytr, s, epochs) for cfg, (tr, _) in configs.items() for s in seeds]
    log(f"[{name}] training {len(jobs)} GRU models on {WORKERS} workers")
    trained = train_many(jobs, log, name)

    def gru_runs_for(cfg, yte_=yte):
        runs, models = [], []
        Xte_ = configs[cfg][1]
        for s in seeds:
            m = trained[cfg + (s,)]
            p, _ = predict_gru(m, Xte_)
            runs.append(metrics(yte_, p))
            models.append(m)
        return runs, models

    # 1. Full model (headline) -------------------------------------------------------
    full_runs, full_models = gru_runs_for(("full",))
    R["full"] = summarize(full_runs)
    p0, traj0 = predict_gru(full_models[0], Xte)

    # per-class detection rate (seed 0 model, threshold 0.5) and per-class AUC vs genuine
    R["per_class"] = {}
    for c in np.unique(cte):
        m = cte == c
        entry = {"n": int(m.sum()), "flag_rate": float((p0[m] >= 0.5).mean())}
        if c != 0:
            sel = (cte == 0) | m
            entry["auc_vs_genuine"] = float(roc_auc_score(yte[sel], p0[sel]))
        R["per_class"][CLASS_NAMES[c]] = entry

    # 2. Individual signals: frame-level AUC and single-channel temporal GRU -----------
    log(f"[{name}] individual signals")
    R["individual"] = {}
    for j, s in enumerate(sig):
        frames = Xte[:, :, j].reshape(-1)
        lab = np.repeat(yte, Xte.shape[1])
        auc = roc_auc_score(lab, frames)
        frame_auc = max(auc, 1 - auc)  # oriented: direction of evidence differs per signal
        runs, _ = gru_runs_for(("ind", s))
        R["individual"][s] = {"frame_auc": float(frame_auc), "temporal_auc": summarize(runs)["roc_auc"]}

    # 3. Leave-one-out ablation (zero-mask) -------------------------------------------
    log(f"[{name}] leave-one-out ablation")
    R["ablation"] = {}
    for j, s in enumerate(sig):
        runs, _ = gru_runs_for(("abl", s))
        R["ablation"][s] = summarize(runs)

    # 4. Gaze ablation: S,U,P,D vs S,U,P,D,G (full test set and gaze-anomaly subset) ----
    if "G" in sig:
        log(f"[{name}] gaze ablation")
        base = [sig.index(k) for k in "SUPD"]
        withg = base + [sig.index("G")]
        gaze_cls = [CLASS_NAMES.index("side_monitor_scanning"), CLASS_NAMES.index("phone_usage")]
        sub = np.isin(cte, [0] + gaze_cls)
        R["gaze_ablation"] = {}
        for label, cols in (("SUPD", base), ("SUPDG", withg)):
            full, subset = [], []
            for s in seeds:
                m = trained[("gaze", label, s)]
                p, _ = predict_gru(m, configs[("gaze", label)][1])
                full.append(float(roc_auc_score(yte, p)))
                subset.append(float(roc_auc_score(yte[sub], p[sub])))
            R["gaze_ablation"][label] = {
                "auc_full": {"mean": float(np.mean(full)), "std": float(np.std(full))},
                "auc_gaze_subset": {"mean": float(np.mean(subset)), "std": float(np.std(subset))}}
        R["gaze_ablation"]["subset_definition"] = "genuine + side_monitor_scanning + phone_usage test sessions"

    # 5. Baselines --------------------------------------------------------------------
    log(f"[{name}] baselines")
    mlp_runs, mlp_probs = [], None
    for s in seeds:
        m = train_mlp(Xtr, ytr, s, epochs)
        with torch.no_grad():
            pm = torch.sigmoid(m(torch.from_numpy(Xte.reshape(len(Xte), -1)))).numpy()
        mlp_runs.append(metrics(yte, pm))
        if mlp_probs is None:
            mlp_probs = pm
    p_b1 = threshold_rule(Xtr, ytr, Xte)
    p_b2 = logreg_scores(Xtr.mean(axis=1), ytr, Xte.mean(axis=1))
    p_b4 = logreg_scores(Xtr[:, -1, :], ytr, Xte[:, -1, :])
    b1 = metrics(yte, p_b1)
    b1["brier"] = float(brier_score_loss(yte, p_b1))  # fraction-of-frames score, as in the original
    R["baselines"] = {
        "B1_threshold_rule": b1,
        "B2_mean_logreg": metrics(yte, p_b2),
        "B3_flat_mlp": summarize(mlp_runs),
        "B4_last_frame_logreg": metrics(yte, p_b4),
        "B5_temporal_gru": R["full"],
    }

    # 6. Calibration (seed-0 models) -------------------------------------------------
    log(f"[{name}] calibration")
    R["calibration"] = {}
    for label, p in (("GRU", p0), ("MLP", mlp_probs), ("Mean+LogReg", p_b2)):
        ece, bins = ece_and_bins(yte, p)
        d = brier_decomp(yte, p)
        extreme = float(((p <= 0.1) | (p >= 0.9)).mean())
        R["calibration"][label] = {"ece": ece, "brier": float(brier_score_loss(yte, p)), **d,
                                   "extreme_bin_fraction": extreme, "bins": bins}

    # 7. Noise robustness: test-time corruption of a fraction of frames per channel ----
    log(f"[{name}] noise robustness")
    R["noise"] = {}
    for level in (0.0, 0.1, 0.2, 0.3):
        aucs, prs = [], []
        for k, m in enumerate(full_models):
            rng = np.random.default_rng(1000 + k)
            Xn = Xte.copy()
            mask = rng.random(Xn.shape) < level
            Xn[mask] = rng.random(mask.sum()).astype(np.float32)
            p, _ = predict_gru(m, Xn)
            aucs.append(roc_auc_score(yte, p))
            prs.append(average_precision_score(yte, p))
        R["noise"][f"{int(level * 100)}%"] = {"roc_auc": {"mean": float(np.mean(aucs)), "std": float(np.std(aucs))},
                                             "pr_auc": {"mean": float(np.mean(prs)), "std": float(np.std(prs))}}

    # 8. Sequence length: train and test on the last T frames --------------------------
    log(f"[{name}] sequence length")
    R["seq_len"] = {}
    for T in (30, 60, 120):
        runs = full_runs if T == 120 else gru_runs_for(("seq", T))[0]
        sm = summarize(runs)
        R["seq_len"][str(T)] = {"roc_auc": sm["roc_auc"], "pr_auc": sm["pr_auc"]}

    # 9. Trajectory statistics (seed-0 model, mean curve per class over test sessions) -
    R["trajectories"] = {}
    for c in np.unique(cte):
        curve = traj0[cte == c].mean(axis=0)
        d = np.diff(curve)
        R["trajectories"][CLASS_NAMES[c]] = {
            "n": int((cte == c).sum()), "final_risk": float(curve[-1]), "avg_gradient": float(d.mean()),
            "smoothness": float(1.0 - np.std(d)), "peak_frame": int(np.argmax(curve)),
            "mean_curve": [float(v) for v in curve]}

    R["runtime_seconds"] = round(time.time() - t0, 1)
    return R


def reproduction(seeds, epochs, log):
    """The published 4-signal configuration on the original dataset (seed 42 is the published run)."""
    X = np.load(os.path.join(DATA_DIR, "noisy_sequences.npy")).astype(np.float32)
    y = np.load(os.path.join(DATA_DIR, "noisy_labels.npy")).astype(np.float32)
    Xtr, Xte, ytr, yte = train_test_split(X, y, test_size=0.2, stratify=y, random_state=SPLIT_SEED)
    trained = train_many([(("rep", s), Xtr, ytr, s, epochs) for s in seeds], log, "reproduction")
    runs = [metrics(yte, predict_gru(trained[("rep", s)], Xte)[0]) for s in seeds]
    return {"name": "reproduction_4signal", "published": {"roc_auc": 0.9987, "pr_auc": 0.9988, "brier": 0.0126},
            "seeds": seeds, "result": summarize(runs)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--quick", action="store_true", help="2 seeds, 10 epochs (smoke test only)")
    ap.add_argument("--only", choices=["reproduction", "conference", "journal"])
    args = ap.parse_args()
    seeds = [42, 43] if args.quick else [42, 43, 44, 45, 46]
    epochs = 10 if args.quick else 60
    os.makedirs(OUT_DIR, exist_ok=True)
    suffix = "_quick" if args.quick else ""

    def log(msg):
        print(time.strftime("%H:%M:%S"), msg, flush=True)

    jobs = {
        "reproduction": lambda: reproduction(seeds, epochs, log),
        "conference": lambda: run_suite("conference_6signal", *_load("visual6"), [0, 1, 2, 3, 4, 5], seeds, epochs, log),
        "journal": lambda: run_suite("journal_7signal", *_load("av7"), [0, 1, 2, 3, 4, 5, 6], seeds, epochs, log),
    }
    for key, job in jobs.items():
        if args.only and key != args.only:
            continue
        res = job()
        path = os.path.join(OUT_DIR, f"{key}{suffix}.json")
        with open(path, "w") as f:
            json.dump(res, f, indent=1)
        log(f"wrote {path}")


def _load(config):
    d = np.load(os.path.join(DATA_DIR, f"multisignal_{config}.npz"))
    return d["X"].astype(np.float32), d["y"].astype(np.float32), d["cls"]


if __name__ == "__main__":
    main()
