"""
generate_results_figures.py
Builds every *results* figure in both papers from the experiment outputs in
ml/uc5_risk_fusion/paper_results/*.json -- no number is typed in by hand.

Journal  (manuscripts/figures): ablation.png, baselines.png, calibration.png,
                                trajectories.png, failure_modes.png,
                                literature_comparison.png (only the "ours" bar is data-driven)
Conference (manuscripts/figures): ieee_performance_results.png

Colour: the validated categorical palette (dataviz skill reference instance),
assigned to anomaly classes in a fixed order; genuine sessions are a neutral
grey reference. Trajectory lines also differ by line style (print / CVD relief).

Run from the project root after run_paper_experiments.py (and
extract_failure_cases.py for the failure-mode figure).
"""
import json
import os

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
RES = os.path.join(ROOT, "ml", "uc5_risk_fusion", "paper_results")
FIG = os.path.join(ROOT, "manuscripts", "figures")

TEXT, TEXT2, GRID = "#191919", "#666666", "#e5e5e5"
HIGHLIGHT, MUTED = "#257de0", "#b3b3b3"
CLASS_STYLE = {  # fixed order = fixed colour (never re-assigned per figure)
    "genuine": ("Genuine", "#8c8c8c", "-"),
    "abrupt_impersonation": ("Abrupt impersonation", "#257de0", "-"),
    "sophisticated_drift": ("Sophisticated drift", "#f47230", "--"),
    "presence_absence": ("Presence absence", "#00b894", "-."),
    "flickering_substitution": ("Flickering substitution", "#f2a600", ":"),
    "side_monitor_scanning": ("Side-monitor scanning", "#ee7fac", "-"),
    "phone_usage": ("Phone usage", "#008a17", "--"),
    "acoustic_anomaly": ("Acoustic anomaly", "#6a4ce2", "-."),
}
EXPERT = {"S": "IDE", "U": "IIM", "P": "PAM", "D": "LDD", "G": "GAM", "H": "HGDM", "A": "AAM"}

plt.rcParams.update({
    "font.family": "DejaVu Sans", "font.size": 9, "axes.titlesize": 9.5, "axes.labelsize": 9,
    "axes.edgecolor": TEXT2, "axes.labelcolor": TEXT, "xtick.color": TEXT2, "ytick.color": TEXT2,
    "axes.spines.top": False, "axes.spines.right": False, "axes.grid": True, "grid.color": GRID,
    "grid.linewidth": 0.6, "axes.axisbelow": True, "legend.frameon": False, "legend.fontsize": 7.5,
    "savefig.dpi": 300, "savefig.bbox": "tight", "savefig.pad_inches": 0.04,
})


def load(name):
    with open(os.path.join(RES, f"{name}.json")) as f:
        return json.load(f)


def save(fig, name):
    path = os.path.join(FIG, name)
    fig.savefig(path)
    plt.close(fig)
    print("wrote", path)


def val(x):
    return x["mean"] if isinstance(x, dict) else x


# ------------------------------------------------------------------ journal figures
def ablation(R, fname="ablation.png"):
    full = R["full"]["roc_auc"]["mean"]
    rows = sorted(R["ablation"].items(), key=lambda kv: kv[1]["roc_auc"]["mean"] - full)
    labels = [f"− {EXPERT[s]} (${s}_t$)" for s, _ in rows]
    deltas = [v["roc_auc"]["mean"] - full for _, v in rows]
    errs = [v["roc_auc"]["std"] for _, v in rows]
    fig, ax = plt.subplots(figsize=(3.5, 2.5))
    y = np.arange(len(rows))
    colors = [HIGHLIGHT if i == 0 else MUTED for i in range(len(rows))]
    ax.barh(y, deltas, xerr=errs, color=colors, height=0.6, error_kw={"ecolor": TEXT2, "lw": 0.8, "capsize": 2})
    ax.set_yticks(y, labels)
    ax.invert_yaxis()
    ax.axvline(0, color=TEXT2, lw=0.8)
    ax.set_xlabel("Δ ROC-AUC vs. full model (mean ± s.d., 5 seeds)")
    ax.grid(axis="y", visible=False)
    ax.xaxis.set_major_locator(plt.MaxNLocator(4))
    ax.annotate(f"{deltas[0]:+.4f}", (0, 0), xytext=(4, 0), textcoords="offset points",
                ha="left", va="center", fontsize=7.5, color=TEXT)
    lo = min(d - e for d, e in zip(deltas, errs))
    hi = max(d + e for d, e in zip(deltas, errs))
    ax.set_xlim(lo * 1.08, max(hi, 0) + (hi - lo) * 0.25)
    save(fig, fname)


def baselines(R, fname="baselines.png", figsize=(7.0, 2.3)):
    order = [("B1_threshold_rule", "B1 Threshold rule"), ("B4_last_frame_logreg", "B4 Last-frame LR"),
             ("B2_mean_logreg", "B2 Mean + LR"), ("B3_flat_mlp", "B3 Flat MLP"), ("B5_temporal_gru", "B5 Temporal GRU")]
    names = [n for _, n in order]
    fig, axes = plt.subplots(1, 2, figsize=figsize)
    for ax, metric, xlabel in ((axes[0], "roc_auc", "ROC-AUC (higher is better)"),
                               (axes[1], "brier", "Brier score (lower is better)")):
        vals = [val(R["baselines"][k][metric]) for k, _ in order]
        colors = [MUTED] * 4 + [HIGHLIGHT]
        ax.barh(names, vals, color=colors, height=0.6)
        ax.invert_yaxis()
        ax.set_xlabel(xlabel)
        ax.grid(axis="y", visible=False)
        ax.annotate(f"{vals[-1]:.4f}", (vals[-1], 4), xytext=(3, 0), textcoords="offset points",
                    va="center", fontsize=7.5, color=TEXT)
        if metric == "roc_auc":
            ax.set_xlim(min(vals) - 0.05, 1.0)
    axes[1].set_yticklabels([])
    fig.tight_layout()
    save(fig, fname)


def calibration(R, fname="calibration.png"):
    fig, ax = plt.subplots(figsize=(3.5, 3.0))
    ax.plot([0, 1], [0, 1], color=TEXT2, lw=0.8, ls=":", label="Perfect calibration")
    for label, color, marker in (("GRU", "#257de0", "o"), ("MLP", "#f47230", "s"), ("Mean+LogReg", "#00b894", "^")):
        c = R["calibration"][label]
        pts = [(b["mean_pred"], b["frac_pos"]) for b in c["bins"] if b["count"] >= 5]
        xs, ys = zip(*pts)
        ax.plot(xs, ys, color=color, lw=2, marker=marker, ms=5,
                label=f"{label}  (ECE {c['ece']:.4f})")
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)
    ax.set_xlabel("Mean predicted risk (bin)")
    ax.set_ylabel("Observed anomalous fraction")
    ax.legend(loc="upper left")
    save(fig, fname)


def _traj_panel(ax, R, classes, title):
    for c in ["genuine"] + classes:
        if c not in R["trajectories"]:
            continue
        name, color, ls = CLASS_STYLE[c]
        ax.plot(R["trajectories"][c]["mean_curve"], color=color, ls=ls, lw=2, label=name)
    ax.set_ylim(-0.02, 1.02)
    ax.set_xlim(0, 119)
    ax.set_xlabel("Frame $t$")
    ax.set_title(title, loc="left", color=TEXT)
    ax.legend(loc="upper center", bbox_to_anchor=(0.5, -0.24), ncol=2, fontsize=7)


def trajectories(R, fname="trajectories.png"):
    groups = [("(a) Identity and presence", ["abrupt_impersonation", "sophisticated_drift",
                                            "presence_absence", "flickering_substitution"]),
              ("(b) Gaze and acoustic", ["side_monitor_scanning", "phone_usage", "acoustic_anomaly"])]
    fig, axes = plt.subplots(1, 2, figsize=(7.0, 3.3), sharey=True)
    for ax, (title, cls) in zip(axes, groups):
        _traj_panel(ax, R, cls, title)
    axes[0].set_ylabel(r"Mean risk $\rho_t$ (test sessions)")
    fig.tight_layout()
    save(fig, fname)


def failure_modes(F, fname="failure_modes.png"):
    fig, axes = plt.subplots(1, 2, figsize=(7.0, 2.5), sharey=True)
    sig_colors = {"S": "#257de0", "U": "#f47230", "P": "#00b894", "D": "#f2a600",
                  "G": "#ee7fac", "H": "#008a17", "A": "#6a4ce2"}
    for ax, key, title in ((axes[0], "false_positive", "(a) False positive"),
                           (axes[1], "false_negative", "(b) False negative")):
        case = F.get(key)
        if case is None:
            ax.text(0.5, 0.5, "none in test set", ha="center", va="center", transform=ax.transAxes)
            continue
        for s, series in case["signals"].items():
            ax.plot(series, color=sig_colors[s], lw=1.2, alpha=0.9, label=f"${s}_t$")
        ax.plot(case["risk_curve"], color=TEXT, lw=2.2, label=r"$\rho_t$")
        ax.axhline(0.5, color=TEXT2, lw=0.8, ls=":")
        ax.set_title(f"{title}: {CLASS_STYLE[case['class']][0].lower()}, "
                     f"$\\rho_T$={case['risk_curve'][-1]:.2f}", loc="left", color=TEXT)
        ax.set_xlim(0, 119)
        ax.set_xlabel("Frame $t$")
    axes[0].set_ylabel("Signal value / risk")
    axes[1].legend(loc="center left", bbox_to_anchor=(1.0, 0.5), fontsize=7)
    fig.tight_layout()
    save(fig, fname)


def literature_comparison(R, fname="literature_comparison.png"):
    """Conceptual chart already in the journal; only the TBIE bar is data-driven."""
    algorithms = ["Rule-\nbased", "Static\nCNN", "LSTM", "BiLSTM", "TBIE\n(ours)"]
    values = [0.72, 0.81, 0.88, 0.94, R["full"]["roc_auc"]["mean"]]  # first four: unchanged literature values
    fig, ax = plt.subplots(figsize=(3.5, 2.4))
    ax.bar(algorithms, values, color=[MUTED] * 4 + [HIGHLIGHT], width=0.6)
    ax.set_ylim(0.6, 1.02)
    ax.set_ylabel("Reported AUC / accuracy\n(different datasets)")
    ax.grid(axis="x", visible=False)
    ax.tick_params(axis="x", labelsize=7)
    ax.annotate(f"{values[-1]:.4f}", (4, values[-1]), xytext=(0, 3), textcoords="offset points",
                ha="center", fontsize=7.5, color=TEXT)
    save(fig, fname)


# ------------------------------------------------------------------ conference figure
def ieee_performance(R, fname="ieee_performance_results.png", rob=None):
    fig, axes = plt.subplots(1, 2, figsize=(7.0, 3.0), gridspec_kw={"width_ratios": [1, 1.2]})
    order = [("B1 Threshold", val(R["baselines"]["B1_threshold_rule"]["roc_auc"])),
             ("B4 Last-frame LR", val(R["baselines"]["B4_last_frame_logreg"]["roc_auc"])),
             ("B2 Mean + LR", val(R["baselines"]["B2_mean_logreg"]["roc_auc"])),
             ("B3 MLP (standard)", val(R["baselines"]["B3_flat_mlp"]["roc_auc"])),
             ("B5 GRU (standard)", val(R["baselines"]["B5_temporal_gru"]["roc_auc"]))]
    if rob is not None:
        order += [("B3 MLP (stabilized)", rob["mlp"]["roc_auc"]["mean"]),
                  ("B5 GRU (stabilized)", rob["gru"]["roc_auc"]["mean"])]
    names, vals = [n for n, _ in order], [v for _, v in order]
    hi = len(vals) - 1
    ax = axes[0]
    ax.barh(names, vals, color=[HIGHLIGHT if i == hi else MUTED for i in range(len(vals))], height=0.6)
    ax.invert_yaxis()
    ax.set_xlim(min(vals) - 0.05, 1.0)
    ax.set_xlabel("ROC-AUC (mean of 5 seeds)")
    ax.grid(axis="y", visible=False)
    ax.set_title("(a) Baseline comparison", loc="left", color=TEXT)
    ax.annotate(f"{vals[hi]:.4f}", (vals[hi], hi), xytext=(-3, 0), textcoords="offset points",
                ha="right", va="center", fontsize=7.5, color="white")
    _traj_panel(axes[1], R, ["abrupt_impersonation", "sophisticated_drift", "presence_absence",
                             "flickering_substitution", "side_monitor_scanning", "phone_usage"],
                "(b) Mean risk trajectories by class")
    axes[1].set_ylabel(r"$\rho_t$")
    axes[1].legend(loc="upper center", bbox_to_anchor=(0.5, -0.24), ncol=3, fontsize=6.5)
    fig.tight_layout()
    save(fig, fname)


def main():
    J, C = load("journal"), load("conference")
    ablation(J)
    baselines(J)
    calibration(J)
    trajectories(J)
    literature_comparison(J)
    if os.path.exists(os.path.join(RES, "failure_cases_journal.json")):
        failure_modes(load("failure_cases_journal"))
    else:
        print("skip failure_modes.png (run extract_failure_cases.py first)")
    rc = os.path.join(RES, "robustness_conference.json")
    ieee_performance(C, rob=load("robustness_conference") if os.path.exists(rc) else None)


if __name__ == "__main__":
    main()
