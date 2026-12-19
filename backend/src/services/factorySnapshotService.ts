import mongoose from 'mongoose';
import { Factory } from '../models/Factory';
import { IMachine, Machine } from '../models/Machine';
import { MachineAnomaly } from '../models/MachineAnomaly';
import {
  FailureRiskRecord,
  MachineHealthRecord,
  RULRecord,
} from '../models/IntelligenceRecords';
import {
  EnergyRecord,
  ProductionOrder,
  ProductionRecord,
} from '../models/ProductionRecords';
import {
  MaintenanceWorkOrder,
  Notification,
  Recommendation,
  SimulationState,
} from '../models/OperationsRecords';
import { ProductionLine } from '../models/ProductionLine';
import { Telemetry } from '../models/Telemetry';
import { aiClient } from './aiClient';

export async function resolveFactoryId(requestedId?: string): Promise<string> {
  if (requestedId && mongoose.isValidObjectId(requestedId)) {
    return requestedId;
  }
  const factory = await Factory.findOne().select('_id').lean();
  if (!factory) {
    throw new Error('No factory initialized in database');
  }
  return factory._id.toString();
}

export async function findMachineByIdentifier(identifier: string): Promise<IMachine | null> {
  if (mongoose.isValidObjectId(identifier)) {
    const byObjId = await Machine.findById(identifier);
    if (byObjId) return byObjId;
  }
  return Machine.findOne({ machineId: identifier.toUpperCase() });
}

export interface FactoryQueryContext {
  factory?: {
    _id: mongoose.Types.ObjectId;
    name?: string;
    configuration?: { electricityRatePerKwh?: number; [key: string]: unknown };
  } | null;
  machines?: Array<{
    machineId: string;
    status: string;
    [key: string]: unknown;
  }>;
}

export async function computeProductionMetricsForFactory(
  factoryId: string,
  context?: FactoryQueryContext
) {
  const [factory, machines, orders, line, latestRecords] = await Promise.all([
    context?.factory !== undefined ? Promise.resolve(context.factory) : Factory.findById(factoryId).lean(),
    context?.machines !== undefined
      ? Promise.resolve(context.machines)
      : Machine.find({ factoryId }).sort({ machineId: 1 }).lean(),
    ProductionOrder.find({ factoryId }).sort({ priority: -1, dueDate: 1 }).lean(),
    ProductionLine.findOne({ factoryId }).lean(),
    ProductionRecord.find({ factoryId }).sort({ timestamp: -1 }).limit(60).lean(),
  ]);

  const latestByMachine = new Map<string, (typeof latestRecords)[0]>();
  for (const r of latestRecords) {
    if (!latestByMachine.has(r.machineId)) {
      latestByMachine.set(r.machineId, r);
    }
  }

  const machineMap = new Map(machines.map((m) => [m.machineId, m]));
  const bottleneckPayload = Array.from(latestByMachine.values()).map((r) => ({
    machineId: r.machineId,
    productionStage: r.productionStage,
    plannedCount: r.plannedCount,
    actualCount: r.actualCount,
    goodCount: r.goodCount,
    rejectedCount: r.rejectedCount,
    cycleTime: r.cycleTime,
    idealCycleTime: r.idealCycleTime,
    downtime: r.downtime,
    plannedTime: r.plannedTime,
    operatingTime: r.operatingTime,
    queueLength: r.queueLength,
    status: machineMap.get(r.machineId)?.status ?? 'running',
  }));

  let oee = {
    availability: 0,
    performance: 0,
    quality: 0,
    oee: 0,
    explanation: 'No production records yet.',
  };
  let primaryBottleneck: Record<string, unknown> | null = null;
  let bottlenecks: Array<Record<string, unknown>> = [];
  let affectedStages: string[] = [];

  if (bottleneckPayload.length > 0) {
    try {
      const analysis = await aiClient.analyzeBottlenecks<
        { records: typeof bottleneckPayload },
        {
          oee: typeof oee;
          primaryBottleneck: Record<string, unknown> | null;
          bottlenecks: Array<Record<string, unknown>>;
          affectedStages: string[];
        }
      >({ records: bottleneckPayload });
      oee = analysis.oee;
      primaryBottleneck = analysis.primaryBottleneck;
      bottlenecks = analysis.bottlenecks;
      affectedStages = analysis.affectedStages;
    } catch {
      // Safe deterministic OEE fallback if ai-service is temporarily booting
      const totalPlanned = bottleneckPayload.reduce((s, r) => s + r.plannedTime, 0);
      const totalOp = bottleneckPayload.reduce((s, r) => s + r.operatingTime, 0);
      const totalActual = bottleneckPayload.reduce((s, r) => s + r.actualCount, 0);
      const totalGood = bottleneckPayload.reduce((s, r) => s + r.goodCount, 0);
      const idealTime = bottleneckPayload.reduce((s, r) => s + r.idealCycleTime * r.actualCount, 0);
      const av = totalPlanned > 0 ? Math.min(1, totalOp / totalPlanned) : 0;
      const perf = totalOp > 0 ? Math.min(1, idealTime / totalOp) : 0;
      const qual = totalActual > 0 ? Math.min(1, totalGood / totalActual) : 0;
      oee = {
        availability: Math.round(av * 10000) / 100,
        performance: Math.round(perf * 10000) / 100,
        quality: Math.round(qual * 10000) / 100,
        oee: Math.round(av * perf * qual * 10000) / 100,
        explanation: 'Calculated from Availability × Performance × Quality over recent production window.',
      };
    }
  }

  const totalPlannedUnits = orders.reduce((s, o) => s + o.quantity, 0);
  const totalActualUnits = orders.reduce((s, o) => s + o.completedQuantity, 0);
  const totalGoodUnits = orders.reduce((s, o) => s + o.goodQuantity, 0);
  const totalRejectedUnits = orders.reduce((s, o) => s + o.rejectedQuantity, 0);
  const efficiencyPct =
    totalPlannedUnits > 0 ? Math.round((totalActualUnits / totalPlannedUnits) * 1000) / 10 : 0;

  // Throughput rate from end-of-line packaging or lowest bottleneck machine
  const packRec = latestByMachine.get('PACK-001');
  const currentThroughputPerHour =
    packRec && packRec.plannedTime > 0
      ? Math.round((packRec.actualCount / packRec.plannedTime) * 3600 * 10) / 10
      : 0;

  return {
    factoryName: factory?.name ?? 'ForgeSphere Plant',
    lineName: line?.name ?? 'Line A',
    stages: line?.stages ?? [],
    plannedProduction: totalPlannedUnits,
    actualProduction: totalActualUnits,
    goodComponents: totalGoodUnits,
    rejectedComponents: totalRejectedUnits,
    productionEfficiencyPct: efficiencyPct,
    targetCompletionPct: efficiencyPct,
    throughputPerHour: currentThroughputPerHour,
    oee,
    primaryBottleneck,
    bottlenecks,
    affectedStages,
    orders,
    recentRecords: latestRecords.slice(0, 24),
  };
}

export async function computeEnergyMetricsForFactory(
  factoryId: string,
  context?: FactoryQueryContext
) {
  const [factory, records] = await Promise.all([
    context?.factory !== undefined ? Promise.resolve(context.factory) : Factory.findById(factoryId).lean(),
    EnergyRecord.find({ factoryId }).sort({ timestamp: -1 }).limit(120).lean(),
  ]);

  const rate = factory?.configuration?.electricityRatePerKwh ?? 0.14;
  if (records.length === 0) {
    return {
      totalEnergyKwh: 0,
      totalIdleEnergyKwh: 0,
      totalGoodUnits: 0,
      factoryEnergyPerUnitKwh: null,
      estimatedEnergyCost: 0,
      peakDemandKw: 0,
      machineBreakdown: [],
      opportunities: [],
      forecast: [],
      forecastAssumptions: [],
      forecastLimitations: 'No energy records persisted yet.',
      recentRecords: [],
    };
  }

  const chronological = records.slice().reverse();
  const payload = chronological.map((r) => ({
    machineId: r.machineId,
    energyConsumed: r.energyConsumed,
    powerKw: r.powerKw,
    operatingState: r.operatingState,
    productionCount: r.productionCount,
    goodCount: r.goodCount,
    idleEnergy: r.idleEnergy,
    timestamp: new Date(r.timestamp).toISOString(),
  }));

  try {
    const analysis = await aiClient.analyzeEnergy<typeof payload | Record<string, unknown>, Record<string, unknown>>({
      records: payload,
      electricityRatePerKwh: rate,
      forecastHorizonSteps: 12,
    });
    return {
      ...analysis,
      recentRecords: records.slice(0, 24),
    };
  } catch {
    const totalEnergy = records.reduce((s, r) => s + r.energyConsumed, 0);
    const totalIdle = records.reduce((s, r) => s + r.idleEnergy, 0);
    const totalGood = records.reduce((s, r) => s + r.goodCount, 0);
    const peakKw = records.reduce((m, r) => Math.max(m, r.powerKw), 0);
    return {
      totalEnergyKwh: Math.round(totalEnergy * 1000) / 1000,
      totalIdleEnergyKwh: Math.round(totalIdle * 1000) / 1000,
      totalGoodUnits: totalGood,
      factoryEnergyPerUnitKwh: totalGood > 0 ? Math.round((totalEnergy / totalGood) * 10000) / 10000 : null,
      estimatedEnergyCost: Math.round(totalEnergy * rate * 100) / 100,
      peakDemandKw: Math.round(peakKw * 100) / 100,
      machineBreakdown: [],
      opportunities: ['AI intelligence service unavailable for forecast details.'],
      forecast: [],
      forecastAssumptions: [],
      forecastLimitations: 'AI service temporarily unreachable.',
      recentRecords: records.slice(0, 24),
    };
  }
}

export async function buildDashboardOverview(factoryId: string) {
  const [
    factory,
    machines,
    simState,
    activeAnomalies,
    pendingMaintenance,
    pendingRecommendations,
    unreadNotifications,
  ] = await Promise.all([
    Factory.findById(factoryId).lean(),
    Machine.find({ factoryId }).sort({ machineId: 1 }).lean(),
    SimulationState.findOne({ factoryId }).lean(),
    MachineAnomaly.find({ factoryId, status: { $in: ['active', 'acknowledged'] } })
      .sort({ timestamp: -1 })
      .limit(20)
      .lean(),
    MaintenanceWorkOrder.countDocuments({
      factoryId,
      status: { $in: ['Pending', 'Approved', 'Scheduled', 'In Progress'] },
    }),
    Recommendation.countDocuments({ factoryId, status: 'Pending' }),
    Notification.find({ factoryId }).sort({ createdAt: -1 }).limit(15).lean(),
  ]);

  const sharedContext: FactoryQueryContext = {
    factory: factory as FactoryQueryContext['factory'],
    machines,
  };
  const [production, energy] = await Promise.all([
    computeProductionMetricsForFactory(factoryId, sharedContext),
    computeEnergyMetricsForFactory(factoryId, sharedContext),
  ]);

  const totalMachines = machines.length;
  const runningMachines = machines.filter((m) => m.status === 'running').length;
  const warningMachines = machines.filter((m) => m.status === 'warning').length;
  const criticalMachines = machines.filter((m) => m.status === 'critical').length;
  const maintenanceMachines = machines.filter((m) => m.status === 'maintenance').length;
  const offlineMachines = machines.filter((m) => m.status === 'offline').length;

  const avgHealth =
    totalMachines > 0
      ? Math.round(
          (machines.reduce((s, m) => s + (m.currentHealth?.score ?? 0), 0) / totalMachines) * 10
        ) / 10
      : 0;

  const highRiskMachines = machines.filter(
    (m) => (m.currentHealth?.failureRiskScore ?? 0) >= 60
  ).length;

  const anomalyByMachine = new Map<string, (typeof activeAnomalies)[0]>();
  for (const a of activeAnomalies) {
    if (!anomalyByMachine.has(a.machineId)) anomalyByMachine.set(a.machineId, a);
  }

  return {
    factory,
    simulation: simState,
    kpis: {
      totalMachines,
      runningMachines,
      warningMachines,
      criticalMachines,
      maintenanceMachines,
      offlineMachines,
      averageMachineHealth: avgHealth,
      factoryOee: production.oee.oee,
      totalProductionOutput: production.actualProduction,
      productionEfficiency: production.productionEfficiencyPct,
      energyConsumptionKwh: (energy as { totalEnergyKwh: number }).totalEnergyKwh ?? 0,
      activeAnomalies: activeAnomalies.length,
      highRiskMachines,
      pendingMaintenanceWorkOrders: pendingMaintenance,
      pendingRecommendations,
    },
    machines: machines.map((m) => ({
      ...m,
      latestAnomaly: anomalyByMachine.get(m.machineId) ?? null,
    })),
    production,
    energy,
    activeAnomalies,
    recentNotifications: unreadNotifications,
    timestamp: new Date().toISOString(),
  };
}

export async function buildMachineFullDetails(machineId: string) {
  const machine = await findMachineByIdentifier(machineId);
  if (!machine) return null;

  const [telemetry, healthHistory, riskHistory, rulHistory, anomalies, workOrders] =
    await Promise.all([
      Telemetry.find({ machineId: machine.machineId })
        .sort({ timestamp: -1 })
        .limit(30)
        .lean(),
      MachineHealthRecord.find({ machineId: machine.machineId })
        .sort({ timestamp: -1 })
        .limit(20)
        .lean(),
      FailureRiskRecord.find({ machineId: machine.machineId })
        .sort({ timestamp: -1 })
        .limit(20)
        .lean(),
      RULRecord.find({ machineId: machine.machineId })
        .sort({ timestamp: -1 })
        .limit(10)
        .lean(),
      MachineAnomaly.find({ machineId: machine.machineId })
        .sort({ timestamp: -1 })
        .limit(25)
        .lean(),
      MaintenanceWorkOrder.find({ machineId: machine.machineId })
        .sort({ createdAt: -1 })
        .limit(15)
        .lean(),
    ]);

  return {
    machine: machine.toObject(),
    telemetry: telemetry.slice().reverse(),
    latestHealthRecord: healthHistory[0] ?? null,
    healthHistory: healthHistory.slice().reverse(),
    latestRiskRecord: riskHistory[0] ?? null,
    riskHistory: riskHistory.slice().reverse(),
    latestRulRecord: rulHistory[0] ?? null,
    anomalies,
    workOrders,
  };
}
