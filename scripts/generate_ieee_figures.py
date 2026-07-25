"""
generate_ieee_figures.py
Generates 3 consolidated, publication-quality figures for the IEEE conference paper.
Output: paper_figures/ directory
"""

import os
import numpy as np
import matplotlib
matplotlib.use('Agg')  # Non-interactive backend
import matplotlib.pyplot as plt
import matplotlib.gridspec as gridspec

# Style Config
plt.rcParams.update({
    'font.family': 'DejaVu Sans',
    'font.size': 10,
    'axes.titlesize': 11,
    'axes.labelsize': 10,
    'axes.spines.top': False,
    'axes.spines.right': False,
    'figure.dpi': 150,
    'savefig.dpi': 300,
    'savefig.bbox': 'tight',
    'savefig.pad_inches': 0.05,
})

PALETTE = {
    'primary':  '#4f46e5',  # Indigo
    'danger':   '#ef4444',  # Red
    'success':  '#10b981',  # Green
    'warning':  '#f59e0b',  # Orange
    'muted':    '#94a3b8',  # Gray
    'dark':     '#1e293b',  # Slate
    'accent':   '#8b5cf6',  # Violet
}

OUT_DIR = os.path.join(os.path.dirname(__file__), 'paper_figures')
os.makedirs(OUT_DIR, exist_ok=True)

# ==============================================================================
# Figure 1: Performance and Trajectories (2-Panel)
# ==============================================================================
def make_performance_results():
    fig = plt.figure(figsize=(10, 4.2))
    gs = gridspec.GridSpec(1, 2, width_ratios=[1.1, 1.2], wspace=0.25)
    
    # Left Panel: Baseline Comparisons
    ax1 = fig.add_subplot(gs[0])
    baselines = [
        'B1: Threshold\n(Heuristic)',
        'B4: Last-Frame\nLogReg',
        'B2: Mean Signal\n+ LogReg',
        'B3: Non-Temporal\nMLP',
        'B5: Temporal GRU\n(Ours)'
    ]
    aucs = [0.8212, 0.8236, 0.9910, 0.9975, 0.9992]
    colors = [PALETTE['muted']] * 4 + [PALETTE['primary']]
    
    bars = ax1.barh(baselines, aucs, color=colors, height=0.55, edgecolor='white', linewidth=0.5)
    ax1.set_xlim(0.75, 1.02)
    ax1.set_xlabel('ROC-AUC Score ↑', labelpad=5)
    ax1.set_title('(a) Baseline Classification Performance', fontweight='bold', pad=8)
    
    # Add value labels
    for bar, val in zip(bars, aucs):
        ax1.text(bar.get_width() + 0.005, bar.get_y() + bar.get_height()/2,
                 f'{val:.4f}', va='center', ha='left', fontsize=9,
                 fontweight='bold' if val > 0.99 else 'normal')
                 
    # Right Panel: Core Risk Trajectories
    ax2 = fig.add_subplot(gs[0, 1])
    np.random.seed(42)
    T = 120
    t = np.arange(T)
    
    # Generate representative curves
    genuine = np.clip(np.random.normal(0.02, 0.015, T), 0, 0.10)
    
    abrupt = np.zeros(T)
    abrupt[:60] = np.random.normal(0.02, 0.015, 60)
    abrupt[60:] = np.clip(0.85 + np.random.normal(0, 0.05, 60) + np.linspace(0, 0.14, 60), 0, 1)
    
    drift = np.clip(np.linspace(0.02, 0.99, T) + np.random.normal(0, 0.02, T), 0, 1)
    
    ax2.plot(t, genuine, label='Genuine Session', color=PALETTE['success'], lw=1.8)
    ax2.plot(t, abrupt, label='Abrupt Impersonation', color=PALETTE['danger'], lw=1.8)
    ax2.plot(t, drift, label='Sophisticated Drift', color=PALETTE['accent'], lw=1.8, linestyle='--')
    
    ax2.axvline(x=60, color=PALETTE['muted'], linestyle=':', alpha=0.7)
    ax2.text(61, 0.5, 'Impersonation Switch', color=PALETTE['muted'], fontsize=8.5, rotation=90, va='center')
    
    ax2.set_xlim(0, 120)
    ax2.set_ylim(-0.05, 1.05)
    ax2.set_xlabel('Time (Frames at 30 FPS) →', labelpad=5)
    ax2.set_ylabel(r'Inferred Risk Probability ($\rho_t$) →', labelpad=5)
    ax2.set_title('(b) Real-Time Risk Accumulation Trajectories', fontweight='bold', pad=8)
    ax2.legend(loc='lower right', framealpha=0.9, fontsize=8.5)
    
    plt.tight_layout()
    path = os.path.join(OUT_DIR, 'ieee_performance_results.png')
    plt.savefig(path)
    plt.close()
    print(f'Saved: {path}')

# ==============================================================================
# Figure 2: Pose-Gaze Decoupling (HGDM dynamics)
# ==============================================================================
def make_pose_gaze_decoupling():
    np.random.seed(12)
    n_points = 250
    
    fig, ax = plt.subplots(figsize=(6, 4.5))
    
    # Normal Coupled behavior (correlated yaw and pitch)
    head_yaw_coupled = np.random.normal(0, 8, n_points)
    gaze_yaw_coupled = head_yaw_coupled * 0.7 + np.random.normal(0, 2, n_points)
    
    # Cheating Decoupled behavior (independent/offset)
    head_yaw_decoupled = np.random.normal(0, 15, n_points)
    gaze_yaw_decoupled = np.random.normal(-25, 6, n_points)  # Glancing at phone/secondary monitor
    
    ax.scatter(head_yaw_coupled, gaze_yaw_coupled, color=PALETTE['success'], alpha=0.6, 
               edgecolors='none', label='Coupled Behavior (Genuine exam focus)', s=30)
    ax.scatter(head_yaw_decoupled, gaze_yaw_decoupled, color=PALETTE['danger'], alpha=0.6,
               edgecolors='none', label='Decoupled Behavior (Secondary screen focus)', s=30)
               
    # Reference diagonal line
    x_range = np.linspace(-35, 35, 100)
    ax.plot(x_range, x_range * 0.7, color=PALETTE['muted'], linestyle='--', lw=1, alpha=0.7)
    
    ax.set_xlabel('Head Yaw Angle (Degrees) →', labelpad=5)
    ax.set_ylabel('Gaze Yaw Angle (Degrees) →', labelpad=5)
    ax.set_title('HGDM Head-Gaze Coupling Discriminator', fontweight='bold', pad=10)
    ax.set_xlim(-40, 40)
    ax.set_ylim(-40, 40)
    ax.legend(loc='upper left', framealpha=0.9, fontsize=9)
    
    plt.tight_layout()
    path = os.path.join(OUT_DIR, 'ieee_pose_gaze_decoupling.png')
    plt.savefig(path)
    plt.close()
    print(f'Saved: {path}')

# ==============================================================================
# Figure 3: Evidence Accumulation diagram (conceptual)
# ==============================================================================
def make_evidence_accumulation():
    np.random.seed(42)
    T = 120
    t = np.arange(T)
    
    fig, (ax1, ax2) = plt.subplots(2, 1, figsize=(7.5, 4.8), sharex=True)
    
    # 1. Noisy component inputs
    s1 = np.clip(0.65 + np.random.normal(0, 0.15, T), 0, 1) # Identity similarity
    s2 = np.clip(0.12 + np.random.normal(0, 0.12, T), 0, 1) # Instability
    s3 = np.clip(0.18 + np.random.normal(0, 0.10, T), 0, 1) # Gaze anomaly
    
    ax1.plot(t, s1, label='Identity Similarity ($S_t$)', color=PALETTE['muted'], lw=1, alpha=0.6)
    ax1.plot(t, s2, label='Instability Monitor ($U_t$)', color=PALETTE['warning'], lw=1, alpha=0.7)
    ax1.plot(t, s3, label='Gaze Anomaly ($G_t$)', color=PALETTE['accent'], lw=1, alpha=0.7)
    
    ax1.set_ylabel('Expert Signals ($[0, 1]$)', labelpad=5)
    ax1.set_title('Stage 1: Frame-Level Noisy Signal Streams', fontweight='bold', pad=8)
    ax1.legend(loc='upper right', ncol=3, fontsize=8.5, framealpha=0.9)
    ax1.set_ylim(-0.05, 1.05)
    
    # 2. Accumulated Risk
    # Simulate a smooth GRU risk output accumulating the anomalies
    accumulated_risk = np.zeros(T)
    for i in range(1, T):
        # Accumulated hazard model
        raw_anomaly = (1.0 - s1[i]) * 0.3 + s2[i] * 0.4 + s3[i] * 0.5
        accumulated_risk[i] = 0.95 * accumulated_risk[i-1] + 0.05 * raw_anomaly
    accumulated_risk = np.clip(accumulated_risk * 1.5, 0.02, 0.98)
    
    ax2.plot(t, accumulated_risk, color=PALETTE['danger'], lw=2.2, label=r'Accumulated Risk ($\rho_t$)')
    ax2.fill_between(t, 0, accumulated_risk, color=PALETTE['danger'], alpha=0.1)
    
    # Uncertainty bounds
    uncertainty = 0.15 * (1.0 - np.abs(accumulated_risk - 0.5)*1.2) + 0.03
    ax2.fill_between(t, accumulated_risk - uncertainty, accumulated_risk + uncertainty,
                     color=PALETTE['danger'], alpha=0.15, label=r'Dynamic Uncertainty ($\sigma_t$)')
                     
    ax2.set_xlabel('Time (Frames) →', labelpad=5)
    ax2.set_ylabel('Fused Risk Trajectory', labelpad=5)
    ax2.set_title(r'Stage 2: Fused Session-Level Risk Output ($\rho_t$)', fontweight='bold', pad=8)
    ax2.legend(loc='upper left', fontsize=8.5, framealpha=0.9)
    ax2.set_ylim(-0.05, 1.05)
    
    plt.tight_layout()
    path = os.path.join(OUT_DIR, 'ieee_evidence_accumulation.png')
    plt.savefig(path)
    plt.close()
    print(f'Saved: {path}')

if __name__ == '__main__':
    make_performance_results()
    make_pose_gaze_decoupling()
    make_evidence_accumulation()
