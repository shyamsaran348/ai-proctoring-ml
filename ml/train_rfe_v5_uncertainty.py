"""
RFE v5: trains the Gaussian (mu, log sigma^2) risk head that the papers describe.

Why this exists
---------------
`train_rfe_v4.py` (which produced the deployed `uc5_risk_gru_v3.pth`) optimises only
BCE on the risk logit. The log-variance half of `RiskFusionGRU.risk_head` never
receives a gradient, and weight decay drives it to ~0, so the deployed model emits a
constant sigma_t = exp(0) = 1.0. The uncertainty gate (sigma_t > 0.25) is therefore
always closed in production.

This script keeps everything else identical to v4 -- same architecture, same seeded
7-signal generator (seed 42), same 80/20 split, same optimiser and epochs -- and only
replaces the loss with a heteroscedastic Monte-Carlo likelihood for a binary target
(Kendall & Gal, NeurIPS 2017):

    z_k = mu + sigma * eps_k,  eps_k ~ N(0, 1),  k = 1..K
    L   = -log( (1/K) * sum_k Bernoulli(y | sigmoid(z_k)) )

It writes to a NEW file (uc5_risk_gru_v5_uncertainty.pth) and does not change what
the server loads. Run from the project root:

    django_backend/venv/bin/python ml/train_rfe_v5_uncertainty.py
"""
import math
import os
import sys

import numpy as np
import torch
import torch.nn.functional as F
from sklearn.metrics import average_precision_score, brier_score_loss, roc_auc_score
from torch.utils.data import DataLoader, TensorDataset

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from ml.train_rfe_v4 import calculate_ece, generate_7signal_dataset_with_noise  # noqa: E402
from proctoring_ml_module.config_loader import resolve_path  # noqa: E402
from proctoring_ml_module.models.architectures import RiskFusionGRU  # noqa: E402

SEED = 1234
MC_SAMPLES = 20
EPOCHS = 25
GATE = 0.25  # deployment uncertainty gate (config.yaml: deployment.uncertainty_gate)

V3_PATH = resolve_path("proctoring_ml_module/models/uc5_risk_gru_v3.pth")
OUT_PATH = resolve_path("proctoring_ml_module/models/uc5_risk_gru_v5_uncertainty.pth")
RESULTS_PATH = resolve_path("ml/uc5_risk_fusion/rfe_v5_uncertainty_results.txt")


def heteroscedastic_bce(mu, log_var, target, k=MC_SAMPLES):
    """Negative log of the MC-averaged Bernoulli likelihood under a Gaussian logit."""
    sigma = torch.exp(0.5 * log_var)
    eps = torch.randn((k,) + mu.shape, device=mu.device)
    logits = mu.unsqueeze(0) + sigma.unsqueeze(0) * eps            # (K, B)
    log_lik = -F.binary_cross_entropy_with_logits(
        logits, target.unsqueeze(0).expand_as(logits), reduction="none"
    )                                                              # (K, B)
    return -(torch.logsumexp(log_lik, dim=0) - math.log(k)).mean()


def final_mu_logvar(model, x):
    h_seq, _ = model.gru(x)
    out = model.risk_head(h_seq[:, -1, :])
    return out[:, 0], out[:, 1]


@torch.no_grad()
def evaluate(model, X, y):
    model.eval()
    _, risk, _, sigma = model(torch.from_numpy(X))
    risk, sigma = risk.numpy(), sigma.numpy()
    return {
        "roc_auc": roc_auc_score(y, risk),
        "pr_auc": average_precision_score(y, risk),
        "brier": brier_score_loss(y, risk),
        "ece": calculate_ece(risk, y),
        "sigma_mean": float(sigma.mean()),
        "sigma_min": float(sigma.min()),
        "sigma_max": float(sigma.max()),
        "gate_open_frac": float((sigma <= GATE).mean()),  # strikes allowed
    }, risk, sigma


@torch.no_grad()
def noise_response(model, X_genuine, rng):
    """Mean sigma on genuine sessions, clean vs. with heavy synthetic sensor noise."""
    model.eval()
    noisy = np.clip(X_genuine + rng.normal(0, 0.15, X_genuine.shape), 0, 1).astype(np.float32)
    _, _, _, s_clean = model(torch.from_numpy(X_genuine))
    _, _, _, s_noisy = model(torch.from_numpy(noisy))
    return float(s_clean.mean()), float(s_noisy.mean())


def main():
    torch.manual_seed(SEED)
    np.random.seed(SEED)

    X, y = generate_7signal_dataset_with_noise()  # internally seeded (42), same as v4
    split = int(0.8 * len(X))
    X_train, X_val = X[:split], X[split:]
    y_train, y_val = y[:split], y[split:]

    loader = DataLoader(
        TensorDataset(torch.from_numpy(X_train), torch.from_numpy(y_train)),
        batch_size=64, shuffle=True, generator=torch.Generator().manual_seed(SEED),
    )

    model = RiskFusionGRU(input_dim=7, hidden_dim=32)
    opt = torch.optim.Adam(model.parameters(), lr=0.002, weight_decay=1e-4)

    for epoch in range(EPOCHS):
        model.train()
        total = 0.0
        for bx, by in loader:
            opt.zero_grad()
            mu, log_var = final_mu_logvar(model, bx)
            loss = heteroscedastic_bce(mu, log_var, by)
            loss.backward()
            opt.step()
            total += loss.item()
        if epoch == 0 or (epoch + 1) % 5 == 0:
            print(f"Epoch {epoch + 1:02d}/{EPOCHS} | loss {total / len(loader):.5f}")

    torch.save(model.state_dict(), OUT_PATH)
    print(f"Saved {OUT_PATH}")

    # ---- Side-by-side with the deployed model on the identical validation split ----
    v3 = RiskFusionGRU(input_dim=7, hidden_dim=32)
    v3.load_state_dict(torch.load(V3_PATH, map_location="cpu"))

    rng = np.random.default_rng(SEED)
    X_gen_val = X_val[y_val == 0][:300]
    rows = []
    for name, m in (("v3 (deployed, BCE only)", v3), ("v5 (heteroscedastic)", model)):
        metrics, _, _ = evaluate(m, X_val, y_val)
        metrics["sigma_genuine_clean"], metrics["sigma_genuine_noisy"] = noise_response(m, X_gen_val, rng)
        rows.append((name, metrics))

    lines = [
        "RFE uncertainty head: deployed v3 vs heteroscedastic v5",
        f"Validation split: {len(X_val)} sessions (seeded generator from train_rfe_v4, last 20%)",
        f"Uncertainty gate: sigma <= {GATE} lets strikes accumulate",
        "=" * 72,
    ]
    for name, m in rows:
        lines += [
            name,
            f"  ROC-AUC {m['roc_auc']:.6f} | PR-AUC {m['pr_auc']:.6f} | Brier {m['brier']:.6f} | ECE {m['ece']:.6f}",
            f"  sigma mean {m['sigma_mean']:.4f} (min {m['sigma_min']:.4f}, max {m['sigma_max']:.4f})"
            f" | gate open for {100 * m['gate_open_frac']:.1f}% of sessions",
            f"  genuine sessions: mean sigma clean {m['sigma_genuine_clean']:.4f} -> "
            f"with +N(0,0.15) sensor noise {m['sigma_genuine_noisy']:.4f}",
        ]
    lines.append("=" * 72)
    report = "\n".join(lines)
    print("\n" + report)
    with open(RESULTS_PATH, "w") as f:
        f.write(report + "\n")
    print(f"Results written to {RESULTS_PATH}")


if __name__ == "__main__":
    main()
