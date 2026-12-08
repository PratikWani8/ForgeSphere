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
  Notification,
  Recommendation,
  SimulationState,
} from '../models/OperationsRecords';
import { Telemetry } from '../models/Telemetry';
import { aiClient } from '../services/aiClient';
import {
  emitFactoryEvent,
  emitMachineEvent,
} from '../sockets/socketGateway';
import { logger } from '../utils/logger';
import { env } from '../config/env';

export const SIMULATION_MODES = [
  'normal_operation',
  'high_production_load',
  'gradual_degradation',
  'abnormal_vibration',
  'temperature_increase',
  'pressure_instability',
  'machine_failure',
  'maintenance_mode',
  'production_bottleneck',
  'energy_inefficiency',
] as const;

export type SimulationMode = (typeof SIMULATION_MODES)[number];

/** Deterministic Mulberry32 PRNG for reproducible simulation scenarios. */
function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), t | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function roundNum(val: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

class SimulationEngine {
  private timer: NodeJS.Timeout | null = null;
  private isTickRunning = false;
  private currentIntervalMs = env.SIMULATION_INTERVAL_MS;

  public async bootstrap(): Promise<void> {
    const state = await SimulationState.findOne();
    if (!state) return;

    // Seed initial simulation history ticks if telemetry collection is empty
    const telemetryCount = await Telemetry.countDocuments({ factoryId: state.factoryId });
    if (telemetryCount === 0) {
      await this.seedHistoricalSimulationTicks(state.factoryId.toString(), 12);
    }

    if (env.SIMULATION_ENABLED && state.status === 'running') {
      this.scheduleLoop(state.speedMultiplier);
    }
  }

  public scheduleLoop(speedMultiplier = 1): void {
    this.stopLoop();
    const effectiveInterval = Math.max(
      1000,
      Math.round(env.SIMULATION_INTERVAL_MS / Math.max(0.5, speedMultiplier))
    );
    this.currentIntervalMs = effectiveInterval;
    this.timer = setInterval(() => {
      void this.runTick();
    }, effectiveInterval);
    logger.info(`Simulation loop scheduled every ${effectiveInterval}ms (speed=${speedMultiplier}x)`);
  }

  public stopLoop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public getLoopIntervalMs(): number {
    return this.currentIntervalMs;
  }

  /**
   * Generates deterministic initial simulated telemetry history so charts and RUL
   * have genuine simulation-produced records right after first boot.
   */
  public async seedHistoricalSimulationTicks(factoryId: string, ticks = 12): Promise<void> {
    const state = await SimulationState.findOne({ factoryId });
    if (!state) return;
    const baseTime = Date.now() - ticks * 60 * 1000;
    for (let i = 0; i < ticks; i++) {
      await this.runSingleFactoryTick(factoryId, new Date(baseTime + i * 60 * 1000), false);
    }
  }

  public async runTick(): Promise<void> {
    if (this.isTickRunning) return;
    this.isTickRunning = true;
    try {
      const activeStates = await SimulationState.find({ status: 'running' });
      for (const st of activeStates) {
        await this.runSingleFactoryTick(st.factoryId.toString(), new Date(), true);
      }
    } catch (err) {
      logger.error('Simulation tick error', err instanceof Error ? err.message : err);
    } finally {
      this.isTickRunning = false;
    }
  }

  private generateMachineTelemetry(
    machine: IMachine,
    mode: SimulationMode,
    ticksActive: number,
    severity: number,
    rng: () => number,
    upstreamStarvationFactor: number,
    timestamp: Date,
    simulationId: string
  ): {
    telemetryDoc: Record<string, unknown>;
    plannedCount: number;
    actualCount: number;
    goodCount: number;
    rejectedCount: number;
    cycleTime: number;
    downtimeSec: number;
    plannedTimeSec: number;
    operatingTimeSec: number;
    queueLength: number;
    energyConsumedKwh: number;
    idleEnergyKwh: number;
    nextStatus: IMachine['status'];
  } {
    const ranges = machine.operatingRanges || {};
    const cfg = machine.configuration;
    const nominal = (p: string, fallback = 0) => ranges[p]?.nominal ?? fallback;
    const noise = (pct: number) => (rng() - 0.5) * 2 * pct;

    const intervalHours = 30 / 3600; // simulated 30s production equivalent per tick for readable numbers
    const plannedTimeSec = 30;
    const stepHours = 0.05; // simulated 3 min operating clock accumulation per tick for RUL trends

    if (mode === 'machine_failure') {
      const idleKw = roundNum(cfg.idlePowerKw * (0.4 + rng() * 0.2), 2);
      const telemetryDoc: Record<string, unknown> = {
        machineId: machine.machineId,
        factoryId: machine.factoryId,
        powerConsumption: idleKw,
        operatingHours: roundNum(cfg.operatingHours, 2),
        productionCount: 0,
        goodCount: 0,
        rejectedCount: 0,
        operatingState: 'critical',
        timestamp,
        source: 'simulated',
        simulationId,
      };
      for (const param of cfg.applicableParameters) {
        if (param === 'powerConsumption') continue;
        if (param === 'temperature') telemetryDoc[param] = roundNum(nominal(param, 50) + 26 * severity, 2);
        else if (param === 'vibration') telemetryDoc[param] = roundNum((machine.criticalThresholds.vibration?.max ?? 5.5) + 0.8 * severity, 2);
        else if (param === 'speed' || param === 'throughput' || param === 'airflow') telemetryDoc[param] = 0;
        else if (param === 'pressure') telemetryDoc[param] = roundNum((machine.criticalThresholds.pressure?.min ?? 100) - 10, 2);
        else telemetryDoc[param] = roundNum(nominal(param) * 0.1, 2);
      }
      return {
        telemetryDoc,
        plannedCount: roundNum((cfg.capacityPerHour * plannedTimeSec) / 3600, 2),
        actualCount: 0,
        goodCount: 0,
        rejectedCount: 0,
        cycleTime: 0,
        downtimeSec: plannedTimeSec,
        plannedTimeSec,
        operatingTimeSec: 0,
        queueLength: 14,
        energyConsumedKwh: roundNum(idleKw * intervalHours, 4),
        idleEnergyKwh: roundNum(idleKw * intervalHours, 4),
        nextStatus: 'offline',
      };
    }

    if (mode === 'maintenance_mode' || machine.status === 'maintenance') {
      const diagKw = roundNum(cfg.idlePowerKw * 0.35, 2);
      const telemetryDoc: Record<string, unknown> = {
        machineId: machine.machineId,
        factoryId: machine.factoryId,
        powerConsumption: diagKw,
        operatingHours: roundNum(cfg.operatingHours, 2),
        productionCount: 0,
        goodCount: 0,
        rejectedCount: 0,
        operatingState: 'maintenance',
        timestamp,
        source: 'simulated',
        simulationId,
      };
      for (const param of cfg.applicableParameters) {
        if (param === 'powerConsumption') continue;
        if (param === 'temperature') telemetryDoc[param] = roundNum(26 + rng() * 3, 2);
        else telemetryDoc[param] = 0;
      }
      return {
        telemetryDoc,
        plannedCount: 0,
        actualCount: 0,
        goodCount: 0,
        rejectedCount: 0,
        cycleTime: 0,
        downtimeSec: plannedTimeSec,
        plannedTimeSec,
        operatingTimeSec: 0,
        queueLength: 4,
        energyConsumedKwh: roundNum(diagKw * intervalHours, 4),
        idleEnergyKwh: roundNum(diagKw * intervalHours, 4),
        nextStatus: 'maintenance',
      };
    }

    // Active operating simulation modes
    let loadFactor = 0.72 + noise(0.06);
    let tempBoost = 0;
    let vibBoost = 0;
    let pressureShift = 0;
    let cycleSlowdown = 1.0;
    let energyWasteMult = 1.0;
    let rejectRate = 0.015;
    let queueLen = Math.max(0, roundNum((1 - upstreamStarvationFactor) * 4 + rng() * 1.5, 1));

    const ramp = Math.min(1.6, 0.25 + ticksActive * 0.14) * severity;

    switch (mode) {
      case 'high_production_load':
        loadFactor = 0.94 + noise(0.03);
        tempBoost = 7.5 * severity;
        vibBoost = 0.65 * severity;
        cycleSlowdown = 0.9;
        break;
      case 'gradual_degradation':
        tempBoost = 24.0 * ramp;
        vibBoost = 2.6 * ramp;
        loadFactor = Math.min(1.0, 0.78 + 0.18 * ramp);
        cycleSlowdown = 1.0 + 0.28 * ramp;
        rejectRate = 0.02 + 0.05 * ramp;
        queueLen += roundNum(4.5 * ramp, 1);
        break;
      case 'abnormal_vibration':
        vibBoost = 2.85 * severity + Math.abs(noise(0.4));
        tempBoost = 6.0 * severity;
        rejectRate = 0.045 * severity;
        break;
      case 'temperature_increase':
        tempBoost = 24.5 * severity + Math.abs(noise(1.5));
        vibBoost = 0.85 * severity;
        break;
      case 'pressure_instability':
        pressureShift = (rng() > 0.5 ? 1 : -1) * (35 + rng() * 20) * severity;
        vibBoost = 1.1 * severity;
        break;
      case 'production_bottleneck':
        cycleSlowdown = 1.55 + 0.45 * severity;
        loadFactor = 0.91;
        queueLen += roundNum(8 + 6 * severity, 1);
        break;
      case 'energy_inefficiency':
        energyWasteMult = 1.48 + 0.35 * severity;
        loadFactor = 0.55;
        break;
      case 'normal_operation':
      default:
        break;
    }

    // Apply upstream starvation effect (if CNC-001 slows down, downstream output shrinks)
    const effectiveOutputFactor = Math.max(0.15, upstreamStarvationFactor);
    const powerKw = roundNum(
      (cfg.idlePowerKw + loadFactor * (cfg.ratedPowerKw - cfg.idlePowerKw)) *
        energyWasteMult *
        (1 + noise(0.03)),
      2
    );

    const telemetryDoc: Record<string, unknown> = {
      machineId: machine.machineId,
      factoryId: machine.factoryId,
      powerConsumption: powerKw,
      operatingHours: roundNum(cfg.operatingHours + stepHours, 3),
      operatingState: 'running',
      timestamp,
      source: 'simulated',
      simulationId,
    };

    for (const param of cfg.applicableParameters) {
      if (param === 'powerConsumption') continue;
      const base = nominal(param, 10);
      if (param === 'temperature') {
        telemetryDoc[param] = roundNum(base * (1 + noise(0.025)) + tempBoost + (loadFactor - 0.72) * 14, 2);
      } else if (param === 'vibration') {
        // Coupled thermal-vibration relationship
        const coupledThermal = Math.max(0, tempBoost * 0.045);
        telemetryDoc[param] = roundNum(Math.max(0.2, base * (1 + noise(0.05)) + vibBoost + coupledThermal), 3);
      } else if (param === 'pressure') {
        const scaleShift = machine.machineId === 'COMP-001' ? pressureShift * 0.04 : pressureShift;
        telemetryDoc[param] = roundNum(Math.max(1.0, base * (1 + noise(0.02)) + scaleShift), 2);
      } else if (param === 'speed') {
        const speedFactor = mode === 'production_bottleneck' ? 0.72 : loadFactor > 0.88 ? 1.12 : 1.0;
        telemetryDoc[param] = roundNum(Math.max(0, base * speedFactor * effectiveOutputFactor * (1 + noise(0.025))), 2);
      } else if (param === 'torque' || param === 'force') {
        telemetryDoc[param] = roundNum(base * (0.85 + 0.35 * loadFactor) * (1 + noise(0.03)) + vibBoost * 3.5, 2);
      } else if (param === 'load') {
        telemetryDoc[param] = roundNum(Math.min(99, Math.max(10, loadFactor * 92 * (1 + noise(0.03)))), 1);
      } else if (param === 'airflow') {
        const airDrop = mode === 'pressure_instability' ? 0.7 : 1.0;
        telemetryDoc[param] = roundNum(Math.max(2, base * airDrop * (1 + noise(0.03))), 2);
      } else if (param === 'positioningAccuracy') {
        telemetryDoc[param] = roundNum(
          Math.max(0.008, base * (1 + noise(0.06)) + vibBoost * 0.018),
          4
        );
      } else if (param === 'throughput') {
        telemetryDoc[param] = roundNum(
          Math.max(10, (cfg.capacityPerHour * effectiveOutputFactor) / cycleSlowdown * (1 + noise(0.03))),
          1
        );
      } else if (param === 'cycleTime') {
        telemetryDoc[param] = roundNum(cfg.idealCycleTimeSec * cycleSlowdown * (1 + noise(0.03)), 2);
      } else if (param === 'errorCount') {
        const errs = mode === 'gradual_degradation' || mode === 'production_bottleneck' ? Math.round(1 + rng() * 3 * severity) : rng() > 0.85 ? 1 : 0;
        telemetryDoc[param] = errs;
      }
    }

    const plannedUnits = (cfg.capacityPerHour * plannedTimeSec) / 3600;
    const actualUnits = Math.max(
      0,
      roundNum((plannedUnits * effectiveOutputFactor) / cycleSlowdown * (0.95 + rng() * 0.1), 2)
    );
    const rejectedUnits = roundNum(actualUnits * rejectRate, 2);
    const goodUnits = Math.max(0, roundNum(actualUnits - rejectedUnits, 2));
    const cycleTime = roundNum(cfg.idealCycleTimeSec * cycleSlowdown, 2);

    telemetryDoc.productionCount = Math.round(actualUnits);
    telemetryDoc.goodCount = Math.round(goodUnits);
    telemetryDoc.rejectedCount = Math.round(rejectedUnits);

    const energyKwh = roundNum(powerKw * intervalHours, 4);
    const idleKwh =
      mode === 'energy_inefficiency' || effectiveOutputFactor < 0.5
        ? roundNum(energyKwh * 0.45, 4)
        : roundNum(cfg.idlePowerKw * intervalHours * 0.15, 4);

    // Determine physical threshold status preview (refined after AI analysis too)
    let nextStatus: IMachine['status'] = 'running';
    for (const p of cfg.applicableParameters) {
      const val = Number(telemetryDoc[p]);
      if (!Number.isFinite(val)) continue;
      const crit = machine.criticalThresholds?.[p];
      const warn = machine.warningThresholds?.[p];
      if (
        crit &&
        ((crit.max !== undefined && val >= crit.max) || (crit.min !== undefined && val <= crit.min))
      ) {
        nextStatus = 'critical';
        break;
      }
      if (
        warn &&
        ((warn.max !== undefined && val >= warn.max) || (warn.min !== undefined && val <= warn.min))
      ) {
        nextStatus = 'warning';
      }
    }

    return {
      telemetryDoc,
      plannedCount: plannedUnits,
      actualCount: actualUnits,
      goodCount: goodUnits,
      rejectedCount: rejectedUnits,
      cycleTime,
      downtimeSec: 0,
      plannedTimeSec,
      operatingTimeSec: plannedTimeSec,
      queueLength: queueLen,
      energyConsumedKwh: energyKwh,
      idleEnergyKwh: idleKwh,
      nextStatus,
    };
  }

  public async runSingleFactoryTick(
    factoryId: string,
    timestamp: Date = new Date(),
    emitSockets = true
  ): Promise<void> {
    const simState = await SimulationState.findOne({ factoryId });
    if (!simState) return;

    const machines = await Machine.find({ factoryId }).sort({ machineId: 1 });
    if (!machines.length) return;

    simState.tickCount += 1;
    simState.lastTickAt = timestamp;
    const simulationId = `SIM-${simState.seed}-${simState.tickCount}`;

    // Order machines sequentially along automotive line flow so upstream degradation affects downstream stages
    const stageOrder = ['CNC-001', 'PRESS-001', 'ROBOT-001', 'CONV-001', 'COMP-001', 'PACK-001'];
    const machineMap = new Map(machines.map((m) => [m.machineId, m]));
    const orderedMachines = [
      ...stageOrder
        .map((id) => machineMap.get(id))
        .filter((m): m is NonNullable<typeof m> => m !== undefined),
      ...machines.filter((m) => !stageOrder.includes(m.machineId)),
    ];

    let upstreamAvailabilityFactor = 1.0;
    const telemetryUpdates: unknown[] = [];
    const productionBatch: unknown[] = [];
    const energyBatch: unknown[] = [];
    let totalLineGoodUnits = 0;

    for (let idx = 0; idx < orderedMachines.length; idx++) {
      const machine = orderedMachines[idx];
      const override = simState.machineOverrides?.[machine.machineId];
      const effectiveMode = (override?.mode || simState.activeScenarioMode || 'normal_operation') as SimulationMode;
      const ticksActive = override ? (override.ticksActive || 0) + 1 : simState.tickCount;
      const severity = override?.severity ?? 0.75;

      if (override) {
        simState.machineOverrides[machine.machineId] = {
          ...override,
          ticksActive,
        };
      }

      const rng = mulberry32(simState.seed + simState.tickCount * 97 + idx * 17);
      const gen = this.generateMachineTelemetry(
        machine,
        effectiveMode,
        ticksActive,
        severity,
        rng,
        upstreamAvailabilityFactor,
        timestamp,
        simulationId
      );

      // Update downstream availability propagation
      if (gen.nextStatus === 'offline' || gen.nextStatus === 'maintenance') {
        upstreamAvailabilityFactor = Math.min(upstreamAvailabilityFactor, 0.35);
      } else if (gen.nextStatus === 'critical') {
        upstreamAvailabilityFactor = Math.min(upstreamAvailabilityFactor, 0.65);
      } else if (effectiveMode === 'production_bottleneck' || gen.nextStatus === 'warning') {
        upstreamAvailabilityFactor = Math.min(upstreamAvailabilityFactor, 0.82);
      }

      const persistedTelemetry = await Telemetry.create(gen.telemetryDoc);
      telemetryUpdates.push(persistedTelemetry.toObject());

      const prodRec = await ProductionRecord.create({
        machineId: machine.machineId,
        factoryId: machine.factoryId,
        productionLineId: machine.productionLineId,
        productionStage: machine.productionStage,
        plannedCount: gen.plannedCount,
        actualCount: gen.actualCount,
        goodCount: gen.goodCount,
        rejectedCount: gen.rejectedCount,
        cycleTime: gen.cycleTime,
        idealCycleTime: machine.configuration.idealCycleTimeSec,
        downtime: gen.downtimeSec,
        plannedTime: gen.plannedTimeSec,
        operatingTime: gen.operatingTimeSec,
        queueLength: gen.queueLength,
        timestamp,
        source: 'simulated',
      });
      productionBatch.push(prodRec.toObject());
      if (machine.machineId === 'PACK-001') {
        totalLineGoodUnits += gen.goodCount;
      }

      const energyRec = await EnergyRecord.create({
        machineId: machine.machineId,
        factoryId: machine.factoryId,
        energyConsumed: gen.energyConsumedKwh,
        powerKw: gen.telemetryDoc.powerConsumption as number,
        operatingState: gen.nextStatus,
        productionCount: gen.actualCount,
        goodCount: gen.goodCount,
        energyPerUnit: gen.goodCount > 0 ? roundNum(gen.energyConsumedKwh / gen.goodCount, 4) : null,
        idleEnergy: gen.idleEnergyKwh,
        timestamp,
        source: 'simulated',
      });
      energyBatch.push(energyRec.toObject());

      const prevStatus = machine.status;
      machine.currentTelemetry = gen.telemetryDoc;
      machine.configuration.operatingHours = gen.telemetryDoc.operatingHours as number;
      machine.configuration.productionCycles += Math.round(gen.actualCount);
      machine.status = gen.nextStatus;
      machine.markModified('currentTelemetry');
      machine.markModified('configuration');

      // Run FastAPI Intelligence Engine for this machine
      await this.evaluateMachineIntelligence(machine, timestamp, emitSockets);
      await machine.save();

      if (prevStatus !== machine.status && emitSockets) {
        emitMachineEvent(factoryId, machine.machineId, 'machine:status-changed', {
          machineId: machine.machineId,
          previousStatus: prevStatus,
          status: machine.status,
          timestamp,
        });
      }

      if (emitSockets) {
        emitMachineEvent(factoryId, machine.machineId, 'telemetry:updated', {
          machineId: machine.machineId,
          status: machine.status,
          telemetry: gen.telemetryDoc,
          health: machine.currentHealth,
        });
      }
    }

    // Advance active production order progress & persist factory/sim status concurrently
    const activeOrderPromise =
      totalLineGoodUnits > 0
        ? ProductionOrder.findOne({ factoryId, status: 'in_progress' })
            .sort({ priority: -1, dueDate: 1 })
            .then(async (activeOrder) => {
              if (!activeOrder) return;
              const inc = Math.max(1, Math.round(totalLineGoodUnits));
              activeOrder.completedQuantity = Math.min(
                activeOrder.quantity,
                activeOrder.completedQuantity + inc
              );
              activeOrder.goodQuantity = Math.min(
                activeOrder.quantity,
                activeOrder.goodQuantity + inc
              );
              if (activeOrder.completedQuantity >= activeOrder.quantity) {
                activeOrder.status = 'completed';
              }
              await activeOrder.save();
            })
        : Promise.resolve();

    const critCount = orderedMachines.filter(
      (m) => m.status === 'critical' || m.status === 'offline'
    ).length;
    const warnCount = orderedMachines.filter((m) => m.status === 'warning').length;
    simState.markModified('machineOverrides');

    await Promise.all([
      activeOrderPromise,
      Factory.findByIdAndUpdate(factoryId, {
        status: critCount > 0 || warnCount >= 2 ? 'degraded' : 'operational',
      }),
      simState.save(),
    ]);

    if (emitSockets) {
      emitFactoryEvent(factoryId, 'production:updated', {
        factoryId,
        records: productionBatch,
        timestamp,
      });
      emitFactoryEvent(factoryId, 'energy:updated', {
        factoryId,
        records: energyBatch,
        timestamp,
      });
    }
  }

  public async evaluateMachineIntelligence(
    machine: IMachine,
    timestamp: Date,
    emitSockets: boolean
  ): Promise<void> {
    const factoryId = machine.factoryId.toString();
    const history = await Telemetry.find({ machineId: machine.machineId })
      .sort({ timestamp: -1 })
      .limit(25)
      .lean();
    const chronologicalHistory = history.slice().reverse();

    try {
      // 1. Statistical Anomaly Detection
      const anomResp = await aiClient.analyzeAnomalies<
        Record<string, unknown>,
        {
          anomalies: Array<{
            parameter: string;
            observedValue: number;
            expectedValue: string;
            baselineMean?: number;
            zScore?: number;
            ewmaValue?: number;
            severity: 'low' | 'medium' | 'high' | 'critical';
            detectionMethod: string;
            explanation: string;
          }>;
        }
      >({
        machineId: machine.machineId,
        applicableParameters: machine.configuration.applicableParameters,
        currentTelemetry: machine.currentTelemetry,
        historicalTelemetry: chronologicalHistory,
        operatingRanges: machine.operatingRanges,
        warningThresholds: machine.warningThresholds,
        criticalThresholds: machine.criticalThresholds,
        baselines: machine.baselineConfig?.parameters || {},
      });

      const activeAnomalies = await MachineAnomaly.find({
        machineId: machine.machineId,
        status: { $in: ['active', 'acknowledged'] },
      });
      const detectedByParam = new Map(anomResp.anomalies.map((a) => [a.parameter, a]));

      // Auto-resolve anomalies whose parameters returned normal
      const resolvePromises: Promise<unknown>[] = [];
      for (const existing of activeAnomalies) {
        if (!detectedByParam.has(existing.parameter)) {
          existing.status = 'resolved';
          existing.resolvedAt = timestamp;
          resolvePromises.push(existing.save());
        }
      }
      if (resolvePromises.length > 0) {
        await Promise.all(resolvePromises);
      }

      // Group/cooldown: update active anomalies or insert new ones
      for (const anom of anomResp.anomalies) {
        const existing = activeAnomalies.find((a) => a.parameter === anom.parameter);
        if (existing) {
          const escalated =
            (existing.severity !== 'critical' && anom.severity === 'critical') ||
            (existing.severity === 'low' && anom.severity === 'high');
          existing.observedValue = anom.observedValue;
          existing.zScore = anom.zScore;
          existing.ewmaValue = anom.ewmaValue;
          existing.severity = anom.severity;
          existing.explanation = anom.explanation;
          existing.occurrenceCount += 1;
          existing.lastSeenAt = timestamp;
          await existing.save();

          if (escalated && emitSockets) {
            emitMachineEvent(factoryId, machine.machineId, 'anomaly:detected', existing.toObject());
          }
        } else {
          const created = await MachineAnomaly.create({
            anomalyId: `ANM-${machine.machineId}-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
            machineId: machine.machineId,
            factoryId: machine.factoryId,
            parameter: anom.parameter,
            observedValue: anom.observedValue,
            expectedValue: anom.expectedValue,
            baselineMean: anom.baselineMean,
            zScore: anom.zScore,
            ewmaValue: anom.ewmaValue,
            severity: anom.severity,
            detectionMethod: anom.detectionMethod,
            explanation: anom.explanation,
            status: 'active',
            occurrenceCount: 1,
            lastSeenAt: timestamp,
            timestamp,
          });

          if (emitSockets) {
            emitMachineEvent(factoryId, machine.machineId, 'anomaly:detected', created.toObject());
            if (anom.severity === 'high' || anom.severity === 'critical') {
              const notif = await Notification.create({
                title: `${machine.machineId} ${anom.severity.toUpperCase()} Anomaly`,
                message: anom.explanation,
                category: 'anomaly',
                severity: anom.severity === 'critical' ? 'critical' : 'warning',
                relatedMachineId: machine.machineId,
                factoryId: machine.factoryId,
              });
              emitFactoryEvent(factoryId, 'notification:created', notif.toObject());
            }
          }
        }
      }

      const recentAnomalyCount = anomResp.anomalies.length;

      // 2. Explainable Machine Health Score
      const healthResp = await aiClient.analyzeMachineHealth<
        Record<string, unknown>,
        {
          healthScore: number;
          category: 'healthy' | 'warning' | 'critical' | 'maintenance' | 'offline';
          contributingFactors: Array<{ parameter: string; impact: string; deduction: number; detail: string }>;
          calculationExplanation: string;
          calculationVersion: string;
        }
      >({
        machineId: machine.machineId,
        status: machine.status,
        applicableParameters: machine.configuration.applicableParameters,
        currentTelemetry: machine.currentTelemetry,
        historicalTelemetry: chronologicalHistory,
        operatingRanges: machine.operatingRanges,
        warningThresholds: machine.warningThresholds,
        criticalThresholds: machine.criticalThresholds,
        operatingHours: machine.configuration.operatingHours,
        maintenanceIntervalHours: machine.configuration.maintenanceIntervalHours,
        recentAnomalyCount,
      });

      await MachineHealthRecord.create({
        machineId: machine.machineId,
        factoryId: machine.factoryId,
        healthScore: healthResp.healthScore,
        healthCategory: healthResp.category,
        contributingFactors: healthResp.contributingFactors,
        calculationExplanation: healthResp.calculationExplanation,
        calculationVersion: healthResp.calculationVersion,
        timestamp,
      });

      // Sync machine operational status from computed health category if running
      if (machine.status !== 'offline' && machine.status !== 'maintenance') {
        if (healthResp.category === 'critical') machine.status = 'critical';
        else if (healthResp.category === 'warning' && machine.status === 'running') {
          machine.status = 'warning';
        }
      }

      // 3. Rule-Based Failure Risk
      const hoursSinceMaint = Math.max(
        0,
        (Date.now() - new Date(machine.configuration.lastMaintenanceAt).getTime()) / 3600000
      );
      const riskResp = await aiClient.analyzeFailureRisk<
        Record<string, unknown>,
        {
          riskScore: number;
          category: 'low' | 'moderate' | 'high' | 'critical';
          riskType: string;
          contributingFactors: string[];
          recommendedAction: string;
          supportingTelemetry: Record<string, unknown>;
        }
      >({
        machineId: machine.machineId,
        status: machine.status,
        healthScore: healthResp.healthScore,
        applicableParameters: machine.configuration.applicableParameters,
        currentTelemetry: machine.currentTelemetry,
        historicalTelemetry: chronologicalHistory,
        operatingRanges: machine.operatingRanges,
        warningThresholds: machine.warningThresholds,
        criticalThresholds: machine.criticalThresholds,
        recentAnomalyCount,
        operatingHours: machine.configuration.operatingHours,
        maintenanceIntervalHours: machine.configuration.maintenanceIntervalHours,
        hoursSinceLastMaintenance: hoursSinceMaint,
      });

      const [, healthHistDocs] = await Promise.all([
        FailureRiskRecord.create({
          machineId: machine.machineId,
          factoryId: machine.factoryId,
          riskScore: riskResp.riskScore,
          riskCategory: riskResp.category,
          riskType: riskResp.riskType,
          contributingFactors: riskResp.contributingFactors,
          recommendedAction: riskResp.recommendedAction,
          supportingTelemetry: riskResp.supportingTelemetry,
          timestamp,
        }),
        MachineHealthRecord.find({ machineId: machine.machineId })
          .sort({ timestamp: -1 })
          .limit(20)
          .lean(),
      ]);
      const telByTs = new Map(
        chronologicalHistory.map((t) => [new Date(t.timestamp as Date).getTime(), t.operatingHours as number])
      );
      const healthSeries = healthHistDocs
        .slice()
        .reverse()
        .map((h, idx) => ({
          healthScore: h.healthScore,
          operatingHours:
            telByTs.get(new Date(h.timestamp).getTime()) ??
            Math.max(0, machine.configuration.operatingHours - (healthHistDocs.length - idx) * 0.05),
          timestamp: new Date(h.timestamp).toISOString(),
        }));

      const rulResp = await aiClient.analyzeRul<
        Record<string, unknown>,
        {
          estimatedHours: number | null;
          degradationRatePerHour: number;
          degradationTrend: string;
          assumptions: string[];
          dataSufficiency: 'sufficient' | 'limited' | 'insufficient';
          uncertaintyDescription: string;
        }
      >({
        machineId: machine.machineId,
        currentHealthScore: healthResp.healthScore,
        healthHistory: healthSeries,
        recentAnomalyCount,
        status: machine.status,
      });

      await RULRecord.create({
        machineId: machine.machineId,
        factoryId: machine.factoryId,
        estimatedHours: rulResp.estimatedHours,
        degradationRatePerHour: rulResp.degradationRatePerHour,
        degradationTrend: rulResp.degradationTrend,
        assumptions: rulResp.assumptions,
        dataSufficiency: rulResp.dataSufficiency,
        uncertaintyDescription: rulResp.uncertaintyDescription,
        timestamp,
      });

      machine.currentHealth = {
        score: healthResp.healthScore,
        category: healthResp.category,
        failureRiskScore: riskResp.riskScore,
        failureRiskCategory: riskResp.category,
        rulHours: rulResp.estimatedHours,
        rulSufficiency: rulResp.dataSufficiency,
        lastUpdated: timestamp,
      };
      machine.markModified('currentHealth');

      // 5. Evidence-backed Recommendation auto-generation (deduplicated)
      if (riskResp.riskScore >= 60 || healthResp.healthScore < 72) {
        const existingPending = await Recommendation.findOne({
          factoryId: machine.factoryId,
          machineId: machine.machineId,
          status: { $in: ['Pending', 'Approved', 'In Progress'] },
          category: { $in: ['Predictive maintenance', 'Machine safety'] },
        });
        if (!existingPending) {
          const rec = await Recommendation.create({
            recommendationId: `REC-${machine.machineId}-${Date.now()}`,
            title: `Inspect ${machine.machineId}: Elevated Risk (${riskResp.riskScore}/100) & Health ${healthResp.healthScore}`,
            category: riskResp.riskScore >= 80 ? 'Machine safety' : 'Predictive maintenance',
            priority: riskResp.riskScore >= 80 ? 'critical' : 'high',
            machineId: machine.machineId,
            productionStage: machine.productionStage,
            factoryId: machine.factoryId,
            evidence: {
              healthScore: healthResp.healthScore,
              failureRiskScore: riskResp.riskScore,
              riskType: riskResp.riskType,
              recentAnomalyCount,
              contributingFactors: riskResp.contributingFactors,
              telemetrySnapshot: machine.currentTelemetry,
            },
            explanation: `${machine.name} triggered rule-based failure risk ${riskResp.riskScore}/100 (${riskResp.category}). Factors: ${riskResp.contributingFactors.join('; ')}.`,
            suggestedAction: riskResp.recommendedAction,
            expectedImpact: `Prevents unplanned ${machine.productionStage} stoppage and restores downstream Line A takt rate.`,
            status: 'Pending',
            statusHistory: [
              {
                status: 'Pending',
                changedBy: 'ForgeSphere Intelligence Engine',
                note: 'Generated from calculated health & rule-based risk analysis.',
                changedAt: timestamp,
              },
            ],
          });
          if (emitSockets) {
            emitFactoryEvent(factoryId, 'recommendation:created', rec.toObject());
          }
        }
      }

      // 6. Adaptive Factory Intelligence baseline drift check every 10 ticks
      if (chronologicalHistory.length >= 12) {
        const baselineResp = await aiClient.evaluateAdaptiveBaselines<
          Record<string, unknown>,
          {
            proposals: Array<{
              parameter: string;
              currentMean: number;
              proposedMean: number;
              currentStdDev: number;
              proposedStdDev: number;
              driftSigma: number;
              sampleCount: number;
              reason: string;
            }>;
          }
        >({
          machineId: machine.machineId,
          applicableParameters: machine.configuration.applicableParameters,
          historicalTelemetry: chronologicalHistory,
          currentBaselines: machine.baselineConfig?.parameters || {},
          warningThresholds: machine.warningThresholds,
          criticalThresholds: machine.criticalThresholds,
        });

        for (const prop of baselineResp.proposals) {
          const alreadyPending = (machine.baselineConfig?.pendingProposals || []).some(
            (p) => p.parameter === prop.parameter && p.status === 'pending'
          );
          if (!alreadyPending) {
            machine.baselineConfig.pendingProposals.push({
              ...prop,
              detectedAt: timestamp,
              status: 'pending',
            });
            machine.markModified('baselineConfig');
          }
        }
      }

      if (emitSockets) {
        emitMachineEvent(factoryId, machine.machineId, 'machine:health-updated', {
          machineId: machine.machineId,
          health: machine.currentHealth,
          factors: healthResp.contributingFactors,
          timestamp,
        });
        emitMachineEvent(factoryId, machine.machineId, 'failure:risk-updated', {
          machineId: machine.machineId,
          riskScore: riskResp.riskScore,
          category: riskResp.category,
          contributingFactors: riskResp.contributingFactors,
          timestamp,
        });
      }
    } catch (err) {
      logger.warn(
        `AI intelligence evaluation skipped for ${machine.machineId} (service unreachable or error):`,
        err instanceof Error ? err.message : err
      );
    }
  }
}

export const simulationEngine = new SimulationEngine();
