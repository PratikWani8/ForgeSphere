import numpy as np
from app.schemas.intelligence import (
    AdaptiveBaselineRequest,
    AdaptiveBaselineResponse,
    BaselineProposalItem,
)


def evaluate_adaptive_baselines(payload: AdaptiveBaselineRequest) -> AdaptiveBaselineResponse:
    """
    Adaptive Factory Intelligence (Training-Free):
    Inspects recent telemetry windows vs stored parameter baselines.
    Proposes bounded updates ONLY when persistent drift exists within safe operating margins.
    Never modifies critical or safety limits automatically.
    """
    proposals: list[BaselineProposalItem] = []

    if len(payload.historicalTelemetry) < 10:
        return AdaptiveBaselineResponse(machineId=payload.machineId, proposals=[])

    recent_window = payload.historicalTelemetry[-20:]

    for param in payload.applicableParameters:
        baseline = payload.currentBaselines.get(param)
        if baseline is None:
            continue

        values = [
            float(row[param])
            for row in recent_window
            if isinstance(row.get(param), (int, float))
        ]
        if len(values) < 10:
            continue

        rolling_mean = float(np.mean(values))
        rolling_std = max(float(np.std(values, ddof=1)), baseline.stdDev * 0.25, 0.01)
        drift_sigma = abs(rolling_mean - baseline.mean) / max(baseline.stdDev, 0.01)

        # Ignore tiny jitter (< 0.8 sigma) or wild fault excursions (> 3.0 sigma, which are anomalies, not healthy baseline shifts)
        if not (0.8 <= drift_sigma <= 3.0):
            continue

        # Never propose shifting a baseline past warning or critical bounds
        warn = payload.warningThresholds.get(param)
        crit = payload.criticalThresholds.get(param)
        if warn and ((warn.max is not None and rolling_mean >= warn.max) or (warn.min is not None and rolling_mean <= warn.min)):
            continue
        if crit and ((crit.max is not None and rolling_mean >= crit.max) or (crit.min is not None and rolling_mean <= crit.min)):
            continue

        proposals.append(
            BaselineProposalItem(
                parameter=param,
                currentMean=round(baseline.mean, 3),
                proposedMean=round(rolling_mean, 3),
                currentStdDev=round(baseline.stdDev, 3),
                proposedStdDev=round(rolling_std, 3),
                driftSigma=round(drift_sigma, 2),
                sampleCount=len(values),
                reason=(
                    f"Persistent operating pattern shift of {drift_sigma:.2f}σ observed over {len(values)} "
                    f"safe-range telemetry samples ({baseline.mean:.2f} -> {rolling_mean:.2f})."
                ),
                requiresHumanApproval=True,
            )
        )

    return AdaptiveBaselineResponse(machineId=payload.machineId, proposals=proposals)
