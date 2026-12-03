from typing import Dict, Any, Tuple
from datetime import datetime, timezone
from ..models import SettingsModel

# Global in-memory settings instance
CURRENT_SETTINGS = SettingsModel()

def get_category_from_quantity(qty: int, thresholds=None) -> str:
    """Maps exact quantity to 5 coarse volume categories:
    0 -> EMPTY
    1-3 -> VERY_LOW
    4-8 -> LOW
    9-15 -> MEDIUM
    16+ -> HIGH
    """
    th = thresholds or CURRENT_SETTINGS.thresholds
    if qty <= th.EMPTY:
        return "EMPTY"
    if qty <= th.VERY_LOW:
        return "VERY_LOW"
    if qty <= th.LOW:
        return "LOW"
    if qty <= th.MEDIUM:
        return "MEDIUM"
    return "HIGH"

def calculate_vui(
    cell: Dict[str, Any],
    transaction_type: str = None,
    settings: SettingsModel = None
) -> Tuple[float, bool, str]:
    """Calculates Verification Urgency Index (VUI):
    VUI = min(1.0, wc * C + wa * A + wv * V + wt * T_age)
    
    Returns:
        (calculated_vui, is_high_risk, queue_impact_message)
    """
    cfg = settings or CURRENT_SETTINGS
    weights = cfg.vui_weights

    # Time since last verification in hours
    last_verified_str = cell.get("last_verified_at")
    hours_since_scan = 1.0
    if last_verified_str:
        try:
            last_dt = datetime.fromisoformat(last_verified_str.replace("Z", "+00:00"))
            diff_sec = (datetime.now(timezone.utc) - last_dt).total_seconds()
            hours_since_scan = max(0.0, diff_sec / 3600.0)
        except Exception:
            hours_since_scan = 1.0

    max_age = max(0.1, cfg.image_quality.max_verification_age_hours)
    t_factor = min(1.0, hours_since_scan / max_age)

    # Flags
    c_flag = 1.0 if transaction_type == "CANCELLATION" else 0.0
    a_flag = 1.0 if transaction_type == "MANUAL_ADJUST" else 0.0
    v_flag = 1.0 if cell.get("verification_status") == "MISMATCH" else 0.0

    raw_vui = (
        (weights.wc * c_flag) +
        (weights.wa * a_flag) +
        (weights.wv * v_flag) +
        (weights.wt * t_factor)
    )

    is_high_risk = transaction_type in ["CANCELLATION", "MANUAL_ADJUST"]

    if transaction_type == "CANCELLATION":
        vui = min(1.0, max(0.90, raw_vui + 0.50))
        queue_impact = "Queued for Priority Scan (Cancellation Event)"
    elif transaction_type == "MANUAL_ADJUST":
        vui = min(1.0, max(0.75, raw_vui + 0.40))
        queue_impact = "Queued for Priority Scan (Manual Adjustment Audit)"
    elif cell.get("verification_status") == "MISMATCH":
        vui = min(1.0, max(0.80, raw_vui + 0.35))
        queue_impact = "Queued for Priority Scan (Discrepancy Escalated)"
    else:
        vui = min(1.0, (cell.get("current_vui", 0.1) * 0.7) + (weights.wt * t_factor) + 0.05)
        queue_impact = "Routine - No Immediate Scan"

    return round(float(vui), 2), is_high_risk, queue_impact
