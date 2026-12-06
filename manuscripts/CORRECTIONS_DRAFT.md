# Draft Manuscript Corrections: for author review

**Status (2026-12-04):** C1 (Option A), C2 (Option A, except the ablation sentence), C3, C4, C5, C6, C7 (caption note), C8 (resolved: every RFE trainer uses final-step, unweighted BCE) and C10 have been **applied** to both `.tex` files, and both PDFs were recompiled. Schematic figures (`evidence_flow`, `evidence_accumulation`, `ieee_evidence_accumulation`) are now captioned as illustrative, because their risk and σ curves come from hand-written formulas, not model output.

**C9 applied (2026-12-05).** The author chose to re-run all experiments (option 1 in `PAPER_CODE_AUDIT.md` §D) and to report a stabilized-recipe robustness check alongside them. Every fusion number in both papers is now produced by `ml/uc5_risk_fusion/run_paper_experiments.py` and `run_robustness_recipe.py`, and is read from `ml/uc5_risk_fusion/paper_results/*.json`. See `PAPER_CODE_AUDIT.md` §E.
Evidence for every item is in `PAPER_CODE_AUDIT.md`. Line numbers refer to the files as of commit `aa0cddfc`.

Each item has a **severity**:
- **Must fix:** the text describes something the code or data do not do.
- **Should fix:** internal inconsistency or a value that cannot be reproduced.
- **Clarify:** wording only.

Two items (C1, C2) need a decision between *revising the claim* and *doing the missing work*. Both options are drafted.

---

## C1. Uncertainty-aware RFE: **Must fix** (decision needed)

The deployed RFE never trains the log-variance output, so σ_t ≡ 1.0. A heteroscedastic retrain (`ml/train_rfe_v5_uncertainty.py`) learns σ, but σ does not respond to sensor noise, because the synthetic data is perfectly separable.

**Option A: revise the claims (no new experiments).**

Journal, abstract (l. 52). Replace
> Crucially, the model utilizes an uncertainty-aware formulation that outputs a probability distribution over the session risk, providing both a continuous risk probability and an explicit prediction confidence metric to distinguish genuine violations from ambient sensor noise.

with
```latex
The fusion head is parameterized as a Gaussian over the risk logit, providing an architectural interface for a per-frame confidence estimate alongside the continuous risk probability; learning this confidence from data is identified as future work.
```

Journal, §Epistemic and Aleatoric Uncertainty Disentanglement (l. 325). Replace the paragraph with
```latex
The Gaussian parameterization in Eq.~\eqref{eq:uncertainty_proj} reserves a log-variance output intended to capture \emph{aleatoric uncertainty} (sensor noise from poor webcam resolution, lighting occlusion, or dropped frames). In the present study the RFE is optimized with the risk objective of Eq.~\eqref{eq:loss} only, so $\log\sigma_t^2$ receives no training signal and $\sigma_t$ is not yet informative. Learning $\sigma_t$ requires a heteroscedastic objective together with training data that contains genuinely ambiguous sessions; with the procedurally generated sessions used here, which are almost perfectly separable, a heteroscedastic variant learned non-trivial but noise-insensitive variances (Appendix/Supplement). We therefore treat calibrated aleatoric uncertainty as future work, and the deployed system routes all automated flags to human review.
```

Journal, §Real-Time Temporal Smoothing → *Aleatoric Uncertainty Gate* (l. 368–375). Add after the gate definition:
```latex
Because $\sigma_t$ is not yet learned (Sec.~\ref{...}), the gate is currently conservative: it suppresses automated strike accumulation entirely, so all enforcement decisions are deferred to a human proctor.
```

Conference paper: the same claim appears at l. 38 (abstract), l. 134, l. 299 and l. 311. Apply the same softening there ("provides an interface for", "future work").

**Option B: make the claim true (new experiments).** Add ambiguous sessions to the generator (label noise, overlapping class means, noise-burst segments on genuine sessions). Retrain with the heteroscedastic loss in `train_rfe_v5_uncertainty.py`. Then report (i) σ for clean vs. noisy genuine sessions and (ii) the false-strike rate with the gate on and off. If σ separates them, keep the current text and add these results. This also changes the RFE weights, so every RFE metric must be re-run.

---

## C2. Acoustic Anomaly Model (AAM): **Must fix** (decision needed)

The code feeds the AAM one RMS-amplitude value per frame. No MFCC pipeline, AAM training script or trained weights exist. The paper describes 13-D MFCCs, waveform augmentation and an individual AUC of 0.700.

**Option A: describe what exists.**

Journal, l. 158. Delete the *Acoustic Perturbations* bullet, or rewrite it as:
```latex
\item \textbf{Acoustic Signal}: The client computes a per-frame root-mean-square amplitude of the microphone stream, normalized to $[0,1]$. Spectral (MFCC) features and waveform-domain augmentation are left to future work.
```

Journal, l. 286. Replace "processes the raw audio frame sequence $A_t^{\mathrm{raw}}$ to extract … vocal frequency spikes and environment decibel shifts" with
```latex
processes the sequence of normalized microphone RMS amplitudes $A_t^{\mathrm{raw}}\in[0,1]$ to produce an acoustic anomaly score:
```

Journal, l. 509. Replace with
```latex
\item \textbf{AAM}: A hidden-dimension 32 LSTM over the normalized amplitude sequence. In the reported experiments the acoustic channel $A_t$ is sampled from the procedural distributions in Table~\ref{tab:benchmarks}; a trained acoustic front end is future work.
```

Journal, Table (l. 442), AAM individual AUC **0.700**: remove it (replace with "--"), unless the script that produced it can be located.

Journal, ablation discussion (l. 533). Add one sentence:
```latex
Note that this ablation measures the contribution of the \emph{synthetic} acoustic channel to the fusion model; it does not evaluate a trained acoustic detector.
```

**Option B:** implement and train the MFCC AAM as described. This needs audio capture in the client (not only RMS), a labelled audio dataset and a training script.

---

## C3. Fast-recovery clean condition: **Must fix**

PAM and GAM output presence and attentiveness probabilities (training labels 1 = present / attentive). The condition as written fires when the student is *absent*. The code was corrected to use violation probabilities.

Journal, l. 390–393. Replace
```latex
    \Phi_t = (S_t > \gamma_S) \land (P_t < \gamma_P) \land (G_t < \gamma_G)
\end{equation}
where $\gamma_S = 0.70$ is the minimum identity similarity, $\gamma_P = 0.60$ is the maximum presence violation probability, and $\gamma_G = 0.70$ is the maximum gaze anomaly probability.
```
with
```latex
    \Phi_t = (S_t > \gamma_S) \land (1 - P_t < \gamma_P) \land (1 - G_t < \gamma_G)
\end{equation}
where $P_t$ and $G_t$ are the presence and attentiveness probabilities produced by PAM and GAM, so $1-P_t$ and $1-G_t$ are the corresponding violation probabilities; $\gamma_S = 0.70$ is the minimum identity similarity, $\gamma_P = 0.60$ the maximum presence-violation probability, and $\gamma_G = 0.70$ the maximum gaze-violation probability.
```

---

## C4. "Temporal Smoothing and Strictness Validation" numbers: **Should fix**

No script produces the current values (ρ₁ = 0.5669, ρ₂ = 0.6572, ρ₁ˢ = 0.1708, ρ₅ˢ = 0.5213, ρ₁₂ˢ = 0.8458). They are also inconsistent with α = 0.85: one EMA step from 0 on ρ = 0.5669 gives 0.085.

Proposed replacement for l. 754–758, generated by `scripts/validate_deployment_policy.py` (seed 7, deployed RFE weights, α = 0.85):
```latex
We replay a seeded synthetic stream (20 genuine frames, 40 frames of sustained anomaly, 40 genuine frames; per-signal AR(1) trajectories drawn from the RFE training distributions) through the deployed RFE and serving policy (\texttt{scripts/validate\_deployment\_policy.py}). The raw GRU output reacts within a few frames of anomaly onset ($\rho = 0.0044$, $0.4987$, $0.9991$ at frames $+1$, $+5$, $+12$), whereas the EMA-filtered trajectory rises gradually ($\rho^{\mathrm{smoothed}} = 0.0037$, $0.1097$, $0.6965$ at the same frames), and never exceeds $0.044$ during the genuine lead-in. The smoothed risk crosses the activation threshold after 19 (High), 24 (Medium) and 29 (Low) frames of sustained violation. With the uncertainty gate open, the strike limit is reached after 33, 53 and 78 frames respectively; with the current RFE (Sec.~C1) the gate keeps the strike count at zero, deferring all enforcement to the proctor.
```
Re-run the script after any change to the RFE weights or the `deployment:` block of `config.yaml`.

---

## C5. Frame-rate assumptions: **Should fix**

l. 379–381 give strike limits as minutes (50 frames ≈ 2–3 min, 30 frames ≈ 60–90 s, 15 frames ≈ 30 s), which implies about 0.3–0.5 FPS. l. 403 says 15 frames ≈ 4 s "at 4 FPS". The deployed client samples one frame every 1.5 s (≈ 0.67 FPS). Pick one rate and state it once. At the deployed rate:
- strike limits: 50 frames ≈ 75 s, 30 frames ≈ 45 s, 15 frames ≈ 22 s (lower bounds; frames skipped while the server is busy lengthen them);
- recovery horizon: 15 frames ≈ 22 s.

Suggested sentence for §Real-Time Temporal Smoothing:
```latex
All frame counts below refer to the deployed sampling interval of 1.5\,s per frame ($\approx$0.67\,FPS).
```
Then update the parentheticals on l. 379–381 and l. 403 to match.

---

## C6. Fast recovery on the paper's own data: **Should fix**

With γ_S = 0.70 and genuine identity similarity distributed as 0.74 ± 0.08, fifteen consecutive clean frames almost never occur in the evaluation data. In the replay, risk stays at ≈ 0.999 for 40 genuine frames after the anomaly, with no recovery. Add a limitation sentence to l. 407:
```latex
The recovery horizon and $\gamma_S$ were calibrated on live webcam sessions, where self-similarity is typically above $0.9$; under the synthetic identity distribution of Sec.~\ref{...} ($0.74\pm0.08$) the clean condition is rarely sustained for $C_t\ge15$ frames, so the recovery mechanism is not exercised by the offline evaluation.
```
Alternatively, report a recovery experiment on live sessions.

---

## C7. Head-gaze benchmark semantics: **Should fix**

Table `tab:benchmarks` (l. 468): H_t genuine N(0.12, 0.08), anomalous N(0.35, 0.15) means high = anomalous. HGDM outputs high = normal (label 1 = coupled), and the RFE was trained with genuine H ≈ 0.92. Either invert the row to match the model, or state explicitly that this table uses a "decoupling score" (1 − HGDM output). The same check applies to the P_t and G_t rows, which are already high = normal (consistent).

---

## C8. Loss function vs. trainer: **Should fix / verify**

Eq. (loss) (l. 318–321) is a per-timestep, class-weighted BCE averaged over T. `ml/train_rfe_v4.py`, which produced the deployed model, uses unweighted BCE on the final timestep only, on a balanced dataset. Confirm which trainer produced the reported metrics. Either align the equation with that trainer, or state that the deployed model uses the final-step variant.

---

## C9. Provenance of headline metrics: **Should fix**

The abstract and results report ROC-AUC 0.9987 / 0.9992, Brier 0.0126 and ECE 0.0072, from Phase-13 artifacts (`ml/uc5_risk_fusion/calibration_results.txt`). The currently deployed RFE recipe reaches ROC-AUC 1.000 on its own generator. Add a sentence or table note naming the model and dataset behind each reported number, so reviewers cannot mistake the evaluated model for the deployed one.

---

## C10. Abstract component list: **Clarify**

Journal abstract (l. 52) says "eight neural components: a static face embedder, six specialized temporal experts monitoring identity stability, student presence, head-gaze dynamics, long-horizon identity drift, and acoustic abnormalities, and a central recurrent fusion engine". The count of eight is right (IDE + six experts + RFE), but the list names only five experts: gaze attentiveness (GAM) is missing. Suggested:
```latex
The system integrates eight neural components: a static face embedder, six specialized temporal experts monitoring identity stability, student presence, long-horizon identity drift, gaze attentiveness, head-gaze dynamics, and acoustic abnormalities, and a central recurrent fusion engine.
```
Elsewhere the paper speaks of *seven signals*, which is consistent: the IDE similarity plus the six experts feed the RFE.
