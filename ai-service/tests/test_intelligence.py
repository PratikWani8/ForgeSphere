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
