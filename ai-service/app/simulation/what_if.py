import random
from app.schemas.intelligence import (
    ScenarioComparisonMetrics,
    WhatIfScenarioRequest,
    WhatIfScenarioResponse,
)


def run_what_if_scenario(payload: WhatIfScenarioRequest) -> WhatIfScenarioResponse:
    """
    Deterministic isolated What-If Scenario Simulator.
    Operates strictly on an immutable snapshot; never alters live factory state.
    """
    rng = random.Random(payload.seed)
    machines = payload.machines
    if not machines:
        empty = ScenarioComparisonMetrics(
            label="Empty Snapshot",
            effectiveAvailabilityPct=0.0,
            expectedThroughputPerHour=0.0,
            expectedTotalOutput=0.0,
            productionDelayHours=0.0,
            bottleneckMachineId="NONE",
            bottleneckStage="None",
            estimatedEnergyKwh=0.0,
            estimatedEnergyCost=0.0,
            maintenanceRequired=False,
        )
        return WhatIfScenarioResponse(
            scenarioType=payload.scenarioType,
            seed=payload.seed,
            currentCondition=empty,
            simulatedScenario=empty,
            mitigationStrategy=empty,
            downstreamImpacts=["No machines supplied in factory snapshot."],
            mitigationDescription="No mitigation applicable.",
            assumptions=["Snapshot contained zero machines."],
        )

    def evaluate_state(
        label: str,
        cap_multipliers: dict[str, float],
        avail_multipliers: dict[str, float],
        demand_mult: float,
        rate_kwh: float,
        extra_maint: bool,
    ) -> tuple[ScenarioComparisonMetrics, list[str]]:
        effective_capacities: list[tuple[str, str, float]] = []
        total_energy = 0.0
        avail_values: list[float] = []

        for m in machines:
            c_mult = max(0.0, cap_multipliers.get(m.machineId, 1.0))
            a_mult = max(0.0, min(1.0, avail_multipliers.get(m.machineId, 1.0 if m.status not in ("offline", "maintenance") else 0.0)))
            eff_cap = m.capacityPerHour * c_mult * a_mult
            effective_capacities.append((m.machineId, m.productionStage, eff_cap))
            avail_values.append(a_mult * 100.0)

            active_hrs = payload.durationHours * a_mult
            idle_hrs = payload.durationHours * (1.0 - a_mult)
            # Active power scales moderately with capacity utilization
            load_factor = 0.55 + 0.45 * min(1.3, c_mult * demand_mult)
            energy = (m.ratedPowerKw * load_factor * active_hrs) + (m.idlePowerKw * idle_hrs)
            total_energy += energy

        # Line throughput bounded by bottleneck machine & target demand
        effective_capacities.sort(key=lambda x: x[2])
        b_machine, b_stage, b_cap = effective_capacities[0]
        target_demand_rate = payload.baselineDemandUnitsPerHour * demand_mult
        expected_rate = min(target_demand_rate, b_cap)
        expected_total = expected_rate * payload.durationHours

        target_total = target_demand_rate * payload.durationHours
        shortfall = max(0.0, target_total - expected_total)
        delay_hrs = (shortfall / max(expected_rate, 10.0)) if shortfall > 0 else 0.0
        avg_avail = sum(avail_values) / len(avail_values)

        impacts = []
        if b_cap < target_demand_rate:
            impacts.append(
                f"{b_machine} ({b_stage}) restricts line throughput to {b_cap:.1f} units/hr vs {target_demand_rate:.1f} units/hr demand."
            )
        if delay_hrs > 0.1:
            impacts.append(
                f"Estimated schedule slippage of {delay_hrs:.2f} hours ({shortfall:.0f} unit shortfall over {payload.durationHours:.1f}h window)."
            )

        return (
            ScenarioComparisonMetrics(
                label=label,
                effectiveAvailabilityPct=round(avg_avail, 1),
                expectedThroughputPerHour=round(expected_rate, 1),
                expectedTotalOutput=round(expected_total, 0),
                productionDelayHours=round(delay_hrs, 2),
                bottleneckMachineId=b_machine,
                bottleneckStage=b_stage,
                estimatedEnergyKwh=round(total_energy, 2),
                estimatedEnergyCost=round(total_energy * rate_kwh, 2),
                maintenanceRequired=extra_maint,
            ),
            impacts,
        )

    # 1. Baseline current condition
    base_cap = {
        m.machineId: (0.85 if m.status == "warning" else 0.5 if m.status == "critical" else 1.0)
        for m in machines
    }
    base_avail = {
        m.machineId: (0.0 if m.status in ("offline", "maintenance") else 1.0)
        for m in machines
    }
    current_metrics, _ = evaluate_state(
        "Current Factory Baseline",
        base_cap,
        base_avail,
        1.0,
        payload.electricityRatePerKwh,
        any(m.healthScore < 70 for m in machines),
    )

    # 2. Simulated scenario
    sim_cap = dict(base_cap)
    sim_avail = dict(base_avail)
    sim_demand = payload.demandMultiplier
    sim_rate = payload.electricityRatePerKwh
    target_id = payload.affectedMachineId or machines[0].machineId
    sev = payload.severity
    avail_override = payload.machineAvailabilityPct / 100.0
    maint_req = False
    mitigation_desc = ""
    mit_cap = dict(sim_cap)
    mit_avail = dict(sim_avail)
    mit_demand = sim_demand

    st = payload.scenarioType
    jitter = rng.uniform(0.97, 1.02)

    if st == "cnc_failure":
        target_id = payload.affectedMachineId or "CNC-001"
        sim_avail[target_id] = min(avail_override, max(0.0, 1.0 - sev))
        sim_cap[target_id] = max(0.0, 1.0 - sev * 0.9)
        maint_req = True
        mit_avail[target_id] = max(0.65, sim_avail[target_id] + 0.55)
        mit_cap[target_id] = 0.85
        mitigation_desc = (
            f"Deploy rapid spindle recovery & route upstream WIP buffer while running {target_id} at 85% conservative cadence."
        )
    elif st == "hydraulic_press_degradation":
        target_id = payload.affectedMachineId or "PRESS-001"
        sim_cap[target_id] = max(0.35, 1.0 - sev * 0.55) * jitter
        maint_req = True
        mit_cap[target_id] = min(0.92, sim_cap[target_id] + 0.25)
        mitigation_desc = (
            f"Perform hydraulic pressure calibration and reduce peak stamping stroke load on {target_id}."
        )
    elif st == "increased_demand":
        sim_demand = max(1.25, payload.demandMultiplier)
        for m in machines:
            sim_cap[m.machineId] = min(1.18, sim_cap[m.machineId] * 1.12)
        mit_cap = {k: min(1.22, v * 1.16) for k, v in sim_cap.items()}
        mitigation_desc = "Optimize batch changeover sequence via OR-Tools and allocate overtime buffer."
    elif st == "reduced_demand":
        sim_demand = min(0.75, payload.demandMultiplier)
        mit_cap = {k: v * 0.92 for k, v in sim_cap.items()}
        mitigation_desc = "Consolidate runs into peak-efficiency shift and power down idle compressors."
    elif st == "scheduled_maintenance":
        maint_ratio = min(1.0, payload.maintenanceDurationHours / payload.durationHours)
        sim_avail[target_id] = max(0.0, 1.0 - maint_ratio)
        maint_req = True
        mit_avail[target_id] = max(sim_avail[target_id], 1.0 - maint_ratio * 0.65)
        mitigation_desc = (
            f"Pre-stage tooling & split {target_id} maintenance into staggered micro-windows to protect line flow."
        )
    elif st == "energy_price_increase":
        sim_rate = payload.electricityRatePerKwh * (1.0 + 0.5 * sev)
        mit_cap = {k: (v * 0.95 if k == "COMP-001" else v) for k, v in sim_cap.items()}
        mitigation_desc = "Trim compressor idle pressure band and stagger high-draw stamping cycles."
    elif st == "conveyor_slowdown":
        target_id = payload.affectedMachineId or "CONV-001"
        sim_cap[target_id] = max(0.4, 1.0 - sev * 0.5) * jitter
        mit_cap[target_id] = 0.92
        mitigation_desc = f"Clear transfer guide rails and rebalance belt motor torque on {target_id}."
    elif st == "robotic_assembly_delay":
        target_id = payload.affectedMachineId or "ROBOT-001"
        sim_cap[target_id] = max(0.45, 1.0 - sev * 0.45) * jitter
        maint_req = sev >= 0.6
        mit_cap[target_id] = 0.9
        mitigation_desc = f"Recalibrate joint path waypoints and pre-stage sub-assemblies for {target_id}."
    elif st == "multiple_machine_failures":
        targets = [target_id] + [m for m in payload.secondaryMachineIds if m != target_id]
        if len(targets) < 2 and len(machines) >= 2:
            targets.append(machines[1].machineId)
        for tid in targets:
            sim_avail[tid] = max(0.0, 1.0 - sev * 0.85)
            sim_cap[tid] = max(0.15, 1.0 - sev * 0.75)
            mit_avail[tid] = max(0.6, sim_avail[tid] + 0.4)
            mit_cap[tid] = 0.8
        maint_req = True
        mitigation_desc = f"Prioritize parallel recovery crews on {', '.join(targets)} and activate buffer stock."
    else:  # production_bottleneck
        sim_cap[target_id] = max(0.45, 1.0 - sev * 0.5)
        mit_cap[target_id] = 0.94
        mitigation_desc = f"Relieve bottleneck on {target_id} via cycle rebalancing and preventive tuning."

    sim_metrics, impacts = evaluate_state(
        f"Scenario: {st.replace('_', ' ').title()}",
        sim_cap,
        sim_avail,
        sim_demand,
        sim_rate,
        maint_req,
    )
    mit_metrics, _ = evaluate_state(
        "Mitigated Strategy",
        mit_cap,
        mit_avail,
        mit_demand,
        sim_rate,
        False,
    )

    if not impacts:
        impacts.append("Scenario maintains sufficient capacity to satisfy target demand within shift.")

    assumptions = [
        f"Deterministic simulation evaluated with fixed seed={payload.seed} over {payload.durationHours:.1f}h horizon.",
        f"Baseline target demand rate = {payload.baselineDemandUnitsPerHour:.1f} units/hr; demand multiplier = {sim_demand:.2f}x.",
        "Live factory simulation state and MongoDB machine records were NOT modified during this calculation.",
        f"Tariff rate modeled at ${sim_rate:.3f}/kWh.",
    ]

    return WhatIfScenarioResponse(
        scenarioType=payload.scenarioType,
        seed=payload.seed,
        currentCondition=current_metrics,
        simulatedScenario=sim_metrics,
        mitigationStrategy=mit_metrics,
        downstreamImpacts=impacts,
        mitigationDescription=mitigation_desc,
        assumptions=assumptions,
    )
