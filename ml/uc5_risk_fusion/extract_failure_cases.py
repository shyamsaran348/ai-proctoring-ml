"""
extract_failure_cases.py
Retrains the seed-42 journal (7-signal) GRU exactly as run_paper_experiments.py does
(deterministic, so it is the same model) and saves the most confident false positive
and false negative from the test split, for the failure-mode figure.

Output: ml/uc5_risk_fusion/paper_results/failure_cases_journal.json
"""
import json
import os
import sys

import numpy as np
import torch
from sklearn.metrics import roc_auc_score
from sklearn.model_selection import train_test_split

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.abspath(os.path.join(HERE, "..", "..")))
from ml.uc5_risk_fusion.run_paper_experiments import (  # noqa: E402
    CLASS_NAMES, DATA_DIR, OUT_DIR, SIGNALS, SPLIT_SEED, predict_gru, train_gru)


def main():
    d = np.load(os.path.join(DATA_DIR, "multisignal_av7.npz"))
    X, y, cls = d["X"].astype(np.float32), d["y"].astype(np.float32), d["cls"]
    idx = np.arange(len(X))
    itr, ite = train_test_split(idx, test_size=0.2, stratify=y, random_state=SPLIT_SEED)
    torch.set_num_threads(2)  # same as the pool workers -> bit-identical model
    model = train_gru(X[itr], y[itr], 42, 60)
    p, traj = predict_gru(model, X[ite])
    yte, cte = y[ite], cls[ite]
    with open(os.path.join(OUT_DIR, "journal.json")) as f:
        stored = json.load(f)["full"]["roc_auc"]["runs"][0]
    auc = float(roc_auc_score(yte, p))
    assert abs(auc - stored) < 1e-6, f"retrained model differs from experiment run: {auc} vs {stored}"
    print(f"identity check passed: seed-42 ROC-AUC {auc:.6f} matches the experiment run")
    out = {"model": "journal 7-signal GRU, seed 42", "threshold": 0.5,
           "n_false_positive": int(((p >= 0.5) & (yte == 0)).sum()),
           "n_false_negative": int(((p < 0.5) & (yte == 1)).sum())}
    for key, mask, pick in (("false_positive", (p >= 0.5) & (yte == 0), np.argmax),
                            ("false_negative", (p < 0.5) & (yte == 1), np.argmin)):
        if not mask.any():
            out[key] = None
            continue
        cand = np.where(mask)[0]
        i = cand[pick(p[cand])]
        out[key] = {"class": CLASS_NAMES[cte[i]], "final_risk": float(p[i]),
                    "risk_curve": [float(v) for v in traj[i]],
                    "signals": {s: [float(v) for v in X[ite][i, :, j]] for j, s in enumerate(SIGNALS)}}
    # error counts by class
    out["errors_by_class"] = {CLASS_NAMES[c]: int((((p >= 0.5) != (yte == 1)) & (cte == c)).sum())
                              for c in np.unique(cte)}
    path = os.path.join(OUT_DIR, "failure_cases_journal.json")
    with open(path, "w") as f:
        json.dump(out, f, indent=1)
    print("wrote", path, {k: out[k] for k in ("n_false_positive", "n_false_negative", "errors_by_class")})


if __name__ == "__main__":
    main()
