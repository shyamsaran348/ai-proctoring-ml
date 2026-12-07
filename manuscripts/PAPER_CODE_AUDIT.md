# Paper ↔ Code Audit (2026-12-03)

This compares what `journal_paper.tex` (7-signal) and `research_paper.tex` (6-signal) say with what the code does. It covers what was fixed in code and which manuscript passages still need a decision from the authors. **No manuscript text was changed.**

Reproduce the numbers below with:

```bash
django_backend/venv/bin/python scripts/validate_deployment_policy.py     # serving-time policy
django_backend/venv/bin/python ml/train_rfe_v5_uncertainty.py            # uncertainty head (writes a new file only)
PYTHONPATH=$(pwd):$(pwd)/django_backend django_backend/venv/bin/python scripts/audit_backend_test_suite.py
```

---

## A. Code changed to match the paper

| Item | Paper | Code before | Code now |
|---|---|---|---|
| EMA damping α (journal §Real-Time Temporal Smoothing) | 0.85 | 0.50, hard-coded in `ml_adapter.py` | 0.85 from `config.yaml → deployment.ema_alpha` |
| Fast-recovery horizon C_t (journal §Fast-Recovery) | 15 frames | 12 frames in the root engine, **absent** in the engine Django actually ran | 15, from config |
| Strictness tiers and σ gate | low 0.98/50, medium 0.95/30, high 0.90/15; σ_gate = 0.25 | matched, but duplicated inline | single source: `config.yaml` + `proctoring_ml_module/deployment_policy.py` |
| One deployed system | — | Django loaded an older copy of `proctoring_ml_module` (no sanitisation, no fast recovery, older RFE weights) | one canonical copy at the project root; model paths resolved against the project root |
| Gaze / head-gaze inputs (GAM, HGDM) | live 6-D gaze features | MediaPipe not installed, so G_t and H_t were a constant 0.5 and PAM's head pose was 0 | MediaPipe 0.10.21 installed; real features |

## B. Code bugs fixed (signal semantics)

PAM, GAM and HGDM output *normal-behaviour* probabilities: training labels are 1 = present / attentive / coupled, and the RFE was trained with genuine P≈0.88, G≈0.88, H≈0.92. Several places treated them as violation probabilities:

1. **Fast-recovery clean condition** `P_t < γ_P ∧ G_t < γ_G` fired when the student was *absent and not looking*. The code now uses `(1−P_t) < γ_P ∧ (1−G_t) < γ_G`. → *The journal's Eq. for Φ_t has the same inversion.* γ_P and γ_G are described as "maximum presence violation / gaze anomaly probability", which only makes sense if they are applied to (1−P_t) and (1−G_t).
2. **Violation labels**: high presence/gaze/head-gaze values were labelled BEYOND_SCREEN_BOUNDARY / OFFSCREEN_GAZE / UNNATURAL_POSTURE. Inverted in code; absence is now checked before identity mismatch.
3. **PAM cold start**: for the first 60 frames PAM returns nothing and the engine substituted P=0.5. Because the RFE was trained with genuine P≈0.88, **P=0.5 alone drives fused risk to 0.9997** for an otherwise perfect session. The code now uses the observed face-detection rate over the partial window (analogous to the LDD zero-padding cold start the paper describes). Live first-frame risk for an honest student went from 0.28 to 0.04. Placeholders of 0.5 for G/H/A have negligible effect (risk 0.0008 → 0.0116), so they were left as they are.

## C. Discrepancies that need an author decision (not changed)

1. **The uncertainty head is not trained.** The papers describe an RFE that predicts a Gaussian over the risk logit (μ_t, log σ_t²) with learned aleatoric uncertainty. The deployed model (`uc5_risk_gru_v3.pth`, from `ml/train_rfe_v4.py`) is trained with BCE on μ only. Its log-variance weights are ~1e-33, so **σ_t ≡ 1.0** for every input. No script in the repo has a Gaussian/NLL loss.
   - Consequence in deployment: σ_t > 0.25 always, so the uncertainty gate never opens, strikes never accumulate and automated warnings/termination never trigger. The system fails safe, toward human review.
   - Attempted fix (`ml/train_rfe_v5_uncertainty.py`, heteroscedastic MC likelihood, same data, split and architecture): σ is learned (0.68–0.89) and ECE improves (0.000562 → 0.000105). **But σ does not respond to added sensor noise and never goes below 0.25.** The v4 synthetic data is perfectly separable (ROC-AUC 1.000), so there is no aleatoric ambiguity to learn. Supporting the uncertainty claims needs training data with genuinely ambiguous sessions. The v5 weights are **not** deployed.
2. **The acoustic expert (AAM) is not implemented as described.** The journal describes an LSTM over 13-D MFCCs with waveform augmentation (SNR 10 dB …) and an individual ROC-AUC of 0.700. In the code:
   - the client sends a single RMS-volume value per frame;
   - there is no AAM training script;
   - there are no weights (`uc6_audio.pth` does not exist).

   The engine previously used a randomly initialised LSTM. It now emits a neutral 0.5 with a loud-volume override, and logs a warning. The RFE evaluation itself is unaffected, because it samples A_t synthetically.
3. **"Temporal Smoothing and Strictness Validation" numbers** (ρ₁ = 0.5669, ρ₂ = 0.6572, ρ₁ˢ = 0.1708, ρ₅ˢ = 0.5213, ρ₁₂ˢ = 0.8458). No script in the repo produces them, and they are arithmetically inconsistent with α = 0.85: one EMA step from 0 on ρ = 0.5669 gives 0.085, not 0.1708 (0.1708 fits α ≈ 0.70). Reproducible replacement from `validate_deployment_policy.py` (seed 7, deployed weights, α = 0.85):
   - EMA after anomaly onset: +1 → 0.0037, +5 → 0.1097, +12 → 0.6965. Maximum EMA during the genuine lead-in is 0.0435.
   - The EMA crosses θ after 19 (high), 24 (medium) and 29 (low) frames.
   - Strikes with the model's σ: 0 in every tier (see C1). With the gate open, K is reached at +33 / +53 / +78 frames.
4. **Fast recovery does not trigger on the paper's own signal distribution.** γ_S = 0.70 sits just below the genuine identity mean (0.74 ± 0.08 in the RFE generator), so 15 consecutive clean frames practically never occur. Risk stays at ≈0.999 for 40 genuine frames after an anomaly. Live webcam self-similarity is ≈0.91, so it does trigger in practice, but the paper cannot show recovery with its current evaluation.
5. **Frame-rate assumptions conflict.** The recovery horizon is justified as "15 frames ≈ 4 s at 4 FPS", but the strike tiers ("50 frames ≈ 2–3 min", "15 frames ≈ 30 s") imply about 0.3–0.5 FPS. The deployed client samples every 1.5 s (≈0.67 FPS), so 15 recovery frames ≈ 22 s.
6. **Head-gaze table semantics.** The journal's benchmark table lists H_t genuine N(0.12, 0.08) / anomalous N(0.35, 0.15) (high = anomalous). The deployed HGDM outputs high = normal, and the RFE was trained with genuine H ≈ 0.92.
7. **Reported headline metrics vs current artifacts.** The papers report ROC-AUC 0.9987 / 0.9992 and ECE 0.0072, which come from Phase-13 artifacts (`calibration_results.txt`). The currently deployed RFE recipe (v4) reaches ROC-AUC 1.000 on its own data, and the uncommitted `7signal_results.txt` changed ECE 0.000141 → 0.000562 after a retrain on Jul 27. The paper should state which model and dataset produced each number.

---

## D. Provenance of the headline results (found 2026-12-04; author decision needed)

The tracked result artifacts show that the headline numbers in **both** papers come from a **4-signal** experiment (S, U, P, D), not from the 6-signal (conference) or 7-signal (journal) system they are attributed to:

| Reported in paper | Value | Source artifact | Model inputs |
|---|---|---|---|
| Session ROC-AUC / PR-AUC / Brier (abstracts, results, conclusions) | 0.9987 / 0.9988 / 0.0126 | `ml/uc5_risk_fusion/noisy_ablation_results.txt` ("Full 4-Signal Baseline") | 4 (`RiskFusionGRU(input_dim=4)`) |
| Leave-one-out ablation (conference: "full 6-signal system"; journal Table `tab:ablation`: "Full (7-signal)") | −IDE .9972, −IIM .9921, −PAM .9923, −LDD .9547 | same file | 4 |
| Journal ablation row −AAM | .9960 / ΔAUC −.0027 | **no artifact in the repository** | — |
| Journal ablation: GAM / HGDM rows | — | absent (the 4-signal run cannot ablate them) | — |
| Baseline comparison B1–B5 | e.g. B1 0.8212, B3 0.9969 | `ml/uc5_risk_fusion/baseline_comparison_results.txt` | 4 |
| Calibration ECE / Brier / Rel. / Res. | 0.0072 / 0.0126 / 0.0015 / 0.2384 | `ml/uc5_risk_fusion/calibration_results.txt` (`evaluate_calibration.py`) | 4 |

The 7-signal model actually deployed (`train_rfe_v4.py`) scores ROC-AUC 1.000 on its own generator, which is a different and trivially separable dataset.

Options:
1. **Re-run the evaluations on the 6- and 7-signal pipelines** (ablation, baselines, calibration) on a dataset with realistic class overlap, then replace the numbers. This is the most defensible option, and the only one that keeps the papers' central claims.
2. **Relabel** the reported results as a 4-signal (S, U, P, D) study. Drop the −AAM row, and state that GAM/HGDM/AAM contributions are not quantified. This is accurate, but weakens the 6/7-signal narrative.

Either way, the journal's −AAM ablation row (.9960) should not be published as it stands.


## E. Resolution of §D: experiments re-run (2026-12-05)

The author chose option 1 and also asked for a robustness check (option 3: "do both").

**Pipeline (all seeded, reproducible):**

| Step | Script | Output |
|---|---|---|
| 6-/7-signal datasets (5,000 sessions each, balanced) | `ml/uc5_risk_fusion/generate_multisignal_dataset.py` | `datasets/multisignal_{visual6,av7}.npz` |
| Main results, standard recipe (Adam, cosine, 60 epochs), 5 seeds | `ml/uc5_risk_fusion/run_paper_experiments.py` | `paper_results/{reproduction,conference,journal}.json` |
| Robustness: stabilized recipe (validation early stopping, clipping), GRU and MLP | `ml/uc5_risk_fusion/run_robustness_recipe.py` | `paper_results/robustness_{conference,journal}.json` |
| Failure cases (seed-42 journal model; identity-checked against the run) | `ml/uc5_risk_fusion/extract_failure_cases.py` | `paper_results/failure_cases_journal.json` |
| Results figures | `scripts/generate_results_figures.py` | `manuscripts/figures/*.png` |

**Reproduction check:** the original 4-signal experiment, re-run with the same code path, gives 0.99867 for seed 42, matching the published 0.9987. The 5-seed mean is 0.9985 ± 0.0002.

**What changed in the papers:**
- All headline, ablation, baseline, calibration, noise, sequence-length, trajectory and per-component numbers.
- The dataset descriptions: the fusion data is procedural expert-output streams. The VGGFace2 claim is kept only for IDE training, which the repo supports.
- Narrative claims that the new results do not support, revised as follows:
  - the GRU beats the flat MLP only under the stabilized recipe;
  - test-time noise robustness is poor;
  - the GRU is not the best calibrated under the standard recipe;
  - acoustic anomalies are the weakest class.

**Still unsourced (not changed, flagged to the author):**
- The expert training hyper-parameters (triplet margin, BiLSTM sizes, GPU hardware).
- The "Recorded Video Dataset" for PAM: no trace in the repo, so it was removed from the fusion-data description.

## F. Complexity tables re-measured (2026-12-07)

The tables are now produced by `ml/benchmark_latency.py`, with its output in `ml/uc5_risk_fusion/paper_results/latency.json`.

**How the timings were measured**
- Each model loads its deployed checkpoint.
- It runs on exactly the input window the live engine feeds it every frame. The windows are listed in the script header, and the RFE window is its full 300-frame buffer.
- The timed region is the forward pass alone: batch 1, under `no_grad`.
- Each component was timed for 200 calls in each of 5 interleaved rounds. The table reports the median of the 5 round medians.
- Hardware and software: Apple M1, one thread, PyTorch 2.2.2.
- The paper numbers use the single-thread figures, which varied little across rounds. For example, the face embedder (IDE) ranged from 55.6 to 60.6 ms.
- Other processes were busy while it ran (load average 7.8 at the start). The 8-thread figures in the JSON are stored but not cited in either paper, because contention with those processes may have distorted them.

**What changed in the papers**

| | Old | New |
|---|---|---|
| Total latency, journal | 85.08 ms | 90.05 ms |
| Total latency, conference | 82.66 ms | 88.18 ms |
| IDE latency | 47.75 ms | 55.87 ms |
| PAM params | 136.3K | 37.0K |
| GAM params | 58.2K | 136.3K |
| HGDM params | 62.1K | 136.8K |
| AAM params | 5.8K | 4.5K |
| RFE params | 3.7K / 4.2K | 4.0K (7-signal) / 3.9K (6-signal) |
| GAM and HGDM size | 0.24–0.25 MB | 0.53 MB |
| Total size, journal / conference | 95.9 / 95.88 MB | 96.4 / 96.42 MB |
| Total params, both papers | 25.14M / 25.13M | 25.19M |

**Prose updates**
- The IDE share of latency is now 62.0% in the journal (was 57.8%).
- The IDE share of parameters is now 95.4% (was 95.6%).
- The conference paper's non-IDE latency is now 32.31 ms (was 34.91 ms).

**Caveats noted in the tables**
- No trained AAM checkpoint exists (`uc6_audio.pth`). AAM is timed with initialised weights, and its size is the fp32 weight size; the journal table has a footnote saying this.
- The conference 6-signal RFE has no saved checkpoint, so its size is likewise the fp32 weight size.
