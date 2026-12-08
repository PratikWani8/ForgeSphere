from app.schemas.intelligence import (
    ContributingFactor,
    MachineHealthRequest,
    MachineHealthResponse,
)


def _bound_penalty(
    observed: float,
    nominal: float,
    warn_min: float | None,
    warn_max: float | None,
    crit_min: float | None,
    crit_max: float | None,
    op_min: float,
    op_max: float,
) -> float:
    """Return normalized penalty in [0.0, 1.0] based on machine-specific thresholds."""
    if (crit_max is not None and observed >= crit_max) or (
        crit_min is not None and observed <= crit_min
    ):
        return 1.0

    if warn_max is not None and observed > nominal:
        if observed >= warn_max and crit_max is not None and crit_max > warn_max:
            return 0.6 + 0.4 * ((observed - warn_max) / (crit_max - warn_max))
        if warn_max > nominal:
            return max(0.0, min(0.6, 0.6 * ((observed - nominal) / (warn_max - nominal))))

    if warn_min is not None and observed < nominal:
        if observed <= warn_min and crit_min is not None and warn_min > crit_min:
            return 0.6 + 0.4 * ((warn_min - observed) / (warn_min - crit_min))
        if nominal > warn_min:
            return max(0.0, min(0.6, 0.6 * ((nominal - observed) / (nominal - warn_min))))

    span = max((op_max - op_min) / 2.0, 1e-3)
    return min(0.35, 0.25 * abs(observed - nominal) / span)


def calculate_machine_health(payload: MachineHealthRequest) -> MachineHealthResponse:
    if payload.status == "offline":
        return MachineHealthResponse(
            machineId=payload.machineId,
            healthScore=0.0,
            category="offline",
            contributingFactors=[
                ContributingFactor(
                    parameter="operational_state",
                    impact="critical",
                    deduction=100.0,
                    detail="Machine is currently offline or stopped.",
                )
            ],
            calculationExplanation=(
                "Machine status is offline; health score set to 0 until telemetry resumes."
            ),
        )

    factors: list[ContributingFactor] = []
    w = payload.weights

    def eval_param_group(params: list[str], weight: float, label: str) -> float:
        penalties: list[tuple[str, float, float]] = []
        for p in params:
            val = payload.currentTelemetry.get(p)
            op = payload.operatingRanges.get(p)
            if not isinstance(val, (int, float)) or op is None:
                continue
            warn = payload.warningThresholds.get(p)
            crit = payload.criticalThresholds.get(p)
            pen = _bound_penalty(
                float(val),
                op.nominal,
                warn.min if warn else None,
                warn.max if warn else None,
                crit.min if crit else None,
                crit.max if crit else None,
                op.min,
                op.max,
            )
            penalties.append((p, pen, float(val)))

        if not penalties:
            return 0.0
        # Dominant penalty drives group impact while blending average
        penalties.sort(key=lambda x: x[1], reverse=True)
        worst_param, worst_pen, worst_val = penalties[0]
        avg_pen = sum(x[1] for x in penalties) / len(penalties)
        combined = min(1.0, 0.7 * worst_pen + 0.3 * avg_pen)
        deduction = round(combined * weight * 100.0, 2)
        if deduction >= 1.5:
            impact = (
                "critical"
                if combined >= 0.85
                else "high"
                if combined >= 0.5
                else "medium"
                if combined >= 0.25
                else "low"
            )
            op = payload.operatingRanges[worst_param]
            factors.append(
                ContributingFactor(
                    parameter=worst_param,
                    impact=impact,
                    deduction=deduction,
                    detail=f"{label}: {worst_param}={worst_val:.2f} {op.unit} vs nominal {op.nominal} {op.unit}.",
                )
            )
        return deduction

    temp_ded = eval_param_group(["temperature"], w.temperature, "Thermal deviation")
    vib_ded = eval_param_group(["vibration"], w.vibration, "Mechanical vibration deviation")
    load_ded = eval_param_group(
        ["load", "pressure", "torque", "force", "positioningAccuracy", "airflow", "errorCount", "cycleTime"],
        w.loadAndPressure,
        "Load/process deviation",
    )

    # Anomaly frequency penalty (capped at full weight)
    anom_ratio = min(1.0, payload.recentAnomalyCount / 5.0)
    anom_ded = round(anom_ratio * w.anomalyFrequency * 100.0, 2)
    if anom_ded >= 1.5:
        factors.append(
            ContributingFactor(
                parameter="anomaly_frequency",
                impact="high" if anom_ratio >= 0.6 else "medium",
                deduction=anom_ded,
                detail=f"{payload.recentAnomalyCount} recent anomaly events within evaluation window.",
            )
        )

    # Operating hours ratio + short-term degradation trend
    interval = max(payload.maintenanceIntervalHours, 1.0)
    age_ratio = min(1.0, (payload.operatingHours % interval) / interval)
    trend_penalty = 0.0
    if len(payload.historicalTelemetry) >= 5:
        vib_hist = [
            float(h["vibration"])
            for h in payload.historicalTelemetry[-6:]
            if isinstance(h.get("vibration"), (int, float))
        ]
        temp_hist = [
            float(h["temperature"])
            for h in payload.historicalTelemetry[-6:]
            if isinstance(h.get("temperature"), (int, float))
        ]
        if len(vib_hist) >= 4 and vib_hist[-1] > vib_hist[0] * 1.15:
            trend_penalty += 0.25
        if len(temp_hist) >= 4 and temp_hist[-1] > temp_hist[0] * 1.08:
            trend_penalty += 0.25

    age_combined = min(1.0, 0.5 * age_ratio + trend_penalty)
    age_ded = round(age_combined * w.operatingAgeAndTrend * 100.0, 2)
    if age_ded >= 1.5:
        factors.append(
            ContributingFactor(
                parameter="operating_age_and_trend",
                impact="high" if age_combined >= 0.7 else "medium" if age_combined >= 0.4 else "low",
                deduction=age_ded,
                detail=(
                    f"Operating hours={payload.operatingHours:.1f}h "
                    f"(maintenance interval {interval:.0f}h), trend_factor={trend_penalty:.2f}."
                ),
            )
        )

    total_deduction = temp_ded + vib_ded + load_ded + anom_ded + age_ded
    score = round(max(0.0, min(100.0, 100.0 - total_deduction)), 2)

    if payload.status == "maintenance":
        category = "maintenance"
    elif score >= 80.0:
        category = "healthy"
    elif score >= 55.0:
        category = "warning"
    else:
        category = "critical"

    factors.sort(key=lambda f: f.deduction, reverse=True)
    explanation = (
        f"Health Score = 100 - (Temp:{temp_ded:.1f} + Vib:{vib_ded:.1f} + "
        f"Load/Process:{load_ded:.1f} + Anomalies:{anom_ded:.1f} + Age/Trend:{age_ded:.1f}) = {score:.1f}. "
        f"Weights=[T:{w.temperature}, V:{w.vibration}, L:{w.loadAndPressure}, "
        f"A:{w.anomalyFrequency}, Age:{w.operatingAgeAndTrend}]."
    )

    return MachineHealthResponse(
        machineId=payload.machineId,
        healthScore=score,
        category=category,
        contributingFactors=factors,
        calculationExplanation=explanation,
    )
