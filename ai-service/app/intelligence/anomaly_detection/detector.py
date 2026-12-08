import math
import numpy as np
from app.schemas.intelligence import (
    AnomalyAnalysisRequest,
    AnomalyAnalysisResponse,
    DetectedAnomaly,
)


def compute_moving_average(values: list[float], window: int = 10) -> float:
    if not values:
        return 0.0
    slice_vals = values[-window:]
    return float(np.mean(slice_vals))


def compute_ewma(values: list[float], alpha: float = 0.3) -> float:
    if not values:
        return 0.0
    ewma = float(values[0])
    for v in values[1:]:
        ewma = alpha * float(v) + (1.0 - alpha) * ewma
    return ewma


def compute_z_score(observed: float, mean: float, std_dev: float) -> float:
    if std_dev <= 1e-6:
        return 0.0
    return (observed - mean) / std_dev


def detect_anomalies(payload: AnomalyAnalysisRequest) -> AnomalyAnalysisResponse:
    anomalies: list[DetectedAnomaly] = []
    parameter_stats: dict[str, dict[str, float]] = {}

    for param in payload.applicableParameters:
        raw_val = payload.currentTelemetry.get(param)
        if raw_val is None or not isinstance(raw_val, (int, float)):
            continue
        observed = float(raw_val)

        # Build historical series for parameter
        hist_vals = [
            float(item[param])
            for item in payload.historicalTelemetry
            if isinstance(item.get(param), (int, float))
        ]

        op_range = payload.operatingRanges.get(param)
        baseline = payload.baselines.get(param)

        if len(hist_vals) >= 4:
            sma = compute_moving_average(hist_vals, window=15)
            std_dev = float(np.std(hist_vals, ddof=1))
            ewma = compute_ewma(hist_vals + [observed], alpha=payload.ewmaAlpha)
        elif baseline is not None:
            sma = baseline.mean
            std_dev = baseline.stdDev
            ewma = payload.ewmaAlpha * observed + (1.0 - payload.ewmaAlpha) * sma
        elif op_range is not None:
            sma = op_range.nominal
            span = max(op_range.max - op_range.min, 1.0)
            std_dev = span / 6.0
            ewma = observed
        else:
            sma = observed
            std_dev = 1.0
            ewma = observed

        # Floor std_dev to avoid division noise on near-constant telemetry
        effective_std = max(
            std_dev,
            abs(sma) * 0.025 if abs(sma) > 1e-3 else 0.05,
        )
        z_score = compute_z_score(observed, sma, effective_std)

        parameter_stats[param] = {
            "observed": round(observed, 4),
            "movingAverage": round(sma, 4),
            "stdDev": round(effective_std, 4),
            "zScore": round(z_score, 3),
            "ewma": round(ewma, 4),
        }

        warn = payload.warningThresholds.get(param)
        crit = payload.criticalThresholds.get(param)

        unit = f" {op_range.unit}" if op_range and op_range.unit else ""
        expected_str = (
            f"{op_range.min}–{op_range.max}{unit} (baseline {sma:.2f}{unit})"
            if op_range
            else f"baseline {sma:.2f} ± {2 * effective_std:.2f}"
        )

        # Check critical threshold breach first
        crit_breach = bool(
            crit
            and (
                (crit.max is not None and observed >= crit.max)
                or (crit.min is not None and observed <= crit.min)
            )
        )
        warn_breach = bool(
            warn
            and (
                (warn.max is not None and observed >= warn.max)
                or (warn.min is not None and observed <= warn.min)
            )
        )

        ewma_z = compute_z_score(ewma, sma, effective_std)
        abs_z = abs(z_score)

        if crit_breach:
            anomalies.append(
                DetectedAnomaly(
                    machineId=payload.machineId,
                    parameter=param,
                    observedValue=round(observed, 3),
                    expectedValue=expected_str,
                    baselineMean=round(sma, 3),
                    zScore=round(z_score, 2),
                    ewmaValue=round(ewma, 3),
                    severity="critical",
                    detectionMethod="critical_threshold_and_z_score",
                    explanation=(
                        f"{param} reached {observed:.2f}{unit}, breaching machine-specific critical "
                        f"limit ({expected_str}; Z={z_score:.2f}, EWMA={ewma:.2f})."
                    ),
                )
            )
        elif warn_breach and abs_z >= 2.0:
            anomalies.append(
                DetectedAnomaly(
                    machineId=payload.machineId,
                    parameter=param,
                    observedValue=round(observed, 3),
                    expectedValue=expected_str,
                    baselineMean=round(sma, 3),
                    zScore=round(z_score, 2),
                    ewmaValue=round(ewma, 3),
                    severity="high",
                    detectionMethod="warning_threshold_and_z_score",
                    explanation=(
                        f"{param} reached {observed:.2f}{unit}, exceeding warning threshold and "
                        f"statistical baseline ({expected_str}; Z={z_score:.2f}, EWMA={ewma:.2f})."
                    ),
                )
            )
        elif warn_breach:
            anomalies.append(
                DetectedAnomaly(
                    machineId=payload.machineId,
                    parameter=param,
                    observedValue=round(observed, 3),
                    expectedValue=expected_str,
                    baselineMean=round(sma, 3),
                    zScore=round(z_score, 2),
                    ewmaValue=round(ewma, 3),
                    severity="medium",
                    detectionMethod="machine_warning_threshold",
                    explanation=(
                        f"{param} at {observed:.2f}{unit} crossed configured warning limit "
                        f"({expected_str})."
                    ),
                )
            )
        elif abs_z >= payload.zScoreThreshold or abs(ewma_z) >= payload.zScoreThreshold:
            sev = "high" if abs_z >= 3.5 else "medium" if abs_z >= 2.8 else "low"
            method = (
                "z_score_statistical_deviation"
                if abs_z >= payload.zScoreThreshold
                else "ewma_trend_shift"
            )
            anomalies.append(
                DetectedAnomaly(
                    machineId=payload.machineId,
                    parameter=param,
                    observedValue=round(observed, 3),
                    expectedValue=expected_str,
                    baselineMean=round(sma, 3),
                    zScore=round(z_score, 2),
                    ewmaValue=round(ewma, 3),
                    severity=sev,
                    detectionMethod=method,
                    explanation=(
                        f"{param} ({observed:.2f}{unit}) shows statistically significant shift "
                        f"from historical rolling baseline {sma:.2f}{unit} (Z={z_score:.2f}, "
                        f"EWMA={ewma:.2f}, σ={effective_std:.2f})."
                    ),
                )
            )

    return AnomalyAnalysisResponse(
        machineId=payload.machineId,
        anomalies=anomalies,
        parameterStatistics=parameter_stats,
    )
