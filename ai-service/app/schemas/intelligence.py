from typing import Any, Literal
from pydantic import BaseModel, Field


class ParameterRangeSpec(BaseModel):
    min: float
    max: float
    nominal: float
    unit: str = ""


class ThresholdBoundSpec(BaseModel):
    min: float | None = None
    max: float | None = None


class ParameterBaselineSpec(BaseModel):
    mean: float
    stdDev: float = Field(gt=0)
    sampleCount: int = 0


class AnomalyAnalysisRequest(BaseModel):
    machineId: str
    applicableParameters: list[str]
    currentTelemetry: dict[str, Any]
    historicalTelemetry: list[dict[str, Any]] = Field(default_factory=list)
    operatingRanges: dict[str, ParameterRangeSpec]
    warningThresholds: dict[str, ThresholdBoundSpec]
    criticalThresholds: dict[str, ThresholdBoundSpec]
    baselines: dict[str, ParameterBaselineSpec] = Field(default_factory=dict)
    zScoreThreshold: float = 2.5
    ewmaAlpha: float = 0.3


class DetectedAnomaly(BaseModel):
    machineId: str
    parameter: str
    observedValue: float
    expectedValue: str
    baselineMean: float | None = None
    zScore: float | None = None
    ewmaValue: float | None = None
    severity: Literal["low", "medium", "high", "critical"]
    detectionMethod: str
    explanation: str


class AnomalyAnalysisResponse(BaseModel):
    machineId: str
    anomalies: list[DetectedAnomaly]
    parameterStatistics: dict[str, dict[str, float]]
    method: str = "z_score_ewma_threshold_hybrid"


class HealthWeights(BaseModel):
    temperature: float = 0.25
    vibration: float = 0.25
    loadAndPressure: float = 0.20
    anomalyFrequency: float = 0.15
    operatingAgeAndTrend: float = 0.15


class MachineHealthRequest(BaseModel):
    machineId: str
    status: str = "running"
    applicableParameters: list[str]
    currentTelemetry: dict[str, Any]
    historicalTelemetry: list[dict[str, Any]] = Field(default_factory=list)
    operatingRanges: dict[str, ParameterRangeSpec]
    warningThresholds: dict[str, ThresholdBoundSpec]
    criticalThresholds: dict[str, ThresholdBoundSpec]
    operatingHours: float = 0.0
    maintenanceIntervalHours: float = 500.0
    recentAnomalyCount: int = 0
    weights: HealthWeights = Field(default_factory=HealthWeights)


class ContributingFactor(BaseModel):
    parameter: str
    impact: Literal["low", "medium", "high", "critical"]
    deduction: float
    detail: str


class MachineHealthResponse(BaseModel):
    machineId: str
    healthScore: float
    category: Literal["healthy", "warning", "critical", "maintenance", "offline"]
    contributingFactors: list[ContributingFactor]
    calculationExplanation: str
    method: str = "weighted_statistical_health_score"
    calculationVersion: str = "1.0"


class FailureRiskRequest(BaseModel):
    machineId: str
    status: str = "running"
    healthScore: float
    applicableParameters: list[str]
    currentTelemetry: dict[str, Any]
    historicalTelemetry: list[dict[str, Any]] = Field(default_factory=list)
    operatingRanges: dict[str, ParameterRangeSpec]
    warningThresholds: dict[str, ThresholdBoundSpec]
    criticalThresholds: dict[str, ThresholdBoundSpec]
    recentAnomalyCount: int = 0
    operatingHours: float = 0.0
    maintenanceIntervalHours: float = 500.0
    hoursSinceLastMaintenance: float = 0.0


class FailureRiskResponse(BaseModel):
    machineId: str
    riskScore: float
    category: Literal["low", "moderate", "high", "critical"]
    riskType: str = "rule_based_risk_score"
    contributingFactors: list[str]
    recommendedAction: str
    supportingTelemetry: dict[str, Any]
    disclaimer: str = (
        "Rule-based operational risk score derived from telemetry rules and anomaly history; "
        "not a calibrated statistical failure probability."
    )


class HealthHistoryPoint(BaseModel):
    healthScore: float
    operatingHours: float
    timestamp: str | None = None


class RULRequest(BaseModel):
    machineId: str
    currentHealthScore: float
    healthHistory: list[HealthHistoryPoint] = Field(default_factory=list)
    recentAnomalyCount: int = 0
    maintenanceThresholdHealth: float = 45.0
    status: str = "running"


class RULResponse(BaseModel):
    machineId: str
    estimatedHours: float | None
    degradationRatePerHour: float
    degradationTrend: Literal["stable", "gradual_decline", "accelerating_decline", "insufficient_data"]
    assumptions: list[str]
    dataSufficiency: Literal["sufficient", "limited", "insufficient"]
    uncertaintyDescription: str


class AdaptiveBaselineRequest(BaseModel):
    machineId: str
    applicableParameters: list[str]
    historicalTelemetry: list[dict[str, Any]]
    currentBaselines: dict[str, ParameterBaselineSpec]
    warningThresholds: dict[str, ThresholdBoundSpec]
    criticalThresholds: dict[str, ThresholdBoundSpec]


class BaselineProposalItem(BaseModel):
    parameter: str
    currentMean: float
    proposedMean: float
    currentStdDev: float
    proposedStdDev: float
    driftSigma: float
    sampleCount: int
    reason: str
    requiresHumanApproval: bool = True


class AdaptiveBaselineResponse(BaseModel):
    machineId: str
    proposals: list[BaselineProposalItem]
    method: str = "rolling_baseline_drift_evaluation"
    note: str = (
        "Adaptive Factory Intelligence proposes non-safety-critical baseline updates only; "
        "critical thresholds are never modified automatically."
    )


class ProductionSample(BaseModel):
    machineId: str
    productionStage: str
    plannedCount: float
    actualCount: float
    goodCount: float
    rejectedCount: float
    cycleTime: float
    idealCycleTime: float
    downtime: float
    plannedTime: float
    operatingTime: float
    queueLength: float = 0.0
    status: str = "running"


class OEEBreakdown(BaseModel):
    availability: float
    performance: float
    quality: float
    oee: float
    explanation: str


class BottleneckItem(BaseModel):
    machineId: str
    productionStage: str
    severity: Literal["low", "medium", "high", "critical"]
    bottleneckScore: float
    cycleTimeRatio: float
    utilization: float
    queueLength: float
    expectedProductionImpact: str
    supportingMetrics: dict[str, float]
    suggestedCorrectiveAction: str


class BottleneckAnalysisRequest(BaseModel):
    records: list[ProductionSample]


class BottleneckAnalysisResponse(BaseModel):
    oee: OEEBreakdown
    primaryBottleneck: BottleneckItem | None
    bottlenecks: list[BottleneckItem]
    affectedStages: list[str]


class OptimizationOrderInput(BaseModel):
    orderId: str
    productType: str
    remainingQuantity: int
    priorityWeight: int = 1
    dueHours: float = 24.0


class OptimizationMachineInput(BaseModel):
    machineId: str
    productionStage: str
    status: str
    capacityPerHour: float
    healthScore: float
    hasMaintenanceConflict: bool = False
    maintenanceWindowHours: float = 0.0


class ProductionOptimizeRequest(BaseModel):
    orders: list[OptimizationOrderInput]
    machines: list[OptimizationMachineInput]
    shiftHours: float = 16.0


class ScheduledOrderSlot(BaseModel):
    orderId: str
    productType: str
    quantity: int
    assignedSequence: int
    startHour: float
    endHour: float
    allocatedLineRatePerHour: float
    priorityWeight: int


class ProductionOptimizeResponse(BaseModel):
    solverStatus: str
    existingSchedule: list[ScheduledOrderSlot]
    optimizedSchedule: list[ScheduledOrderSlot]
    expectedThroughputDeltaPct: float
    resourceUtilizationDeltaPct: float
    constraints: list[str]
    explanation: str


class EnergyRecordInput(BaseModel):
    machineId: str
    energyConsumed: float
    powerKw: float
    operatingState: str
    productionCount: float
    goodCount: float
    idleEnergy: float = 0.0
    timestamp: str | None = None


class EnergyAnalysisRequest(BaseModel):
    records: list[EnergyRecordInput]
    electricityRatePerKwh: float = 0.14
    forecastHorizonSteps: int = 12


class MachineEnergySummary(BaseModel):
    machineId: str
    totalEnergyKwh: float
    idleEnergyKwh: float
    idleSharePct: float
    goodUnits: float
    energyPerUnitKwh: float | None
    averagePowerKw: float
    peakPowerKw: float
    spikeDetected: bool
    inefficiencyFlag: bool


class EnergyForecastPoint(BaseModel):
    step: int
    projectedEnergyKwh: float
    baselineMovingAvgKwh: float


class EnergyAnalysisResponse(BaseModel):
    totalEnergyKwh: float
    totalIdleEnergyKwh: float
    totalGoodUnits: float
    factoryEnergyPerUnitKwh: float | None
    estimatedEnergyCost: float
    peakDemandKw: float
    machineBreakdown: list[MachineEnergySummary]
    opportunities: list[str]
    forecast: list[EnergyForecastPoint]
    forecastAssumptions: list[str]
    forecastLimitations: str


class ScenarioMachineSnapshot(BaseModel):
    machineId: str
    name: str
    productionStage: str
    status: str
    capacityPerHour: float
    idealCycleTimeSec: float
    ratedPowerKw: float
    idlePowerKw: float
    healthScore: float


class WhatIfScenarioRequest(BaseModel):
    scenarioType: Literal[
        "cnc_failure",
        "hydraulic_press_degradation",
        "increased_demand",
        "reduced_demand",
        "scheduled_maintenance",
        "energy_price_increase",
        "conveyor_slowdown",
        "robotic_assembly_delay",
        "multiple_machine_failures",
        "production_bottleneck",
    ]
    affectedMachineId: str | None = None
    secondaryMachineIds: list[str] = Field(default_factory=list)
    durationHours: float = Field(default=8.0, gt=0, le=168)
    severity: float = Field(default=0.75, ge=0.1, le=1.0)
    demandMultiplier: float = Field(default=1.0, ge=0.2, le=3.0)
    machineAvailabilityPct: float = Field(default=100.0, ge=0.0, le=100.0)
    maintenanceDurationHours: float = Field(default=2.0, ge=0.0, le=48.0)
    electricityRatePerKwh: float = Field(default=0.14, gt=0)
    seed: int = 42
    machines: list[ScenarioMachineSnapshot]
    baselineDemandUnitsPerHour: float = 90.0


class ScenarioComparisonMetrics(BaseModel):
    label: str
    effectiveAvailabilityPct: float
    expectedThroughputPerHour: float
    expectedTotalOutput: float
    productionDelayHours: float
    bottleneckMachineId: str
    bottleneckStage: str
    estimatedEnergyKwh: float
    estimatedEnergyCost: float
    maintenanceRequired: bool


class WhatIfScenarioResponse(BaseModel):
    scenarioType: str
    seed: int
    currentCondition: ScenarioComparisonMetrics
    simulatedScenario: ScenarioComparisonMetrics
    mitigationStrategy: ScenarioComparisonMetrics
    downstreamImpacts: list[str]
    mitigationDescription: str
    assumptions: list[str]


class CopilotMessageHistory(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class CopilotChatRequest(BaseModel):
    conversationId: str
    factoryId: str
    userId: str
    userRole: str
    language: Literal["en", "hi", "mr"] = "en"
    message: str
    history: list[CopilotMessageHistory] = Field(default_factory=list)
    toolCallbackBaseUrl: str


class CopilotChatResponse(BaseModel):
    reply: str
    toolCallsExecuted: list[dict[str, Any]] = Field(default_factory=list)
    modelUsed: str
    tokenUsage: dict[str, int] = Field(default_factory=dict)
    dataTimestamp: str
    groqConfigured: bool = True
