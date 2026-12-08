from app.schemas.intelligence import (
    BottleneckAnalysisRequest,
    BottleneckAnalysisResponse,
    BottleneckItem,
    OEEBreakdown,
)


def analyze_production_and_bottlenecks(
    payload: BottleneckAnalysisRequest,
) -> BottleneckAnalysisResponse:
    records = payload.records
    if not records:
        return BottleneckAnalysisResponse(
            oee=OEEBreakdown(
                availability=0.0,
                performance=0.0,
                quality=0.0,
                oee=0.0,
                explanation="No production records available; OEE safely defaults to 0.0.",
            ),
            primaryBottleneck=None,
            bottlenecks=[],
            affectedStages=[],
        )

    total_planned_time = sum(max(0.0, r.plannedTime) for r in records)
    total_operating_time = sum(max(0.0, r.operatingTime) for r in records)
    total_actual_count = sum(max(0.0, r.actualCount) for r in records)
    total_good_count = sum(max(0.0, r.goodCount) for r in records)
    weighted_ideal_time = sum(max(0.0, r.idealCycleTime) * max(0.0, r.actualCount) for r in records)

    # Zero-denominator safe OEE components
    availability = (
        min(1.0, total_operating_time / total_planned_time) if total_planned_time > 0 else 0.0
    )
    performance = (
        min(1.0, weighted_ideal_time / total_operating_time) if total_operating_time > 0 else 0.0
    )
    quality = min(1.0, total_good_count / total_actual_count) if total_actual_count > 0 else 0.0
    oee_val = availability * performance * quality

    oee = OEEBreakdown(
        availability=round(availability * 100.0, 2),
        performance=round(performance * 100.0, 2),
        quality=round(quality * 100.0, 2),
        oee=round(oee_val * 100.0, 2),
        explanation=(
            f"Availability ({availability*100:.1f}% = {total_operating_time:.1f}/{total_planned_time:.1f}s) × "
            f"Performance ({performance*100:.1f}% = {weighted_ideal_time:.1f}/{total_operating_time:.1f}s) × "
            f"Quality ({quality*100:.1f}% = {total_good_count:.0f}/{total_actual_count:.0f} units) = "
            f"OEE {oee_val*100:.1f}%."
        ),
    )

    bottlenecks: list[BottleneckItem] = []
    for r in records:
        ideal = max(r.idealCycleTime, 0.1)
        cycle_ratio = (r.cycleTime / ideal) if r.cycleTime > 0 else (2.5 if r.status in ("offline", "critical") else 1.0)
        utilization = (r.operatingTime / r.plannedTime) if r.plannedTime > 0 else 0.0
        downtime_ratio = (r.downtime / r.plannedTime) if r.plannedTime > 0 else 0.0

        # Score combines cycle delay, queue accumulation, downtime, and non-running state
        score = 0.0
        score += max(0.0, (cycle_ratio - 1.0) * 35.0)
        score += min(30.0, r.queueLength * 2.5)
        score += min(35.0, downtime_ratio * 45.0)
        if r.status in ("offline", "maintenance"):
            score = max(score, 85.0)
        elif r.status == "critical":
            score = max(score, 75.0)
        elif r.status == "warning":
            score += 12.0

        score = round(min(100.0, score), 1)
        if score >= 75.0:
            sev = "critical"
        elif score >= 50.0:
            sev = "high"
        elif score >= 28.0:
            sev = "medium"
        else:
            sev = "low"

        if r.status in ("offline", "maintenance"):
            impact = f"{r.productionStage} halted; upstream queue backing up ({r.queueLength:.0f} WIP) and downstream stages starved."
            action = f"Resolve {r.machineId} unavailability or re-route work-in-progress buffer."
        elif cycle_ratio > 1.2:
            impact = f"Cycle time {cycle_ratio:.2f}x above ideal ({r.cycleTime:.1f}s vs {ideal:.1f}s), limiting line takt rate."
            action = f"Inspect {r.machineId} tooling/feed-rate and rebalance stage buffer."
        elif r.queueLength >= 6:
            impact = f"WIP queue reached {r.queueLength:.0f} units at {r.productionStage}, indicating downstream congestion."
            action = f"Increase {r.machineId} cycle cadence or inspect downstream transfer."
        else:
            impact = "Operating within expected stage cycle capacity."
            action = "Maintain current stage pacing."

        bottlenecks.append(
            BottleneckItem(
                machineId=r.machineId,
                productionStage=r.productionStage,
                severity=sev,
                bottleneckScore=score,
                cycleTimeRatio=round(cycle_ratio, 2),
                utilization=round(utilization * 100.0, 1),
                queueLength=round(r.queueLength, 1),
                expectedProductionImpact=impact,
                supportingMetrics={
                    "cycleTimeSec": round(r.cycleTime, 2),
                    "idealCycleTimeSec": round(ideal, 2),
                    "downtimeSec": round(r.downtime, 1),
                    "throughputRatio": round(
                        (r.actualCount / r.plannedCount) if r.plannedCount > 0 else 0.0, 3
                    ),
                },
                suggestedCorrectiveAction=action,
            )
        )

    bottlenecks.sort(key=lambda b: b.bottleneckScore, reverse=True)
    significant = [b for b in bottlenecks if b.bottleneckScore >= 28.0]
    primary = bottlenecks[0] if bottlenecks and bottlenecks[0].bottleneckScore >= 20.0 else None

    return BottleneckAnalysisResponse(
        oee=oee,
        primaryBottleneck=primary,
        bottlenecks=bottlenecks,
        affectedStages=[b.productionStage for b in significant],
    )
