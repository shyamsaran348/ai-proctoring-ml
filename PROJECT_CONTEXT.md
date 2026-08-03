# Project Sentinel: AI-Proctoring Platform Context & Core Objectives

This document outlines the detailed system objectives, core architecture, multi-modal machine learning signals, complete system feature set, IFFP/IFSP proposal mappings, and future roadmap. It is maintained in the root directory to provide team members or AI systems with complete context.

---

## 1. Core Project Objectives

The overarching goal of **Project Sentinel** is to deliver a highly accurate, fair, and secure environment for online assessments. It addresses three major flaws of traditional proctoring systems: strictness-induced student anxiety (false-positive triggers), static rigid compilers, and lack of real-time supervisor controls.

### 🎯 Objective 1: Temporal Multi-Modal Threat Synthesis
Traditional proctoring platforms evaluate frames statically. Looking away for a second or shifting position can flag a student as "cheating." Sentinel uses a **temporal sequence approach**:
*   Continuous facial landmarks, pupil gaze vectors, coordinate drift, and ambient volume (decibel levels) are evaluated.
*   These are fed into a **Gated Recurrent Unit (GRU)** network that accumulates threat evidence over time.
*   This creates a cumulative risk profile $R_t \in [0, 100]$ which adjusts dynamically as the student returns to normal behavior, eliminating instant triggers and false flags.

### 🎯 Objective 2: Student Fairness and Anti-Anxiety Guardrails
Sentinel aims to maintain a healthy exam environment by ensuring proctoring is not overly punitive.
*   The platform implements **cumulative thresholds** instead of static rules.
*   Warnings are sent via overlays only when suspicious behavior persists over multiple frame steps.
*   This ensures natural shifts, lighting adjustments, or brief distractions do not trigger false alerts.

### 🎯 Objective 3: Supervisors' Live Overwatch & Remote Intervention
Sentinel equips supervisors with an interactive command center to manage live active sessions:
*   Real-time Server-Sent Events (SSE) stream alerts immediately to the faculty.
*   **Intervention Panel:** Enables supervisors to push live commands (Warnings, Pause, Resume, or Disqualify/Terminate) directly to the student's exam browser.

### 🎯 Objective 4: Sandboxed Multi-Language Compiler Grader
Exams require reliable code execution sandboxes.
*   Supports execution of multiple languages: **Python, JavaScript, C, C++, and Java**.
*   Validates input cases against hidden test cases using dynamically compiled execution runners, and prints outputs in standard formats.

### 🎯 Objective 5: Robust Identity MFA & Onboarding
*   Initial setup requires facial reference registration (onboarding).
*   Sentinel uses a **One-Shot Identity Embedder (ResNet-50)** to compare the student's live face against the enrolled reference profile before unlocking the exam workspace, preventing impersonation.

---

## 2. System Architecture

The platform is designed as a decoupled client-server web application:

*   **Frontend (React SPA):** A modern Vite React SPA (`/react_frontend`) styled with Tailwind CSS, utilizing a clean, light/default layout. Handles webcam video frame acquisition, Canvas rendering, and bounding box drawing, and contains the multi-tab student Exam Arena (MCQs, Coding IDE, subjective Essays).
*   **Backend (Django REST Server):** Serving API requests, executing sandbox compilers, persisting session telemetry logs, and hosting SSE channels.
*   **ML Engine (7-Signal Core):** PyTorch implementation (`/proctoring_ml_module`) that processes frame landmarks and audio streams to evaluate risk sub-scores.

---

## 3. The 7-Signal Machine Learning Pipelines

Sentinel processes frames through seven distinct signal pathways:

| Sub-Score | Component Name | Underlying Architecture | Purpose |
| :--- | :--- | :--- | :--- |
| **UC1** | Identity Embedder | ResNet-50 | Calculates cosine similarity between live face and onboarding reference profile. |
| **UC2** | Instability Tracker | LSTM | Monitors frame-to-frame coordinate volatility to detect sudden switches. |
| **UC3** | Face Presence | Bounding Box Cascade | Detects missing faces or multi-face presence in the frame. |
| **UC4** | Drift Detector | Baselines Offset | Measures physical offsets from the central camera anchor points. |
| **UC5** | Gaze Tracker | GAM (Gaze Attention Model) | Infers eye looking angles to detect off-screen looking. |
| **UC6** | Head Pose Estimator | HGDM (Head Gaze Decoupling) | Extracts Euler angles (yaw, pitch, roll) of head orientation. |
| **UC7** | Audio Anomaly / Fusion | GRU + dB Analyzer | Monitors sound levels and aggregates all signals UC1–UC6 into the final risk score. |

---

## 4. Complete System Feature Set

### A. Student-Facing Features (Exam Arena & Workspace)
1.  **Multi-Modal Biometric Onboarding:** 
    *   Walks the student through a webcam calibration step.
    *   Captures, crops, and registers their primary face image to initialize their profile template.
2.  **Webcam MFA Face Verification:**
    *   Runs a ResNet similarity check against the master onboarding picture before initiating any exam, locking the entry gateway on mismatch.
3.  **Modern Glassmorphic Tabbed Workspace:**
    *   Allows seamless tab-switching between different assessment types: Coding IDE, Multiple-Choice Quiz Sheets, and Subjective Essay writing blocks.
4.  **Sandbox Statically-Typed Coding IDE:**
    *   Supports programming in **C, C++, Java, JavaScript, and Python 3**.
    *   Equipped with a modern CodeMirror 6 code editor complete with syntax highlight groups, line numbering, and bracket matchers.
    *   **Live Test Grader:** Students can run their solutions against dynamic inputs. Results display compiler outputs, execution speed metrics, and test-case verification badges.
5.  **Interactive MCQ Quiz Panel:**
    *   Card-based navigation lists showing unvisited, answered, and skipped question indexes.
    *   **Auto-Save Uplink:** Answers are automatically synced in the background to the server database as they are clicked, preventing progress loss on disconnects.
6.  **Floating Virtual Calculator:**
    *   An embedded mathematical grid calculator inside the `ExamArena.jsx` workspace header, enabling students to execute arithmetic computations without leaving the browser viewport (avoiding window-focus violations).

### B. Supervisor-Facing Features (Command Center & Overwatch)
1.  **Analytical Overview Statistics:**
    *   Aggregates totals for active exam entries, database question pools, and flagged high-risk cheating sessions.
2.  **Live Proctor Alerts Stream (SSE):**
    *   Uses Server-Sent Events to push real-time toast alerts to the supervisor's monitor when a student triggers a high risk index.
    *   Highlights the student's entry row in the monitoring table.
3.  **Real-Time Student Interventions:**
    *   Allows supervisors to push direct messages, warning popups, or custom instructions to the student's exam viewport.
    *   Enables supervisors to **Pause** the student's timer and disable their inputs, **Resume** their access, or **Disqualify** them immediately.
4.  **Evidence-Based Deep Dive Modal:**
    *   Displays a timestamped history timeline containing the precise risk indicators and sub-signal scores (UC1–UC6) for every flagged point.
    *   **Evidence Snapshot Gallery:** Displays images captured by the proctoring camera when anomalies are detected, providing concrete proof of cheating.
5.  **Assessment Vault & Designer:**
    *   Create exams, coding questions (with JSON formats, time boundaries, sample cases), and MCQ options.
    *   Provides a drag-and-drop sortable designer interface to select and assign questions to contests.
6.  **PDF Evidence Report Exporter:**
    *   Generates a print-ready PDF containing the candidate's metrics, risk charts, and timeline records for academic tribunals.

### C. Security and Infrastructure Features
1.  **Remote Code Execution (RCE) Sandbox Protection:**
    *   An integrated keyword-parsing scanner inside the compiler endpoint (`django_backend/exams/views.py`) that analyzes local test-case execution inputs for system-level keywords (`subprocess`, `os.system`, `os.fork`, `child_process`, `fs`, `Runtime`) and blocks execution, preventing server code injection compromises.
2.  **Clipboard Cut-Copy-Paste Interceptor:**
    *   A global event interceptor in `ExamArena.jsx` that blocks clipboard operations (`copy`, `cut`, `paste`) inside the exam workspace, raises an on-screen warning toast, and logs a `CLIPBOARD_ACCESS` violation.
3.  **Multi-Monitor Display Guard:**
    *   A validation block in `PreFlightCheck.jsx` that queries `window.screen.isExtended` to prevent candidates from starting any exam while secondary or extended displays are connected.
4.  **Dual-Stage Biometric Authentication:**
    *   **Stage 1 (Pre-Exam Gateway):** Compares the pre-exam snapshot against the registered onboarding photo using a lenient `0.45` similarity threshold.
    *   **Stage 2 (Live Proctoring):** Uses the pre-exam snapshot as the static anchor template, running live proctoring checks against a strict `0.70` similarity drift threshold to prevent mid-exam student impersonation.
5.  **MCQ Answer Leak Prevention:**
    *   Uses custom `MCQQuestionClientSerializer` filtering. Student endpoints only load question text and possible choices, keeping correct answer indexes hidden inside backend validation routines.
6.  **CSRF Protection Bypass on APIs:**
    *   Ensures headless frame-upload endpoints handle high-speed POST uploads without token validation bottlenecks.
7.  **Route Consolidation Wrapper:**
    *   Django URL handler serves the compiled SPA static assets directly on root paths, eliminating complex template mismatches.

---

## 5. Internally Funded Project Mappings (IFFP & IFSP 2024)

This software represents the complete working prototype of the examination portal sponsored by the **SSN College of Engineering**.

### A. Internally Funded Faculty Project (IFFP-2024)
*   **Approved Budget:** 2 Lakhs (covering GPU resources and SCIE journal publication APCs)
*   **Timeline:** 24 Months
*   **Guides / PIs:**
    *   **Dr. M. Mohamed Iqbal**, Assistant Professor (Grade 1), Information Technology
    *   **Dr. N. Kalaichelvi**, Assistant Professor (Grade 1), Information Technology

### B. Internally Funded Student Project (IFSP-2024)
*   **Approved Budget:** 30,000 INR (split: Google Colab Pro License for model training = 26,000; Camera Module = 2,000; Headset with Mic = 2,000)
*   **Student Team (II Year IT):**
    *   **Santhosh L** (Team Head) - Roll No: 3122 23 5002 111
    *   **Shyam Saran P** - Roll No: 3122 23 5002 123
    *   **Thaheera N** - Roll No: 3122 23 5002 145
    *   **Shyaam Sundar M** - Roll No: 3122 23 5002 122

### C. Core Novelty & Target Milestones
1.  **AI Invigilation Platform:** The completed webcam face scan (UC1), Euler head orientation angles tracker (UC6), and pupil gaze vector tracker (UC5) satisfy the proposal's multi-modal motion tracking objective.
2.  **UI Tech Stack Transition:** The initial project design proposed Django Template rendering for user interfaces, which was successfully upgraded in the student proposal (IFSP) to utilize **JavaScript and ReactJS** for a highly responsive, modern frontend experience.
3.  **Automatic Evaluation of Theory-Based Answer Scripts:**
    *   *Implementation:* The codebase features the backend model `EssaySubmission` and view endpoint `/upload_essay/` configured to parse uploaded candidate PDFs.
    *   *Multimodal LLM Grader:* Integrated `essay_evaluator.py` utilizing Gemini 1.5 Flash's native capabilities to analyze candidate scripts (PDF/image) directly against a strict JSON schema (grading Relevance, Technical Depth, Clarity, Grammar Errors list, and scoring Justification).

---

## 6. Academic Publications Division

To ensure a successful dual-publication strategy without self-plagiarism warnings:
*   **IEEE Conference Paper (`research_paper.tex`):** Represents the **6-signal visual-only** engine (IDE, IIM, PAM, LDD, GAM, HGDM), establishing the baseline performance metrics of spatial temporal aggregation.
*   **Journal Paper (`journal_paper.tex`):** Represents the complete **7-signal engine** (adding the Acoustic Anomaly Model - AAM), extending the baseline to multi-modal audio-visual proctoring.
*   The system architecture figures are customized programmatically: `system_architecture.png` (7-signals for Journal) and `ieee_architecture.png` (6-signals for IEEE paper) are compiled via `generate_architecture_diagrams.py`.
