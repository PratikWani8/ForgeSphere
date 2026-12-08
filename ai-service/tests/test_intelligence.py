from unittest.mock import AsyncMock, MagicMock, patch
from fastapi.testclient import TestClient
import pytest

from app.core.config import get_settings
from app.intelligence.anomaly_detection.detector import (
    compute_ewma,
    compute_moving_average,
    compute_z_score,
    detect_anomalies,
)
from app.intelligence.energy_analysis.analyzer import analyze_energy
from app.intelligence.failure_risk.scorer import calculate_failure_risk
from app.intelligence.health_scoring.calculator import calculate_machine_health
from app.intelligence.optimization.scheduler import optimize_production_schedule
from app.intelligence.production_analysis.analyzer import analyze_production_and_bottlenecks
from app.intelligence.rul_estimation.estimator import estimate_rul
from app.main import app
from app.schemas.intelligence import (
    AnomalyAnalysisRequest,
    BottleneckAnalysisRequest,
    EnergyAnalysisRequest,
    EnergyRecordInput,
    FailureRiskRequest,
    HealthHistoryPoint,
    MachineHealthRequest,
    OptimizationMachineInput,
    OptimizationOrderInput,
    ParameterBaselineSpec,
    ParameterRangeSpec,
    ProductionOptimizeRequest,
    ProductionSample,
    RULRequest,
    ScenarioMachineSnapshot,
    ThresholdBoundSpec,
    WhatIfScenarioRequest,
)
from app.simulation.what_if import run_what_if_scenario

client = TestClient(app)
SECRET = get_settings().ai_service_secret


def _cnc_ranges():
    return {
        "temperature": ParameterRangeSpec(min=35, max=75, nominal=52, unit="°C"),
        "vibration": ParameterRangeSpec(min=0.5, max=3.5, nominal=1.8, unit="mm/s"),
        "torque": ParameterRangeSpec(min=20, max=75, nominal=48, unit="Nm"),
    }


def _cnc_warn():
    return {
        "temperature": ThresholdBoundSpec(max=72),
        "vibration": ThresholdBoundSpec(max=3.8),
        "torque": ThresholdBoundSpec(max=72),
    }


def _cnc_crit():
    return {
        "temperature": ThresholdBoundSpec(max=85),
        "vibration": ThresholdBoundSpec(max=5.5),
        "torque": ThresholdBoundSpec(max=85),
    }


def test_statistical_primitives():
    vals = [10.0, 12.0, 14.0, 16.0]
    assert compute_moving_average(vals, window=2) == pytest.approx(15.0)
    assert compute_moving_average([], window=5) == 0.0
    ewma = compute_ewma([10.0, 10.0, 20.0], alpha=0.5)
    assert ewma == pytest.approx(15.0)
    assert compute_z_score(16.0, 10.0, 2.0) == pytest.approx(3.0)
    assert compute_z_score(10.0, 10.0, 0.0) == 0.0


def test_anomaly_detection_threshold_and_z_score():
    hist = [{"temperature": 52.0, "vibration": 1.8, "torque": 48.0} for _ in range(12)]
    req = AnomalyAnalysisRequest(
        machineId="CNC-001",
        applicableParameters=["temperature", "vibration", "torque"],
        currentTelemetry={"temperature": 76.0, "vibration": 4.2, "torque": 49.0},
        historicalTelemetry=hist,
        operatingRanges=_cnc_ranges(),
        warningThresholds=_cnc_warn(),
        criticalThresholds=_cnc_crit(),
        baselines={"vibration": ParameterBaselineSpec(mean=1.8, stdDev=0.25, sampleCount=12)},
    )
    res = detect_anomalies(req)
    params = {a.parameter: a for a in res.anomalies}
    assert "temperature" in params
    assert "vibration" in params
    assert "torque" not in params
    assert params["vibration"].severity in ("high", "critical")


def test_machine_health_and_failure_risk_explainable():
    health_req = MachineHealthRequest(
        machineId="CNC-001",
        status="running",
        applicableParameters=["temperature", "vibration", "torque"],
        currentTelemetry={"temperature": 81.0, "vibration": 4.9, "torque": 68.0},
        operatingRanges=_cnc_ranges(),
        warningThresholds=_cnc_warn(),
        criticalThresholds=_cnc_crit(),
        operatingHours=320.0,
        maintenanceIntervalHours=500.0,
        recentAnomalyCount=3,
    )
    h_res = calculate_machine_health(health_req)
    assert 0.0 <= h_res.healthScore < 75.0
    assert h_res.category in ("warning", "critical")
    assert len(h_res.contributingFactors) >= 2

    risk_req = FailureRiskRequest(
        machineId="CNC-001",
        status="running",
        healthScore=h_res.healthScore,
        applicableParameters=["temperature", "vibration", "torque"],
        currentTelemetry={"temperature": 81.0, "vibration": 4.9, "torque": 68.0},
        operatingRanges=_cnc_ranges(),
        warningThresholds=_cnc_warn(),
        criticalThresholds=_cnc_crit(),
        recentAnomalyCount=3,
        operatingHours=320.0,
        hoursSinceLastMaintenance=460.0,
        maintenanceIntervalHours=500.0,
    )
    r_res = calculate_failure_risk(risk_req)
    assert r_res.riskType == "rule_based_risk_score"
    assert r_res.riskScore >= 50.0
    assert "probability" not in r_res.recommendedAction.lower()


def test_rul_insufficient_data_vs_linear_trend():
    insufficient = estimate_rul(
        RULRequest(
            machineId="CNC-001",
            currentHealthScore=88.0,
            healthHistory=[HealthHistoryPoint(healthScore=89.0, operatingHours=10.0)],
        )
    )
    assert insufficient.dataSufficiency == "insufficient"
    assert insufficient.estimatedHours is None

    pts = [
        HealthHistoryPoint(healthScore=92.0 - i * 1.5, operatingHours=100.0 + i * 0.5)
        for i in range(12)
    ]
    sufficient = estimate_rul(
        RULRequest(
            machineId="CNC-001",
            currentHealthScore=75.5,
            healthHistory=pts,
            recentAnomalyCount=1,
        )
    )
    assert sufficient.dataSufficiency == "sufficient"
    assert sufficient.estimatedHours is not None and sufficient.estimatedHours > 0


def test_oee_zero_denominator_and_bottleneck():
    empty_res = analyze_production_and_bottlenecks(BottleneckAnalysisRequest(records=[]))
    assert empty_res.oee.oee == 0.0

    zero_denom = analyze_production_and_bottlenecks(
        BottleneckAnalysisRequest(
            records=[
                ProductionSample(
                    machineId="CNC-001",
                    productionStage="CNC Machining",
                    plannedCount=10,
                    actualCount=0,
                    goodCount=0,
                    rejectedCount=0,
                    cycleTime=0,
                    idealCycleTime=32,
                    downtime=60,
                    plannedTime=0,
                    operatingTime=0,
                    queueLength=12,
                    status="offline",
                )
            ]
        )
    )
    assert zero_denom.oee.oee == 0.0
    assert zero_denom.primaryBottleneck is not None
    assert zero_denom.primaryBottleneck.machineId == "CNC-001"


def test_energy_zero_good_units_and_forecast():
    res = analyze_energy(
        EnergyAnalysisRequest(
            records=[
                EnergyRecordInput(
                    machineId="COMP-001",
                    energyConsumed=1.2,
                    powerKw=18.0,
                    operatingState="idle",
                    productionCount=0,
                    goodCount=0,
                    idleEnergy=1.2,
                    timestamp="t1",
                ),
                EnergyRecordInput(
                    machineId="COMP-001",
                    energyConsumed=1.4,
                    powerKw=22.0,
                    operatingState="idle",
                    productionCount=0,
                    goodCount=0,
                    idleEnergy=1.4,
                    timestamp="t2",
                ),
            ],
            forecastHorizonSteps=5,
        )
    )
    assert res.factoryEnergyPerUnitKwh is None
    assert len(res.forecast) == 5
    assert any("idle" in opp.lower() for opp in res.opportunities)


def test_ortools_production_optimization():
    req = ProductionOptimizeRequest(
        orders=[
            OptimizationOrderInput(
                orderId="ORD-1", productType="Shaft", remainingQuantity=200, priorityWeight=1, dueHours=12
            ),
            OptimizationOrderInput(
                orderId="ORD-2", productType="Block", remainingQuantity=150, priorityWeight=5, dueHours=4
            ),
        ],
        machines=[
            OptimizationMachineInput(
                machineId="CNC-001",
                productionStage="CNC Machining",
                status="running",
                capacityPerHour=110,
                healthScore=92,
            )
        ],
    )
    res = optimize_production_schedule(req)
    assert res.solverStatus in ("OPTIMAL", "FEASIBLE")
    assert len(res.optimizedSchedule) == 2
    assert res.optimizedSchedule[0].orderId == "ORD-2"


def test_what_if_scenario_reproducibility():
    machines = [
        ScenarioMachineSnapshot(
            machineId="CNC-001",
            name="CNC",
            productionStage="CNC Machining",
            status="running",
            capacityPerHour=110,
            idealCycleTimeSec=32,
            ratedPowerKw=18.5,
            idlePowerKw=3.2,
            healthScore=92,
        ),
        ScenarioMachineSnapshot(
            machineId="PRESS-001",
            name="Press",
            productionStage="Hydraulic Pressing",
            status="running",
            capacityPerHour=105,
            idealCycleTimeSec=34,
            ratedPowerKw=22.0,
            idlePowerKw=4.0,
            healthScore=90,
        ),
    ]
    req = WhatIfScenarioRequest(
        scenarioType="cnc_failure",
        affectedMachineId="CNC-001",
        durationHours=8,
        severity=0.9,
        seed=77,
        machines=machines,
    )
    r1 = run_what_if_scenario(req)
    r2 = run_what_if_scenario(req)
    assert r1.simulatedScenario == r2.simulatedScenario
    assert r1.simulatedScenario.expectedTotalOutput < r1.currentCondition.expectedTotalOutput


def test_api_security_and_copilot_mock():
    unauth = client.get("/intelligence/methods")
    assert unauth.status_code == 401

    auth = client.get("/intelligence/methods", headers={"X-AI-Service-Secret": SECRET})
    assert auth.status_code == 200
    assert auth.json()["mlModelsTrained"] is False

    # Test Copilot gracefully reporting when key is missing or executing mocked Groq response
    with patch("app.groq.client.get_settings") as mock_settings:
        s = get_settings().model_copy()
        s.groq_api_key = ""
        mock_settings.return_value = s
        res = client.post(
            "/copilot/chat",
            headers={"X-AI-Service-Secret": SECRET},
            json={
                "conversationId": "c1",
                "factoryId": "f1",
                "userId": "u1",
                "userRole": "Admin",
                "message": "Status?",
                "toolCallbackBaseUrl": "http://localhost:5000/api/v1/internal/copilot-tools",
            },
        )
        assert res.status_code == 200
        assert res.json()["groqConfigured"] is False

    # Mock full Groq tool call loop
    mock_tool_call = MagicMock()
    mock_tool_call.id = "tc_1"
    mock_tool_call.function.name = "get_machine_health"
    mock_tool_call.function.arguments = '{"machineId": "CNC-001"}'

    first_msg = MagicMock()
    first_msg.content = ""
    first_msg.tool_calls = [mock_tool_call]
    first_resp = MagicMock()
    first_resp.choices = [MagicMock(message=first_msg)]
    first_resp.usage = MagicMock(prompt_tokens=100, completion_tokens=20)

    second_msg = MagicMock()
    second_msg.content = "CNC-001 health score is 76.5 (warning)."
    second_msg.tool_calls = None
    second_resp = MagicMock()
    second_resp.choices = [MagicMock(message=second_msg)]
    second_resp.usage = MagicMock(prompt_tokens=150, completion_tokens=30)

    with (
        patch("app.groq.client.get_settings") as mock_settings,
        patch("app.groq.client.AsyncGroq") as mock_groq_cls,
        patch("app.groq.client.execute_backend_tool", new_callable=AsyncMock) as mock_tool_exec,
    ):
        s = get_settings().model_copy()
        s.groq_api_key = "gsk_test_key"
        mock_settings.return_value = s
        mock_client = MagicMock()
        mock_client.chat.completions.create = AsyncMock(side_effect=[first_resp, second_resp])
        mock_groq_cls.return_value = mock_client
        mock_tool_exec.return_value = {"machineId": "CNC-001", "healthScore": 76.5}

        res = client.post(
            "/copilot/chat",
            headers={"X-AI-Service-Secret": SECRET},
            json={
                "conversationId": "c1",
                "factoryId": "f1",
                "userId": "u1",
                "userRole": "Admin",
                "message": "How is CNC-001?",
                "toolCallbackBaseUrl": "http://localhost:5000/api/v1/internal/copilot-tools",
            },
        )
        assert res.status_code == 200
        body = res.json()
        assert body["groqConfigured"] is True
        assert "76.5" in body["reply"]
        assert body["toolCallsExecuted"][0]["name"] == "get_machine_health"
        assert body["tokenUsage"]["totalTokens"] == 300


def test_adaptive_baselines_drift_and_safety_guards():
    from app.intelligence.adaptive_baselines import evaluate_adaptive_baselines
    from app.schemas.intelligence import AdaptiveBaselineRequest

    # Insufficient samples -> no proposals
    short = evaluate_adaptive_baselines(
        AdaptiveBaselineRequest(
            machineId="CNC-001",
            applicableParameters=["temperature"],
            historicalTelemetry=[{"temperature": 55.0}] * 5,
            currentBaselines={"temperature": ParameterBaselineSpec(mean=52.0, stdDev=2.0, sampleCount=20)},
            warningThresholds={},
            criticalThresholds={},
        )
    )
    assert short.proposals == []

    # Persistent safe shift (~1.5 sigma) -> proposal requiring human approval
    # Excessive excursion (>3 sigma) -> skipped (treated as anomaly, not baseline)
    # Near warning limit -> skipped (safety guard)
    hist = [{"temperature": 55.0, "vibration": 1.9, "torque": 74.0} for _ in range(15)]
    res = evaluate_adaptive_baselines(
        AdaptiveBaselineRequest(
            machineId="CNC-001",
            applicableParameters=["temperature", "vibration", "torque", "missing"],
            historicalTelemetry=hist,
            currentBaselines={
                "temperature": ParameterBaselineSpec(mean=52.0, stdDev=2.0, sampleCount=25),
                "vibration": ParameterBaselineSpec(mean=1.8, stdDev=0.3, sampleCount=25),
                "torque": ParameterBaselineSpec(mean=68.0, stdDev=3.0, sampleCount=25),
            },
            warningThresholds={"torque": ThresholdBoundSpec(max=72.0)},
            criticalThresholds={"temperature": ThresholdBoundSpec(max=85.0)},
        )
    )
    assert [p.parameter for p in res.proposals] == ["temperature"]
    assert res.proposals[0].requiresHumanApproval is True


def test_detector_health_risk_rul_production_and_energy_branches():
    # 1. Anomaly detector fallback regimes (baseline-only, range-only, generic, low/medium warn, EWMA shift)
    det_res = detect_anomalies(
        AnomalyAnalysisRequest(
            machineId="PRESS-001",
            applicableParameters=["pressure", "tempWarnOnly", "statSpike", "ewmaShift", "rawParam", "absent"],
            currentTelemetry={
                "pressure": 88.0,
                "tempWarnOnly": 73.0,
                "statSpike": 62.0,
                "ewmaShift": 54.0,
                "rawParam": 10.0,
            },
            historicalTelemetry=[
                {"statSpike": 50.0, "ewmaShift": 50.0 + i * 0.8} for i in range(6)
            ],
            operatingRanges={
                "pressure": ParameterRangeSpec(min=120, max=220, nominal=170, unit="bar"),
                "statSpike": ParameterRangeSpec(min=40, max=60, nominal=50, unit="°C"),
                "ewmaShift": ParameterRangeSpec(min=40, max=60, nominal=50, unit="°C"),
            },
            warningThresholds={
                "pressure": ThresholdBoundSpec(min=105),
                "tempWarnOnly": ThresholdBoundSpec(max=72),
            },
            criticalThresholds={"pressure": ThresholdBoundSpec(min=90)},
            baselines={"pressure": ParameterBaselineSpec(mean=170.0, stdDev=8.0, sampleCount=20)},
        )
    )
    by_p = {a.parameter: a for a in det_res.anomalies}
    assert by_p["pressure"].severity == "critical"
    assert by_p["tempWarnOnly"].detectionMethod == "machine_warning_threshold"
    assert by_p["statSpike"].severity == "high"

    # 2. Health scoring: offline, maintenance, trend worsening, and lower bound pressure penalty
    off_h = calculate_machine_health(
        MachineHealthRequest(
            machineId="CNC-001",
            status="offline",
            applicableParameters=[],
            currentTelemetry={},
            operatingRanges={},
            warningThresholds={},
            criticalThresholds={},
        )
    )
    assert off_h.healthScore == 0.0 and off_h.category == "offline"

    maint_h = calculate_machine_health(
        MachineHealthRequest(
            machineId="PRESS-001",
            status="maintenance",
            applicableParameters=["pressure", "temperature"],
            currentTelemetry={"pressure": 100.0, "temperature": 52.0},
            historicalTelemetry=[
                {"vibration": 1.0, "temperature": 45.0},
                {"vibration": 1.2, "temperature": 48.0},
                {"vibration": 1.5, "temperature": 50.0},
                {"vibration": 1.8, "temperature": 54.0},
                {"vibration": 2.1, "temperature": 56.0},
            ],
            operatingRanges={
                "pressure": ParameterRangeSpec(min=120, max=220, nominal=170, unit="bar"),
                "temperature": ParameterRangeSpec(min=35, max=75, nominal=52, unit="°C"),
            },
            warningThresholds={"pressure": ThresholdBoundSpec(min=110)},
            criticalThresholds={"pressure": ThresholdBoundSpec(min=95)},
        )
    )
    assert maint_h.category == "maintenance"

    # 3. Failure risk branches: offline, maintenance, nominal low, critical pressure & increasing temp trend
    assert (
        calculate_failure_risk(
            FailureRiskRequest(
                machineId="X",
                status="offline",
                healthScore=0,
                applicableParameters=[],
                currentTelemetry={},
                operatingRanges={},
                warningThresholds={},
                criticalThresholds={},
            )
        ).riskScore
        == 95.0
    )
    assert (
        calculate_failure_risk(
            FailureRiskRequest(
                machineId="X",
                status="maintenance",
                healthScore=80,
                applicableParameters=[],
                currentTelemetry={},
                operatingRanges={},
                warningThresholds={},
                criticalThresholds={},
            )
        ).riskScore
        == 15.0
    )
    low_risk = calculate_failure_risk(
        FailureRiskRequest(
            machineId="X",
            status="running",
            healthScore=98,
            applicableParameters=[],
            currentTelemetry={},
            operatingRanges={},
            warningThresholds={},
            criticalThresholds={},
        )
    )
    assert low_risk.category == "low"

    crit_risk = calculate_failure_risk(
        FailureRiskRequest(
            machineId="PRESS-001",
            status="running",
            healthScore=40.0,
            applicableParameters=["temperature", "vibration", "pressure", "load"],
            currentTelemetry={"temperature": 88.0, "vibration": 6.0, "pressure": 88.0, "load": 92.0},
            historicalTelemetry=[{"temperature": 50.0 + i * 2.0} for i in range(6)],
            operatingRanges={},
            warningThresholds={"pressure": ThresholdBoundSpec(min=110)},
            criticalThresholds={
                "temperature": ThresholdBoundSpec(max=85),
                "vibration": ThresholdBoundSpec(max=5.5),
                "pressure": ThresholdBoundSpec(min=95),
            },
            recentAnomalyCount=4,
            hoursSinceLastMaintenance=520.0,
            maintenanceIntervalHours=500.0,
        )
    )
    assert crit_risk.category == "critical"

    # 4. RUL flat/improving trend branch
    stable_rul = estimate_rul(
        RULRequest(
            machineId="CONV-001",
            currentHealthScore=94.0,
            healthHistory=[HealthHistoryPoint(healthScore=92.0 + i * 0.2, operatingHours=10.0 + i) for i in range(8)],
        )
    )
    assert stable_rul.degradationTrend == "stable"
    assert stable_rul.estimatedHours is not None and stable_rul.estimatedHours >= 900.0

    # 5. Production analysis healthy & warning bottlenecks
    prod = analyze_production_and_bottlenecks(
        BottleneckAnalysisRequest(
            records=[
                ProductionSample(
                    machineId="CNC-001",
                    productionStage="CNC Machining",
                    plannedCount=50,
                    actualCount=48,
                    goodCount=47,
                    rejectedCount=1,
                    cycleTime=42,
                    idealCycleTime=32,
                    downtime=2,
                    plannedTime=100,
                    operatingTime=98,
                    queueLength=10,
                    status="warning",
                ),
                ProductionSample(
                    machineId="PACK-001",
                    productionStage="Packaging",
                    plannedCount=50,
                    actualCount=50,
                    goodCount=50,
                    rejectedCount=0,
                    cycleTime=20,
                    idealCycleTime=20,
                    downtime=0,
                    plannedTime=100,
                    operatingTime=100,
                    queueLength=1,
                    status="running",
                ),
            ]
        )
    )
    assert prod.oee.oee > 50.0
    assert prod.primaryBottleneck is not None

    # 6. Energy analysis with active production
    e_res = analyze_energy(
        EnergyAnalysisRequest(
            records=[
                EnergyRecordInput(
                    machineId="CNC-001",
                    energyConsumed=5.0,
                    powerKw=22.0,
                    operatingState="running",
                    productionCount=40,
                    goodCount=38,
                    idleEnergy=0.5,
                    timestamp=f"t{i}",
                )
                for i in range(4)
            ],
            forecastHorizonSteps=4,
        )
    )
    assert e_res.factoryEnergyPerUnitKwh is not None


def test_all_what_if_scenarios_and_empty_snapshot():
    empty = run_what_if_scenario(WhatIfScenarioRequest(scenarioType="cnc_failure", machines=[]))
    assert empty.currentCondition.bottleneckMachineId == "NONE"

    machines = [
        ScenarioMachineSnapshot(
            machineId="CNC-001",
            name="CNC",
            productionStage="CNC Machining",
            status="running",
            capacityPerHour=110,
            idealCycleTimeSec=32,
            ratedPowerKw=18.5,
            idlePowerKw=3.2,
            healthScore=92,
        ),
        ScenarioMachineSnapshot(
            machineId="COMP-001",
            name="Compressor",
            productionStage="Surface Finishing",
            status="running",
            capacityPerHour=120,
            idealCycleTimeSec=30,
            ratedPowerKw=15.0,
            idlePowerKw=4.5,
            healthScore=89,
        ),
    ]
    for st in [
        "hydraulic_press_degradation",
        "increased_demand",
        "reduced_demand",
        "scheduled_maintenance",
        "energy_price_increase",
        "conveyor_slowdown",
        "robotic_assembly_delay",
        "multiple_machine_failures",
        "production_bottleneck",
    ]:
        out = run_what_if_scenario(
            WhatIfScenarioRequest(
                scenarioType=st,  # type: ignore[arg-type]
                affectedMachineId="CNC-001",
                secondaryMachineIds=["COMP-001"],
                durationHours=8,
                severity=0.8,
                machines=machines,
            )
        )
        assert len(out.assumptions) >= 3
        assert out.mitigationStrategy.expectedTotalOutput >= 0


@pytest.mark.asyncio
async def test_tools_registry_security_and_groq_error_handling():
    import httpx
    from groq import APIStatusError, RateLimitError
    from app.groq.client import GroqCopilotService
    from app.schemas.intelligence import CopilotChatRequest
    from app.tools.registry import (
        _validate_callback_url,
        close_http_client,
        execute_backend_tool,
        safe_parse_tool_args,
    )

    assert _validate_callback_url("http://127.0.0.1:5000/api/v1/internal/copilot-tools/") == (
        "http://127.0.0.1:5000/api/v1/internal/copilot-tools"
    )
    with pytest.raises(ValueError):
        _validate_callback_url("https://evil.example.com/hook")

    disallowed = await execute_backend_tool(
        "drop_database", {}, "http://localhost:5000/api", "f1", "u1"
    )
    assert "error" in disallowed

    assert safe_parse_tool_args(None) == {}
    assert safe_parse_tool_args("not-json") == {}
    assert safe_parse_tool_args("[1, 2]") == {}
    assert safe_parse_tool_args('{"machineId":"CNC-001"}') == {"machineId": "CNC-001"}

    mock_resp = MagicMock()
    mock_resp.json.return_value = {"data": {"ok": True}}
    mock_resp.raise_for_status.return_value = None
    with patch("app.tools.registry.httpx.AsyncClient.post", new_callable=AsyncMock) as mock_post:
        mock_post.return_value = mock_resp
        ok_tool = await execute_backend_tool(
            "get_factory_overview", {}, "http://localhost:5000/api", "f1", "u1"
        )
        assert ok_tool == {"ok": True}
    await close_http_client()

    # Exercise Groq client RateLimitError (429), APIStatusError (401), unexpected error, and aclose
    svc = GroqCopilotService()
    req = CopilotChatRequest(
        conversationId="c-err",
        factoryId="f1",
        userId="u1",
        userRole="Admin",
        message="Check status",
        toolCallbackBaseUrl="http://localhost:5000/api/v1/internal/copilot-tools",
    )
    req_obj = httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")
    with patch("app.groq.client.get_settings") as mock_s, patch(
        "app.groq.client.AsyncGroq"
    ) as mock_groq:
        s = get_settings().model_copy()
        s.groq_api_key = "gsk_test"
        mock_s.return_value = s

        # RateLimitError path
        mock_client = MagicMock()
        mock_client.close = AsyncMock()
        mock_client.chat.completions.create = AsyncMock(
            side_effect=RateLimitError("rate limited", response=httpx.Response(429, request=req_obj), body=None)
        )
        mock_groq.return_value = mock_client
        r429 = await svc.chat(req)
        assert "rate limit" in r429.reply.lower()

        # APIStatusError 401 -> groqConfigured False
        mock_client.chat.completions.create = AsyncMock(
            side_effect=APIStatusError("bad key", response=httpx.Response(401, request=req_obj), body=None)
        )
        r401 = await svc.chat(req)
        assert r401.groqConfigured is False

        # Unexpected exception path
        mock_client.chat.completions.create = AsyncMock(side_effect=RuntimeError("boom"))
        r500 = await svc.chat(req)
        assert "unable to reach groq copilot service" in r500.reply.lower()

        await svc.aclose()
        assert svc._client is None


def test_all_fastapi_routes_and_lifespan():
    with TestClient(app) as tc:
        health = tc.get("/health")
        assert health.status_code == 200
        assert health.json()["mlTrainingUsed"] is False

        hdrs = {"X-AI-Service-Secret": SECRET}
        assert tc.post("/analyze/anomalies", headers=hdrs, json={
            "machineId": "CNC-001",
            "applicableParameters": ["temperature"],
            "currentTelemetry": {"temperature": 52},
            "operatingRanges": {},
            "warningThresholds": {},
            "criticalThresholds": {},
        }).status_code == 200
        assert tc.post("/analyze/machine-health", headers=hdrs, json={
            "machineId": "CNC-001",
            "applicableParameters": [],
            "currentTelemetry": {},
            "operatingRanges": {},
            "warningThresholds": {},
            "criticalThresholds": {},
        }).status_code == 200
        assert tc.post("/analyze/failure-risk", headers=hdrs, json={
            "machineId": "CNC-001",
            "healthScore": 90,
            "applicableParameters": [],
            "currentTelemetry": {},
            "operatingRanges": {},
            "warningThresholds": {},
            "criticalThresholds": {},
        }).status_code == 200
        assert tc.post("/analyze/rul", headers=hdrs, json={
            "machineId": "CNC-001", "currentHealthScore": 90, "healthHistory": []
        }).status_code == 200
        assert tc.post("/analyze/adaptive-baselines", headers=hdrs, json={
            "machineId": "CNC-001",
            "applicableParameters": [],
            "historicalTelemetry": [],
            "currentBaselines": {},
            "warningThresholds": {},
            "criticalThresholds": {},
        }).status_code == 200
        assert tc.post("/analyze/energy", headers=hdrs, json={"records": []}).status_code == 200
        assert tc.post("/analyze/bottlenecks", headers=hdrs, json={"records": []}).status_code == 200
        assert tc.post("/optimize/production", headers=hdrs, json={"orders": [], "machines": []}).status_code == 200
        assert tc.post("/simulate/scenario", headers=hdrs, json={
            "scenarioType": "cnc_failure", "machines": []
        }).status_code == 200

