"""
run_robustness_recipe.py
Robustness check for the paper results (run_paper_experiments.py = "standard recipe").

In the standard-recipe run, some GRU seeds failed to converge (e.g. conference seed 44:
ROC-AUC 0.931 vs ~0.999 for the others) and the flat MLP baseline outperformed the GRU.
This script re-trains the two learned models with ONE declared, stabilised recipe applied
IDENTICALLY to both, to separate optimisation failure from model capacity.

Stabilised recipe (fixed before this run, same for GRU and MLP):
  * same stratified 80/20 train/test split (random_state 42), same test set;
  * 15% of the TRAINING split held out (stratified, random_state 42) for validation;
  * Adam lr 1e-3 (constant), batch 64, gradient-norm clipping at 1.0;
  * up to 200 epochs, early stopping on validation BCE (patience 20), best weights restored;
  * 5 seeds (42-46). Logistic-regression baselines are deterministic and not re-run.
  The test set is never used for model selection.

Output: ml/uc5_risk_fusion/paper_results/robustness_{conference,journal}.json
"""
import argparse
import copy
import json
import os
import sys
import time

import numpy as np
import torch
import torch.nn as nn
from sklearn.metrics import average_precision_score, brier_score_loss, roc_auc_score
from sklearn.model_selection import train_test_split

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.abspath(os.path.join(HERE, "..", "..")))
from ml.uc5_risk_fusion.run_paper_experiments import (  # noqa: E402
    CLASS_NAMES, OUT_DIR, SPLIT_SEED, FlatMLP, RiskFusionGRU, _load, brier_decomp,
    ece_and_bins, metrics, predict_gru, summarize)

MAX_EPOCHS, PATIENCE, CLIP, VAL_FRAC, BATCH, LR = 200, 20, 1.0, 0.15, 64, 1e-3
SEEDS = [42, 43, 44, 45, 46]
WORKERS = 4
RECIPE = {"optimizer": "Adam", "lr": LR, "lr_schedule": "constant", "batch": BATCH, "grad_clip_norm": CLIP,
          "max_epochs": MAX_EPOCHS, "early_stopping": f"validation BCE, patience {PATIENCE}, best weights restored",
          "validation": f"{int(VAL_FRAC * 100)}% of training split, stratified, random_state {SPLIT_SEED}",
          "applied_to": ["GRU (hidden 32)", "flat MLP"], "seeds": SEEDS}


def _forward(kind, model, X):
    return model(X)[1] if kind == "gru" else model(X.reshape(len(X), -1))


def train_stable(kind, Xtr, ytr, Xva, yva, seed):
    torch.manual_seed(seed)
    np.random.seed(seed)
    model = RiskFusionGRU(input_dim=Xtr.shape[2], hidden_dim=32) if kind == "gru" \
        else FlatMLP(Xtr.shape[1] * Xtr.shape[2])
    opt = torch.optim.Adam(model.parameters(), lr=LR)
    crit = nn.BCEWithLogitsLoss()
    X, Y = torch.from_numpy(Xtr), torch.from_numpy(ytr)
    Xv, Yv = torch.from_numpy(Xva), torch.from_numpy(yva)
    g = torch.Generator().manual_seed(seed)
    best, best_state, best_epoch, wait = float("inf"), None, 0, 0
    for epoch in range(1, MAX_EPOCHS + 1):
        model.train()
        perm = torch.randperm(len(X), generator=g)
        for i in range(0, len(X), BATCH):
            idx = perm[i:i + BATCH]
            opt.zero_grad()
            crit(_forward(kind, model, X[idx]), Y[idx]).backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), CLIP)
            opt.step()
        model.eval()
        with torch.no_grad():
            vloss = float(crit(_forward(kind, model, Xv), Yv))
        if vloss < best - 1e-6:
            best, best_state, best_epoch, wait = vloss, copy.deepcopy(model.state_dict()), epoch, 0
        else:
            wait += 1
            if wait >= PATIENCE:
                break
    model.load_state_dict(best_state)
    model.eval()
    return model, {"best_epoch": best_epoch, "epochs_run": epoch, "best_val_bce": best}


def _job(job):
    kind, key, Xtr, ytr, Xva, yva, seed = job
    torch.set_num_threads(2)
    model, info = train_stable(kind, Xtr, ytr, Xva, yva, seed)
    return kind, key, seed, {k: v.clone() for k, v in model.state_dict().items()}, info


def run(name, config, channels, log):
    t0 = time.time()
    X, y, cls = _load(config)
    X = X[:, :, channels]
    idx = np.arange(len(X))
    itr, ite = train_test_split(idx, test_size=0.2, stratify=y, random_state=SPLIT_SEED)
    itr2, iva = train_test_split(itr, test_size=VAL_FRAC, stratify=y[itr], random_state=SPLIT_SEED)
    Xtr, ytr, Xva, yva = X[itr2], y[itr2], X[iva], y[iva]
    Xte, yte, cte = X[ite], y[ite], cls[ite]

    import multiprocessing as mp
    jobs = [(kind, name, Xtr, ytr, Xva, yva, s) for kind in ("gru", "mlp") for s in SEEDS]
    log(f"[{name}] training {len(jobs)} models (stabilised recipe)")
    trained = {}
    with mp.get_context("spawn").Pool(WORKERS) as pool:
        for i, (kind, _, seed, state, info) in enumerate(pool.imap_unordered(_job, jobs), 1):
            m = RiskFusionGRU(input_dim=X.shape[2], hidden_dim=32) if kind == "gru" \
                else FlatMLP(X.shape[1] * X.shape[2])
            m.load_state_dict(state)
            m.eval()
            trained[(kind, seed)] = (m, info)
            log(f"[{name}] {kind} seed {seed}: best epoch {info['best_epoch']}/{info['epochs_run']}")

    R = {"name": name, "recipe": RECIPE, "n_train": int(len(itr2)), "n_val": int(len(iva)), "n_test": int(len(ite))}
    probs = {}
    for kind in ("gru", "mlp"):
        runs, infos, plist = [], [], []
        for s in SEEDS:
            m, info = trained[(kind, s)]
            with torch.no_grad():
                p = predict_gru(m, Xte)[0] if kind == "gru" else \
                    torch.sigmoid(m(torch.from_numpy(Xte.reshape(len(Xte), -1)))).numpy()
            runs.append(metrics(yte, p))
            infos.append(info)
            plist.append(p)
        probs[kind] = plist
        R[kind] = {**summarize(runs), "training": infos}

    # per-class (seed 42 model) and calibration (seed 42), as in the main suite
    for kind in ("gru", "mlp"):
        p = probs[kind][0]
        pc = {}
        for c in np.unique(cte):
            msk = cte == c
            e = {"n": int(msk.sum()), "flag_rate": float((p[msk] >= 0.5).mean())}
            if c != 0:
                sel = (cte == 0) | msk
                e["auc_vs_genuine"] = float(roc_auc_score(yte[sel], p[sel]))
            pc[CLASS_NAMES[c]] = e
        ece, bins = ece_and_bins(yte, p)
        R[kind]["per_class"] = pc
        R[kind]["calibration"] = {"ece": ece, "brier": float(brier_score_loss(yte, p)), **brier_decomp(yte, p),
                                  "extreme_bin_fraction": float(((p <= 0.1) | (p >= 0.9)).mean()), "bins": bins}

    # noise robustness for the stabilised GRU (same corruption as the main suite)
    R["gru"]["noise"] = {}
    for level in (0.0, 0.1, 0.2, 0.3):
        aucs = []
        for k, s in enumerate(SEEDS):
            rng = np.random.default_rng(1000 + k)
            Xn = Xte.copy()
            mask = rng.random(Xn.shape) < level
            Xn[mask] = rng.random(mask.sum()).astype(np.float32)
            aucs.append(roc_auc_score(yte, predict_gru(trained[("gru", s)][0], Xn)[0]))
        R["gru"]["noise"][f"{int(level * 100)}%"] = {"mean": float(np.mean(aucs)), "std": float(np.std(aucs))}
    R["runtime_seconds"] = round(time.time() - t0, 1)
    return R


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", choices=["conference", "journal"])
    args = ap.parse_args()

    def log(msg):
        print(time.strftime("%H:%M:%S"), msg, flush=True)

    for key, config, ch in (("conference", "visual6", [0, 1, 2, 3, 4, 5]), ("journal", "av7", [0, 1, 2, 3, 4, 5, 6])):
        if args.only and key != args.only:
            continue
        res = run(f"{key}_robustness", config, ch, log)
        path = os.path.join(OUT_DIR, f"robustness_{key}.json")
        with open(path, "w") as f:
            json.dump(res, f, indent=1)
        log(f"wrote {path}")


if __name__ == "__main__":
    main()
