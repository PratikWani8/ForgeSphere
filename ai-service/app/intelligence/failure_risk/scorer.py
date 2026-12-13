from app.schemas.intelligence import FailureRiskRequest, FailureRiskResponse


def calculate_failure_risk(payload: FailureRiskRequest) -> FailureRiskResponse:
    if payload.status == "offline":
        return FailureRiskResponse(
            machineId=payload.machineId,
            riskScore=95.0,
            category="critical",
            contributingFactors=["Machine is offline / unscheduled stop"],
            recommendedAction="Inspect machine fault diagnostics immediately before restart",
            supportingTelemetry=payload.currentTelemetry,
        )

    if payload.status == "maintenance":
        return FailureRiskResponse(
            machineId=payload.machineId,
            riskScore=15.0,
            category="low",
            contributingFactors=["Machine is currently in scheduled maintenance mode"],
            recommendedAction="Complete maintenance checklist and gather fresh post-maintenance telemetry",
            supportingTelemetry=payload.currentTelemetry,
        )

    risk = 0.0
    factors: list[str] = []

    # 1. Health deterioration contribution (up to 40 pts)
    health_deficit = max(0.0, 100.0 - payload.healthScore)
    health_pts = min(40.0, health_deficit * 0.65)
    risk += health_pts
    if health_deficit >= 20.0:
        factors.append(f"Health score deteriorated to {payload.healthScore:.1f}/100")

    # 2. Threshold proximity & breaches (up to 30 pts)
    temp = payload.currentTelemetry.get("temperature")
    vib = payload.currentTelemetry.get("vibration")
    pressure = payload.currentTelemetry.get("pressure")
    load = payload.currentTelemetry.get("load")

    if isinstance(temp, (int, float)):
        crit_t = payload.criticalThresholds.get("temperature")
        warn_t = payload.warningThresholds.get("temperature")
        if crit_t and crit_t.max is not None and float(temp) >= crit_t.max:
            risk += 15.0
            factors.append(f"Critical temperature ({float(temp):.1f}°C >= {crit_t.max}°C)")
        elif warn_t and warn_t.max is not None and float(temp) >= warn_t.max:
            risk += 9.0
            factors.append(f"Elevated temperature ({float(temp):.1f}°C >= {warn_t.max}°C)")

    if isinstance(vib, (int, float)):
        crit_v = payload.criticalThresholds.get("vibration")
        warn_v = payload.warningThresholds.get("vibration")
        if crit_v and crit_v.max is not None and float(vib) >= crit_v.max:
            risk += 15.0
            factors.append(f"Critical vibration ({float(vib):.2f} mm/s >= {crit_v.max} mm/s)")
        elif warn_v and warn_v.max is not None and float(vib) >= warn_v.max:
            risk += 9.0
            factors.append(f"Elevated vibration ({float(vib):.2f} mm/s >= {warn_v.max} mm/s)")

    if isinstance(pressure, (int, float)):
        crit_p = payload.criticalThresholds.get("pressure")
        warn_p = payload.warningThresholds.get("pressure")
        if crit_p and (
            (crit_p.max is not None and float(pressure) >= crit_p.max)
            or (crit_p.min is not None and float(pressure) <= crit_p.min)
        ):
            risk += 12.0
            factors.append(f"Critical pressure instability ({float(pressure):.1f} bar)")
        elif warn_p and (
            (warn_p.max is not None and float(pressure) >= warn_p.max)
            or (warn_p.min is not None and float(pressure) <= warn_p.min)
        ):
            risk += 7.0
            factors.append(f"Abnormal pressure reading ({float(pressure):.1f} bar)")

    if isinstance(load, (int, float)) and float(load) >= 85.0:
        risk += 7.0
        factors.append(f"Sustained high motor/material load ({float(load):.1f}%)")

    # 3. Anomaly recurrence contribution (up to 18 pts)
    if payload.recentAnomalyCount > 0:
        anom_pts = min(18.0, payload.recentAnomalyCount * 4.5)
        risk += anom_pts
        factors.append(f"{payload.recentAnomalyCount} active/recent anomalies recorded")

    # 4. Maintenance interval overdue contribution (up to 12 pts)
    interval = max(payload.maintenanceIntervalHours, 1.0)
    overdue_ratio = payload.hoursSinceLastMaintenance / interval
    if overdue_ratio >= 0.85:
        maint_pts = min(12.0, (overdue_ratio - 0.75) * 30.0)
        risk += maint_pts
        factors.append(
            f"Operating {payload.hoursSinceLastMaintenance:.1f}h since maintenance "
            f"(interval {interval:.0f}h)"
        )

    # 5. Increasing temperature/vibration trend bonus
    if len(payload.historicalTelemetry) >= 5:
        temps = [
            float(h["temperature"])
            for h in payload.historicalTelemetry[-6:]
            if isinstance(h.get("temperature"), (int, float))
        ]
        if len(temps) >= 4 and temps[-1] - temps[0] >= 4.0:
            risk += 5.0
            factors.append(f"Increasing temperature trend (+{temps[-1] - temps[0]:.1f}°C)")

    risk_score = round(max(0.0, min(100.0, risk)), 1)

    if risk_score >= 80.0:
        category = "critical"
        action = "Create urgent corrective maintenance work order and inspect machine immediately"
    elif risk_score >= 60.0:
        category = "high"
        action = "Schedule predictive inspection and reduce sustained mechanical load"
    elif risk_score >= 30.0:
        category = "moderate"
        action = "Monitor telemetry trends closely and plan preventive checkup"
    else:
        category = "low"
        action = "Continue standard automated telemetry monitoring"

    if not factors:
        factors.append("All monitored parameters remain within nominal operating limits")

    return FailureRiskResponse(
        machineId=payload.machineId,
        riskScore=risk_score,
        category=category,
        contributingFactors=factors,
        recommendedAction=action,
        supportingTelemetry={
            k: v
            for k, v in payload.currentTelemetry.items()
            if k in payload.applicableParameters or k == "powerConsumption"
        },
    )
