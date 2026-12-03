"""
Single entry point for reading proctoring_ml_module/config.yaml.

Model paths in config.yaml are written relative to the project root
(e.g. "proctoring_ml_module/models/uc2_lstm.pth"). Historically they were
resolved against the *current working directory*, so scripts run from the
project root and the Django server run from django_backend/ silently loaded
different weight files. This loader resolves every relative path against the
project root instead, so all entry points load the same models.
"""
import os

import yaml

PACKAGE_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(PACKAGE_DIR)
DEFAULT_CONFIG_PATH = os.path.join(PACKAGE_DIR, "config.yaml")


def resolve_path(path):
    """Return an absolute path; relative paths are anchored at the project root."""
    if path is None or os.path.isabs(path):
        return path
    return os.path.normpath(os.path.join(PROJECT_ROOT, path))


def load_config(config_path=None):
    config_path = config_path or DEFAULT_CONFIG_PATH
    if not os.path.exists(config_path):
        raise FileNotFoundError(f"Config file not found: {config_path}")

    with open(config_path, "r") as f:
        config = yaml.safe_load(f) or {}

    if "model_dir" in config:
        config["model_dir"] = resolve_path(config["model_dir"])
    for model_cfg in (config.get("models") or {}).values():
        if isinstance(model_cfg, dict) and "path" in model_cfg:
            model_cfg["path"] = resolve_path(model_cfg["path"])

    return config
