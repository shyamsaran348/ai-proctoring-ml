"""
Serving-time enforcement policy applied on top of the RFE output.

Implements the journal paper's uncertainty-gated strike counter:

    kappa_t = kappa_{t-1} + 1           if rho_s(t) > theta and sigma_t <= sigma_gate
            = max(0, kappa_{t-1} - 1)   otherwise

with (theta, K_limit) chosen by the strictness tier. Parameters come from the
`deployment` block of config.yaml. Used by the Django frame endpoint and by
scripts/validate_deployment_policy.py, so reported numbers match deployed behaviour.
"""

DEFAULT_TIERS = {
    "low": {"theta": 0.98, "k_limit": 50},
    "medium": {"theta": 0.95, "k_limit": 30},
    "high": {"theta": 0.90, "k_limit": 15},
}


def resolve_tier(policy, requested=None):
    """Return (tier_name, theta, k_limit) for a requested strictness level."""
    tiers = (policy or {}).get("strictness") or DEFAULT_TIERS
    default = (policy or {}).get("default_strictness", "low")
    name = str(requested or default).lower()
    if name not in tiers:
        name = default
    return name, float(tiers[name]["theta"]), int(tiers[name]["k_limit"])


def update_strikes(strikes, smoothed_risk, uncertainty, theta, policy=None):
    """One step of the strike counter. Returns the new count."""
    gate = float((policy or {}).get("uncertainty_gate", 0.25))
    if smoothed_risk > theta and uncertainty <= gate:
        return strikes + 1
    return max(0, strikes - 1)
