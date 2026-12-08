export type UserRole =
  | 'Admin'
  | 'Factory Manager'
  | 'Maintenance Engineer'
  | 'Production Manager'
  | 'Analyst';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  profileImage?: string;
}

export type MachineStatus = 'running' | 'warning' | 'critical' | 'maintenance' | 'offline';

export interface ParameterRange {
  min: number;
  max: number;
  nominal: number;
  unit: string;
}

export interface ThresholdBound {
  min?: number;
  max?: number;
}

export interface BaselineProposal {
  parameter: string;
  currentMean: number;
  proposedMean: number;
  currentStdDev: number;
  proposedStdDev: number;
  driftSigma: number;
  sampleCount: number;
  reason: string;
  detectedAt: string;
  status: 'pending' | 'approved' | 'rejected';
}

export interface MachineItem {
  _id: string;
  machineId: string;
  name: string;
  type: 'cnc' | 'hydraulic_press' | 'robotic_arm' | 'conveyor' | 'compressor' | 'packaging';
  factoryId: string;
  productionLineId: string;
  productionStage: string;
  status: MachineStatus;
  operatingRanges: Record<string, ParameterRange>;
  warningThresholds: Record<string, ThresholdBound>;
  criticalThresholds: Record<string, ThresholdBound>;
  currentHealth: {
    score: number;
    category: 'healthy' | 'warning' | 'critical' | 'maintenance' | 'offline';
    failureRiskScore: number;
    failureRiskCategory: 'low' | 'moderate' | 'high' | 'critical';
    rulHours: number | null;
    rulSufficiency: 'sufficient' | 'limited' | 'insufficient';
    lastUpdated: string;
  };
  currentTelemetry: Record<string, number | string>;
  baselineConfig?: {
    parameters: Record<string, { mean: number; stdDev: number; sampleCount: number; lastAdaptedAt?: string }>;
    pendingProposals: BaselineProposal[];
    adaptationHistory: Array<{
      parameter: string;
      previousMean: number;
      newMean: number;
      reason: string;
      approvedBy: string;
      approvedAt: string;
    }>;
  };
  configuration: {
    applicableParameters: string[];
    idealCycleTimeSec: number;
    ratedPowerKw: number;
    idlePowerKw: number;
    capacityPerHour: number;
    downstreamMachineIds: string[];
    maintenanceIntervalHours: number;
    operatingHours: number;
    productionCycles: number;
    lastMaintenanceAt: string;
    position3D: { x: number; y: number; z: number; rotationY: number };
    description: string;
  };
  maintenanceHistory: Array<{
    workOrderId: string;
    maintenanceType: string;
    completedAt: string;
    performedBy: string;
    notes: string;
    durationMinutes: number;
  }>;
  latestAnomaly?: AnomalyItem | null;
}

export interface AnomalyItem {
  _id: string;
  anomalyId: string;
  machineId: string;
  parameter: string;
  observedValue: number;
  expectedValue: string;
  baselineMean?: number;
  zScore?: number;
  ewmaValue?: number;
  severity: 'low' | 'medium' | 'high' | 'critical';
  detectionMethod: string;
  explanation: string;
  status: 'active' | 'acknowledged' | 'resolved';
  occurrenceCount: number;
  lastSeenAt: string;
  timestamp: string;
}

export interface ProductionOrderItem {
  _id: string;
  orderId: string;
  productType: string;
  quantity: number;
  completedQuantity: number;
  goodQuantity: number;
  rejectedQuantity: number;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  startDate: string;
  dueDate: string;
  status: 'planned' | 'in_progress' | 'completed' | 'delayed' | 'cancelled';
}

export interface RecommendationItem {
  _id: string;
  recommendationId: string;
  title: string;
  category: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
  machineId?: string;
  productionStage?: string;
  evidence: Record<string, unknown>;
  explanation: string;
  suggestedAction: string;
  expectedImpact: string;
  status: 'Pending' | 'Approved' | 'Rejected' | 'In Progress' | 'Completed';
  assignedTo?: string;
  linkedWorkOrderId?: string;
  statusHistory: Array<{
    status: string;
    changedBy: string;
    note?: string;
    changedAt: string;
  }>;
  createdAt: string;
}

export interface WorkOrderItem {
  _id: string;
  workOrderId: string;
  machineId: string;
  machineName: string;
  maintenanceType: 'preventive' | 'predictive' | 'corrective' | 'inspection';
  priority: 'low' | 'medium' | 'high' | 'critical';
  description: string;
  recommendedAction: string;
  assignedTechnician: string;
  scheduledDate: string;
  estimatedDurationMinutes: number;
  status: 'Pending' | 'Approved' | 'Scheduled' | 'In Progress' | 'Completed' | 'Rejected' | 'Cancelled';
  completionNotes: string;
  maintenanceResetApplied: boolean;
  linkedRecommendationId?: string;
  statusHistory: Array<{
    status: string;
    changedBy: string;
    note?: string;
    changedAt: string;
  }>;
  createdAt: string;
}

export interface NotificationItem {
  _id: string;
  title: string;
  message: string;
  category: string;
  severity: 'info' | 'warning' | 'critical' | 'success';
  relatedMachineId?: string;
  isRead: boolean;
  createdAt: string;
}

export interface SimulationStateItem {
  factoryId: string;
  status: 'idle' | 'running' | 'paused' | 'stopped';
  speedMultiplier: number;
  seed: number;
  tickCount: number;
  activeScenarioMode: string;
  machineOverrides: Record<string, { mode: string; severity: number; ticksActive: number }>;
  availableModes?: string[];
  loopIntervalMs?: number;
}

export interface DashboardOverview {
  factory: {
    _id: string;
    name: string;
    location: string;
    description: string;
    status: string;
    productionCapacity: number;
    configuration: {
      shiftHoursPerDay: number;
      targetOeePct: number;
      electricityRatePerKwh: number;
      currency: string;
      plannedDailyOutput: number;
      stages: string[];
    };
  };
  simulation: SimulationStateItem;
  kpis: {
    totalMachines: number;
    runningMachines: number;
    warningMachines: number;
    criticalMachines: number;
    maintenanceMachines: number;
    offlineMachines: number;
    averageMachineHealth: number;
    factoryOee: number;
    totalProductionOutput: number;
    productionEfficiency: number;
    energyConsumptionKwh: number;
    activeAnomalies: number;
    highRiskMachines: number;
    pendingMaintenanceWorkOrders: number;
    pendingRecommendations: number;
  };
  machines: MachineItem[];
  production: {
    plannedProduction: number;
    actualProduction: number;
    goodComponents: number;
    rejectedComponents: number;
    productionEfficiencyPct: number;
    targetCompletionPct: number;
    throughputPerHour: number;
    oee: {
      availability: number;
      performance: number;
      quality: number;
      oee: number;
      explanation: string;
    };
    primaryBottleneck: Record<string, unknown> | null;
    bottlenecks: Array<Record<string, unknown>>;
    affectedStages: string[];
    orders: ProductionOrderItem[];
    stages: Array<{
      order: number;
      name: string;
      description: string;
      machineIds: string[];
      targetCycleTimeSec: number;
      capacityPerHour: number;
    }>;
  };
  energy: {
    totalEnergyKwh: number;
    totalIdleEnergyKwh: number;
    totalGoodUnits: number;
    factoryEnergyPerUnitKwh: number | null;
    estimatedEnergyCost: number;
    peakDemandKw: number;
    machineBreakdown: Array<{
      machineId: string;
      totalEnergyKwh: number;
      idleEnergyKwh: number;
      idleSharePct: number;
      goodUnits: number;
      energyPerUnitKwh: number | null;
      averagePowerKw: number;
      peakPowerKw: number;
      spikeDetected: boolean;
      inefficiencyFlag: boolean;
    }>;
    opportunities: string[];
    forecast: Array<{ step: number; projectedEnergyKwh: number; baselineMovingAvgKwh: number }>;
    forecastAssumptions: string[];
    forecastLimitations: string;
  };
  activeAnomalies: AnomalyItem[];
  recentNotifications: NotificationItem[];
  timestamp: string;
}
