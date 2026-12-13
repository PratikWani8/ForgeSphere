from fastapi import APIRouter, Depends

from app.core.config import get_settings
from app.core.security import verify_internal_secret
from app.groq.client import GroqCopilotService
from app.intelligence.adaptive_baselines import evaluate_adaptive_baselines
from app.intelligence.anomaly_detection.detector import detect_anomalies
from app.intelligence.energy_analysis.analyzer import analyze_energy
from app.intelligence.failure_risk.scorer import calculate_failure_risk
from app.intelligence.health_scoring.calculator import calculate_machine_health
from app.intelligence.optimization.scheduler import optimize_production_schedule
from app.intelligence.production_analysis.analyzer import analyze_production_and_bottlenecks
from app.intelligence.rul_estimation.estimator import estimate_rul
from app.schemas.intelligence import (
    AdaptiveBaselineRequest,
    AdaptiveBaselineResponse,
    AnomalyAnalysisRequest,
    AnomalyAnalysisResponse,
    BottleneckAnalysisRequest,
    BottleneckAnalysisResponse,
    CopilotChatRequest,
    CopilotChatResponse,
    EnergyAnalysisRequest,
    EnergyAnalysisResponse,
    FailureRiskRequest,
    FailureRiskResponse,
    MachineHealthRequest,
    MachineHealthResponse,
    ProductionOptimizeRequest,
    ProductionOptimizeResponse,
    RULRequest,
    RULResponse,
    WhatIfScenarioRequest,
    WhatIfScenarioResponse,
)
from app.simulation.what_if import run_what_if_scenario

router = APIRouter()
copilot_service = GroqCopilotService()


@router.get("/health")
async def health_check() -> dict:
    settings = get_settings()
    return {
        "status": "ok",
        "service": "forgesphere-ai-intelligence",
        "environment": settings.environment,
        "groqModel": settings.groq_model,
        "groqConfigured": bool(
            settings.groq_api_key and settings.groq_api_key != "your_groq_api_key"
        ),
        "mlTrainingUsed": False,
    }


@router.get("/intelligence/methods", dependencies=[Depends(verify_internal_secret)])
async def list_intelligence_methods() -> dict:
    return {
        "mlModelsTrained": False,
        "methods": [
            {
                "module": "anomaly_detection",
                "technique": "Moving Average + Sample Std Dev + Z-Score + EWMA + Machine Thresholds",
                "trainingRequired": False,
            },
            {
                "module": "machine_health",
                "technique": "Weighted Multi-Factor Statistical Health Scoring (v1.0)",
                "trainingRequired": False,
            },
            {
                "module": "failure_risk",
                "technique": "Rule-Based Operational Risk Scoring (non-probabilistic)",
                "trainingRequired": False,
            },
            {
                "module": "rul_estimation",
                "technique": "Linear Degradation Slope Regression with Data-Sufficiency Guards",
                "trainingRequired": False,
            },
            {
                "module": "production_optimization",
                "technique": "Google OR-Tools CP-SAT Disjunctive Scheduling & OEE Analytics",
                "trainingRequired": False,
            },
            {
                "module": "energy_forecasting",
                "technique": "Holt Linear Double Exponential Smoothing & Moving Average",
                "trainingRequired": False,
            },
            {
                "module": "adaptive_factory_intelligence",
                "technique": "Rolling Baseline Drift Evaluation with Human Approval Gate",
                "trainingRequired": False,
            },
            {
                "module": "copilot",
                "technique": "Groq API Tool-Grounded Natural-Language Intelligence",
                "trainingRequired": False,
            },
        ],
    }


@router.post(
    "/analyze/anomalies",
    response_model=AnomalyAnalysisResponse,
    dependencies=[Depends(verify_internal_secret)],
)
async def analyze_anomalies_endpoint(payload: AnomalyAnalysisRequest) -> AnomalyAnalysisResponse:
    return detect_anomalies(payload)


@router.post(
    "/analyze/machine-health",
    response_model=MachineHealthResponse,
    dependencies=[Depends(verify_internal_secret)],
)
async def analyze_machine_health_endpoint(
    payload: MachineHealthRequest,
) -> MachineHealthResponse:
    return calculate_machine_health(payload)


@router.post(
    "/analyze/failure-risk",
    response_model=FailureRiskResponse,
    dependencies=[Depends(verify_internal_secret)],
)
async def analyze_failure_risk_endpoint(payload: FailureRiskRequest) -> FailureRiskResponse:
    return calculate_failure_risk(payload)


@router.post(
    "/analyze/rul",
    response_model=RULResponse,
    dependencies=[Depends(verify_internal_secret)],
)
async def analyze_rul_endpoint(payload: RULRequest) -> RULResponse:
    return estimate_rul(payload)


@router.post(
    "/analyze/adaptive-baselines",
    response_model=AdaptiveBaselineResponse,
    dependencies=[Depends(verify_internal_secret)],
)
async def analyze_adaptive_baselines_endpoint(
    payload: AdaptiveBaselineRequest,
) -> AdaptiveBaselineResponse:
    return evaluate_adaptive_baselines(payload)


@router.post(
    "/analyze/energy",
    response_model=EnergyAnalysisResponse,
    dependencies=[Depends(verify_internal_secret)],
)
async def analyze_energy_endpoint(payload: EnergyAnalysisRequest) -> EnergyAnalysisResponse:
    return analyze_energy(payload)


@router.post(
    "/analyze/bottlenecks",
    response_model=BottleneckAnalysisResponse,
    dependencies=[Depends(verify_internal_secret)],
)
async def analyze_bottlenecks_endpoint(
    payload: BottleneckAnalysisRequest,
) -> BottleneckAnalysisResponse:
    return analyze_production_and_bottlenecks(payload)


@router.post(
    "/optimize/production",
    response_model=ProductionOptimizeResponse,
    dependencies=[Depends(verify_internal_secret)],
)
async def optimize_production_endpoint(
    payload: ProductionOptimizeRequest,
) -> ProductionOptimizeResponse:
    return optimize_production_schedule(payload)


@router.post(
    "/simulate/scenario",
    response_model=WhatIfScenarioResponse,
    dependencies=[Depends(verify_internal_secret)],
)
async def simulate_scenario_endpoint(
    payload: WhatIfScenarioRequest,
) -> WhatIfScenarioResponse:
    return run_what_if_scenario(payload)


@router.post(
    "/copilot/chat",
    response_model=CopilotChatResponse,
    dependencies=[Depends(verify_internal_secret)],
)
async def copilot_chat_endpoint(payload: CopilotChatRequest) -> CopilotChatResponse:
    return await copilot_service.chat(payload)
