# Detailed Setup and Run Guide

This guide provides step-by-step instructions for your team members to set up, run, and test the **Temporal Behavioral Inference Engine (TBIE) AI Proctoring Platform** locally.

## Prerequisites
- **Operating System:** Linux, macOS, or Windows (WSL2 recommended for native performance).
- **Python Version:** Python 3.10 or higher.
- **Webcam:** Required for testing the live proctoring features.

## Step 1: Extract the Project
Unzip the provided project archive into your desired workspace directory.
```bash
unzip ai-proctoring-ml.zip
cd ai-proctoring-ml
```

## Step 2: Virtual Environment Setup
It is highly recommended to use a virtual environment to manage dependencies and avoid conflicts with your system's Python packages.

```bash
# Create a virtual environment named 'venv'
python3 -m venv venv

# Activate the virtual environment
# On macOS/Linux:
source venv/bin/activate
# On Windows:
# venv\Scripts\activate
```

## Step 3: Install Dependencies
All versions are pinned in `django_backend/requirements.txt` (verified together on Python 3.12):

```bash
python -m pip install -r django_backend/requirements.txt
```

Notes:
- **MediaPipe is pinned to 0.10.21** — the last release with the `mp.solutions` FaceMesh API that the gaze extractor uses (0.10.30+ removed it). It requires `numpy<2` and `protobuf<5`; the Google client libraries are pinned to versions compatible with that.
- MediaPipe depends on `opencv-contrib-python`. **Do not also install `opencv-python` or `opencv-python-headless`** — they overwrite the same `cv2` module.
- Use `python -m pip` rather than a bare `pip` if your venv was moved or copied (the `pip` launcher script keeps the old interpreter path).

## Step 4: Verify Machine Learning Weights
Before starting the backend, verify that the `proctoring_ml_module/models/` directory contains the required pre-trained PyTorch weight files:
- `uc1_resnet_embedder.pth`
- `uc2_lstm.pth`
- `presence_model.pth`
- `uc4_drift_model.pth`
- `gam_model.pth`
- `hgdm_model.pth`
- `uc5_risk_gru_v3.pth`

*(If missing, you can regenerate them by running the respective `train_*.py` scripts located in the `/ml` directory).*

There is a single copy of the ML package at the project root (`proctoring_ml_module/`), used by both the Django server and the offline scripts. Model paths in `config.yaml` are resolved against the project root (`proctoring_ml_module/config_loader.py`), so it does not matter which directory a process starts in.

Serving-time policy — EMA smoothing, the uncertainty gate, strictness tiers and fast-recovery parameters — lives in the `deployment:` block of `proctoring_ml_module/config.yaml`. To reproduce the deployment-policy numbers:
```bash
django_backend/venv/bin/python scripts/validate_deployment_policy.py
```

Known gap: there are no trained weights for the acoustic expert (`uc6_audio.pth`); it emits a neutral 0.5 with a loud-volume override until a trained model is provided.

## Step 5: Database Initialization (Django)
The project uses SQLite by default, making setup seamless without requiring an external database server.

```bash
# Navigate to the Django root
cd django_backend

# Create database tables
python manage.py makemigrations
python manage.py migrate

# Create an administrator account (Required to access the Faculty Dashboard)
python manage.py createsuperuser 
# (Follow the prompts to set username, email, and password)
```

## Step 5b: Environment Settings (`django_backend/.env`)
See `django_backend/env.example`. Relevant keys:
- `FACULTY_INVITE_CODE`: required to register a faculty (staff) account from the SPA's *Proctor* tab. Leave it empty to disable faculty self-registration; accounts made with `createsuperuser` or the Django admin can still log in.
- `GEMINI_API_KEY` (optional) and `GEMINI_MODEL` (default `gemini-2.5-flash`): AI essay grading and AI MCQ generation. Without a key, essays are saved for **manual faculty grading** (no score is ever invented), and MCQ generation adds clearly labelled *template* questions.

After pulling, apply migrations (`0015` adds the pause-aware exam clock):
```bash
cd django_backend && python manage.py migrate
```

## Step 6: Running the Server
Start the Django development server:

```bash
python manage.py runserver 0.0.0.0:8000
```
*Note: Due to browser security policies regarding webcam access (`getUserMedia`), you must access the platform via `http://localhost:8000` or `http://127.0.0.1:8000`. Accessing via a raw IP over HTTP may block webcam access.*

## Step 7: Testing the Flows

### As a Student (Proctoring Client)
1. Open a browser and navigate to `http://localhost:8000/`.
2. Register a new student account or log in.
3. You will be prompted with the **Biometric Onboarding Wizard**. Allow webcam access, align your face, and click **Enroll**.
4. Start an exam. Complete the **Identity MFA** (Face Match -> ID Card Scan).
5. The exam will start. The AI will monitor your movements locally and stream metrics to the backend.

### As Faculty (Admin Dashboard)
1. Open an incognito window or distinct browser and log in at `http://localhost:8000/admin/` using the superuser created in Step 5.
2. Navigate to `http://localhost:8000/faculty/` to access the **Proctoring Command Center**.
3. You will see real-time SSE alerts pop up if the student (from your other window) exhibits anomalous behavior.
4. Click **Deep Dive** on a student row to test the real-time **Intervention Warning System**, and view the **Black Box Evidence Gallery**.

## Troubleshooting
- **No Webcam Detected:** Ensure no other application (like Zoom) is holding an exclusive lock on the camera.
- **IndentationError / Import Errors:** Ensure the `PYTHONPATH` includes the `django_backend` directory if you are running test scripts outside `manage.py`.
```bash
export DJANGO_SETTINGS_MODULE=coding_exam_system.settings
export PYTHONPATH=$PYTHONPATH:$(pwd)/django_backend
```
