import numpy as np
from scipy import stats
from app.core.config import get_settings
from app.schemas.intelligence import RULRequest, RULResponse


def estimate_rul(payload: RULRequest) -> RULResponse:
    settings = get_settings()
    min_samples = settings.min_rul_samples

    if payload.status == "offline":
        return RULResponse(
            machineId=payload.machineId,
            estimatedHours=0.0,
            degradationRatePerHour=0.0,
            degradationTrend="insufficient_data",
            assumptions=["Machine is currently offline; RUL cannot be extrapolated during downtime."],
            dataSufficiency="insufficient",
            uncertaintyDescription="Machine is offline; inspection required before estimating operating hours.",
        )

    history = payload.healthHistory
    if len(history) < min_samples:
        return RULResponse(
            machineId=payload.machineId,
            estimatedHours=None,
            degradationRatePerHour=0.0,
            degradationTrend="insufficient_data",
            assumptions=[
                f"Requires at least {min_samples} historical health records; currently {len(history)} available."
            ],
            dataSufficiency="insufficient",
            uncertaintyDescription=(
                f"Insufficient historical health samples ({len(history)}/{min_samples}) to compute "
                "a mathematically defensible degradation slope."
            ),
        )

    hours = np.array([float(pt.operatingHours) for pt in history], dtype=float)
    scores = np.array([float(pt.healthScore) for pt in history], dtype=float)

    hour_span = float(hours.max() - hours.min())
    # If operating hours barely changed or timestamps are all identical ticks, use sample index fallback only if span > 0
    if hour_span < 1e-4:
        return RULResponse(
            machineId=payload.machineId,
            estimatedHours=None,
            degradationRatePerHour=0.0,
            degradationTrend="insufficient_data",
            assumptions=[
                "Operating hours delta across historical samples is near zero; cannot fit time-based degradation slope."
            ],
            dataSufficiency="insufficient",
            uncertaintyDescription="Insufficient operating-hour span across samples to project remaining hours.",
        )

    lin = stats.linregress(hours, scores)
    slope = float(lin.slope)  # health points per operating hour
    degradation_rate = max(0.0, -slope)

    # Adjust degradation rate mildly for active anomaly acceleration
    anomaly_multiplier = 1.0 + min(0.6, payload.recentAnomalyCount * 0.12)
    adjusted_rate = degradation_rate * anomaly_multiplier

    sufficiency = "sufficient" if len(history) >= 12 and hour_span >= 0.05 else "limited"
    margin_above_threshold = max(0.0, payload.currentHealthScore - payload.maintenanceThresholdHealth)

    assumptions = [
        f"Maintenance intervention threshold defined at Health Score = {payload.maintenanceThresholdHealth:.1f}.",
        f"Linear regression fitted over {len(history)} health records spanning {hour_span:.3f} operating hours.",
        f"Anomaly load acceleration multiplier = {anomaly_multiplier:.2f}x ({payload.recentAnomalyCount} recent anomalies).",
        "Assumes current operating regime continues without sudden mechanical shock or completed maintenance.",
    ]

    if payload.currentHealthScore <= payload.maintenanceThresholdHealth:
        return RULResponse(
            machineId=payload.machineId,
            estimatedHours=0.0,
            degradationRatePerHour=round(adjusted_rate, 3),
            degradationTrend="accelerating_decline" if adjusted_rate > 1.0 else "gradual_decline",
            assumptions=assumptions,
            dataSufficiency=sufficiency,
            uncertaintyDescription=(
                "Current health score is already at or below the maintenance threshold; "
                "mathematical estimate indicates immediate maintenance window."
            ),
        )

    if adjusted_rate <= 0.02:
        # Essentially stable / non-degrading machine -> cap or report nominal stable horizon
        estimated = round(min(2000.0, margin_above_threshold / 0.05), 1)
        return RULResponse(
            machineId=payload.machineId,
            estimatedHours=estimated,
            degradationRatePerHour=round(adjusted_rate, 4),
            degradationTrend="stable",
            assumptions=assumptions
            + ["Observed degradation slope is near zero; bounded using conservative 0.05 pts/hr floor."],
            dataSufficiency=sufficiency,
            uncertaintyDescription=(
                "Mathematical trend projection only (not a validated physical fatigue prediction). "
                "Machine shows stable health; long-horizon uncertainty is high."
            ),
        )

    estimated_hours = round(min(2000.0, margin_above_threshold / adjusted_rate), 1)
    trend = "accelerating_decline" if adjusted_rate >= 1.5 else "gradual_decline"

    return RULResponse(
        machineId=payload.machineId,
        estimatedHours=estimated_hours,
        degradationRatePerHour=round(adjusted_rate, 4),
        degradationTrend=trend,
        assumptions=assumptions,
        dataSufficiency=sufficiency,
        uncertaintyDescription=(
            f"Mathematical linear trend estimate (R²={lin.rvalue**2:.2f}, {sufficiency} history). "
            "Not a real-world validated equipment survival prediction; inspect physically before deferring service."
        ),
    )
