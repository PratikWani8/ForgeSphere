import bcrypt from 'bcryptjs';
import { Factory } from '../models/Factory';
import { ProductionLine } from '../models/ProductionLine';
import { Machine, MachineType, ParameterRange, ThresholdBound } from '../models/Machine';
import { MachineAnomaly } from '../models/MachineAnomaly';
import {
  FailureRiskRecord,
  MachineHealthRecord,
  RULRecord,
} from '../models/IntelligenceRecords';
import { User, UserRole } from '../models/User';
import { EnergyRecord, ProductionOrder, ProductionRecord } from '../models/ProductionRecords';
import {
  MaintenanceWorkOrder,
  Notification,
  Recommendation,
  SimulationState,
} from '../models/OperationsRecords';
import { Telemetry } from '../models/Telemetry';
import { logger } from '../utils/logger';

export interface MachineSeedSpec {
  machineId: string;
  name: string;
  type: MachineType;
  productionStage: string;
  operatingRanges: Record<string, ParameterRange>;
  warningThresholds: Record<string, ThresholdBound>;
  criticalThresholds: Record<string, ThresholdBound>;
  applicableParameters: string[];
  idealCycleTimeSec: number;
  ratedPowerKw: number;
  idlePowerKw: number;
  capacityPerHour: number;
  downstreamMachineIds: string[];
  maintenanceIntervalHours: number;
  operatingHours: number;
  productionCycles: number;
  position3D: { x: number; y: number; z: number; rotationY: number };
  description: string;
}

export const AUTOMOTIVE_STAGES = [
  {
    order: 1,
    name: 'Raw Material Processing',
    description: 'Billet pre-heating, material staging, and raw feed transfer onto Line A.',
    machineIds: ['CONV-001', 'COMP-001'],
    targetCycleTimeSec: 28,
    capacityPerHour: 128,
  },
  {
    order: 2,
    name: 'CNC Machining',
    description: '5-axis precision milling and boring for engine blocks and transmission housings.',
    machineIds: ['CNC-001'],
    targetCycleTimeSec: 32,
    capacityPerHour: 112,
  },
  {
    order: 3,
    name: 'Hydraulic Pressing',
    description: '400-ton deep-draw stamping of structural chassis brackets and control arms.',
    machineIds: ['PRESS-001'],
    targetCycleTimeSec: 34,
    capacityPerHour: 105,
  },
  {
    order: 4,
    name: 'Robotic Assembly',
    description: '6-axis articulated torque fastening, bearing press-fit, and spot joining.',
    machineIds: ['ROBOT-001'],
    targetCycleTimeSec: 31,
    capacityPerHour: 116,
  },
  {
    order: 5,
    name: 'Component Inspection',
    description: 'Inline dimensional laser inspection and smart transfer sorting.',
    machineIds: ['CONV-001'],
    targetCycleTimeSec: 29,
    capacityPerHour: 124,
  },
  {
    order: 6,
    name: 'Surface Finishing',
    description: 'Compressed-air deburring, shot cleaning, and protective coat application.',
    machineIds: ['COMP-001'],
    targetCycleTimeSec: 30,
    capacityPerHour: 120,
  },
  {
    order: 7,
    name: 'Packaging',
    description: 'Automated barcode serialization, protective dunnage crating, and palletization.',
    machineIds: ['PACK-001'],
    targetCycleTimeSec: 27,
    capacityPerHour: 132,
  },
];

export const MACHINE_SPECS: MachineSeedSpec[] = [
  {
    machineId: 'CNC-001',
    name: 'Haas VF-4 Precision CNC Center',
    type: 'cnc',
    productionStage: 'CNC Machining',
    applicableParameters: ['temperature', 'speed', 'vibration', 'torque', 'powerConsumption'],
    operatingRanges: {
      temperature: { min: 35, max: 75, nominal: 52, unit: '°C' },
      speed: { min: 4500, max: 11200, nominal: 8600, unit: 'RPM' },
      vibration: { min: 0.5, max: 3.4, nominal: 1.75, unit: 'mm/s' },
      torque: { min: 22, max: 70, nominal: 47, unit: 'Nm' },
      powerConsumption: { min: 5.0, max: 25.0, nominal: 18.2, unit: 'kW' },
    },
    warningThresholds: {
      temperature: { max: 72 },
      speed: { max: 11500 },
      vibration: { max: 3.8 },
      torque: { max: 72 },
      powerConsumption: { max: 25.5 },
    },
    criticalThresholds: {
      temperature: { max: 85 },
      speed: { max: 12400 },
      vibration: { max: 5.5 },
      torque: { max: 84 },
      powerConsumption: { max: 29.5 },
    },
    idealCycleTimeSec: 32,
    ratedPowerKw: 22.5,
    idlePowerKw: 3.4,
    capacityPerHour: 112,
    downstreamMachineIds: ['PRESS-001', 'ROBOT-001', 'CONV-001', 'PACK-001'],
    maintenanceIntervalHours: 500,
    operatingHours: 312.5,
    productionCycles: 34820,
    position3D: { x: -10, y: 0, z: -2.5, rotationY: 0 },
    description: 'High-speed vertical machining center for aluminum automotive powertrain housings.',
  },
  {
    machineId: 'PRESS-001',
    name: 'Schuler 400T Hydraulic Press',
    type: 'hydraulic_press',
    productionStage: 'Hydraulic Pressing',
    applicableParameters: ['pressure', 'temperature', 'force', 'vibration', 'powerConsumption'],
    operatingRanges: {
      pressure: { min: 175, max: 238, nominal: 210, unit: 'bar' },
      temperature: { min: 38, max: 76, nominal: 55, unit: '°C' },
      force: { min: 2100, max: 3600, nominal: 2950, unit: 'kN' },
      vibration: { min: 0.6, max: 3.6, nominal: 1.9, unit: 'mm/s' },
      powerConsumption: { min: 6.0, max: 28.0, nominal: 21.5, unit: 'kW' },
    },
    warningThresholds: {
      pressure: { min: 162, max: 242 },
      temperature: { max: 77 },
      force: { max: 3720 },
      vibration: { max: 4.1 },
      powerConsumption: { max: 28.5 },
    },
    criticalThresholds: {
      pressure: { min: 138, max: 265 },
      temperature: { max: 90 },
      force: { max: 3980 },
      vibration: { max: 6.0 },
      powerConsumption: { max: 33.0 },
    },
    idealCycleTimeSec: 34,
    ratedPowerKw: 26.0,
    idlePowerKw: 4.2,
    capacityPerHour: 105,
    downstreamMachineIds: ['ROBOT-001', 'CONV-001', 'PACK-001'],
    maintenanceIntervalHours: 600,
    operatingHours: 418.0,
    productionCycles: 41200,
    position3D: { x: -3.5, y: 0, z: -2.5, rotationY: 0 },
    description: 'Heavy-duty hydraulic stamping press forming suspension arms and structural brackets.',
  },
  {
    machineId: 'ROBOT-001',
    name: 'KUKA KR-210 Robotic Assembly Arm',
    type: 'robotic_arm',
    productionStage: 'Robotic Assembly',
    applicableParameters: [
      'temperature',
      'load',
      'speed',
      'positioningAccuracy',
      'powerConsumption',
    ],
    operatingRanges: {
      temperature: { min: 30, max: 65, nominal: 46, unit: '°C' },
      load: { min: 28, max: 82, nominal: 61, unit: '%' },
      speed: { min: 0.9, max: 2.3, nominal: 1.75, unit: 'm/s' },
      positioningAccuracy: { min: 0.01, max: 0.055, nominal: 0.028, unit: 'mm' },
      powerConsumption: { min: 2.5, max: 13.5, nominal: 9.2, unit: 'kW' },
    },
    warningThresholds: {
      temperature: { max: 66 },
      load: { max: 83 },
      speed: { max: 2.38 },
      positioningAccuracy: { max: 0.075 },
      powerConsumption: { max: 14.0 },
    },
    criticalThresholds: {
      temperature: { max: 78 },
      load: { max: 94 },
      speed: { max: 2.65 },
      positioningAccuracy: { max: 0.12 },
      powerConsumption: { max: 16.8 },
    },
    idealCycleTimeSec: 31,
    ratedPowerKw: 11.8,
    idlePowerKw: 1.8,
    capacityPerHour: 116,
    downstreamMachineIds: ['CONV-001', 'PACK-001'],
    maintenanceIntervalHours: 750,
    operatingHours: 289.0,
    productionCycles: 32910,
    position3D: { x: 3.5, y: 0, z: -2.5, rotationY: 0 },
    description: '6-axis articulated robot performing precision torque assembly and weld verification.',
  },
  {
    machineId: 'CONV-001',
    name: 'Bosch Smart Transfer & Inspection Conveyor',
    type: 'conveyor',
    productionStage: 'Component Inspection',
    applicableParameters: [
      'speed',
      'temperature',
      'load',
      'vibration',
      'throughput',
      'powerConsumption',
    ],
    operatingRanges: {
      speed: { min: 11.0, max: 23.0, nominal: 18.0, unit: 'm/min' },
      temperature: { min: 28, max: 62, nominal: 43, unit: '°C' },
      load: { min: 22, max: 84, nominal: 64, unit: '%' },
      vibration: { min: 0.4, max: 2.6, nominal: 1.35, unit: 'mm/s' },
      throughput: { min: 70, max: 140, nominal: 114, unit: 'units/hr' },
      powerConsumption: { min: 1.8, max: 8.5, nominal: 5.8, unit: 'kW' },
    },
    warningThresholds: {
      speed: { min: 9.0, max: 23.5 },
      temperature: { max: 64 },
      load: { max: 86 },
      vibration: { max: 3.0 },
      throughput: { min: 65 },
      powerConsumption: { max: 9.0 },
    },
    criticalThresholds: {
      speed: { min: 5.0, max: 26.0 },
      temperature: { max: 76 },
      load: { max: 96 },
      vibration: { max: 4.5 },
      throughput: { min: 35 },
      powerConsumption: { max: 11.2 },
    },
    idealCycleTimeSec: 29,
    ratedPowerKw: 7.4,
    idlePowerKw: 1.4,
    capacityPerHour: 124,
    downstreamMachineIds: ['PACK-001'],
    maintenanceIntervalHours: 800,
    operatingHours: 512.0,
    productionCycles: 58400,
    position3D: { x: 0, y: 0, z: 3.2, rotationY: 0 },
    description: 'Variable-speed automated belt conveyor with inline optical component inspection portal.',
  },
  {
    machineId: 'COMP-001',
    name: 'Atlas Copco GA-75 Rotary Compressor',
    type: 'compressor',
    productionStage: 'Surface Finishing',
    applicableParameters: ['pressure', 'temperature', 'airflow', 'vibration', 'powerConsumption'],
    operatingRanges: {
      pressure: { min: 6.9, max: 8.5, nominal: 7.8, unit: 'bar' },
      temperature: { min: 42, max: 81, nominal: 63, unit: '°C' },
      airflow: { min: 8.5, max: 15.2, nominal: 12.4, unit: 'm³/min' },
      vibration: { min: 0.6, max: 3.6, nominal: 2.05, unit: 'mm/s' },
      powerConsumption: { min: 8.0, max: 31.0, nominal: 23.8, unit: 'kW' },
    },
    warningThresholds: {
      pressure: { min: 6.4, max: 8.6 },
      temperature: { max: 82 },
      airflow: { min: 7.2 },
      vibration: { max: 4.0 },
      powerConsumption: { max: 31.5 },
    },
    criticalThresholds: {
      pressure: { min: 5.6, max: 9.2 },
      temperature: { max: 95 },
      airflow: { min: 5.5 },
      vibration: { max: 5.8 },
      powerConsumption: { max: 36.0 },
    },
    idealCycleTimeSec: 30,
    ratedPowerKw: 29.0,
    idlePowerKw: 6.8,
    capacityPerHour: 120,
    downstreamMachineIds: ['PACK-001'],
    maintenanceIntervalHours: 650,
    operatingHours: 465.0,
    productionCycles: 49100,
    position3D: { x: -8.5, y: 0, z: 6.5, rotationY: 0 },
    description: 'Centralized compressed-air compressor supplying pneumatic finishing and actuators.',
  },
  {
    machineId: 'PACK-001',
    name: 'Bosch Automated Crating & Packaging Unit',
    type: 'packaging',
    productionStage: 'Packaging',
    applicableParameters: [
      'speed',
      'cycleTime',
      'errorCount',
      'temperature',
      'powerConsumption',
    ],
    operatingRanges: {
      speed: { min: 1.4, max: 2.7, nominal: 2.2, unit: 'packs/min' },
      cycleTime: { min: 22.0, max: 35.0, nominal: 27.0, unit: 's' },
      errorCount: { min: 0, max: 2, nominal: 0, unit: 'errors' },
      temperature: { min: 25, max: 56, nominal: 40, unit: '°C' },
      powerConsumption: { min: 2.0, max: 9.0, nominal: 6.4, unit: 'kW' },
    },
    warningThresholds: {
      speed: { min: 1.1 },
      cycleTime: { max: 36.0 },
      errorCount: { max: 3 },
      temperature: { max: 58 },
      powerConsumption: { max: 9.2 },
    },
    criticalThresholds: {
      speed: { min: 0.7 },
      cycleTime: { max: 45.0 },
      errorCount: { max: 6 },
      temperature: { max: 70 },
      powerConsumption: { max: 11.0 },
    },
    idealCycleTimeSec: 27,
    ratedPowerKw: 8.2,
    idlePowerKw: 1.5,
    capacityPerHour: 132,
    downstreamMachineIds: [],
    maintenanceIntervalHours: 700,
    operatingHours: 245.0,
    productionCycles: 31100,
    position3D: { x: 10, y: 0, z: 3.2, rotationY: 0 },
    description: 'End-of-line automated automotive component crating, sealing, and palletizing cell.',
  },
];

export const DEMO_ACCOUNTS: Array<{ name: string; email: string; password: string; role: UserRole }> = [
  {
    name: 'Elena Vance (Admin)',
    email: 'admin@forgesphere.local',
    password: 'ForgeAdmin!2026',
    role: 'Admin',
  },
  {
    name: 'Marcus Sterling (Factory Manager)',
    email: 'manager@forgesphere.local',
    password: 'ForgeManager!2026',
    role: 'Factory Manager',
  },
  {
    name: 'Vikram Patel (Maintenance Engineer)',
    email: 'maintenance@forgesphere.local',
    password: 'ForgeMaint!2026',
    role: 'Maintenance Engineer',
  },
  {
    name: 'Sophia Chen (Production Manager)',
    email: 'production@forgesphere.local',
    password: 'ForgeProd!2026',
    role: 'Production Manager',
  },
  {
    name: 'Liam Carter (Analyst)',
    email: 'analyst@forgesphere.local',
    password: 'ForgeAnalyst!2026',
    role: 'Analyst',
  },
];

export async function ensureSeededFactory(reset = false): Promise<{
  factoryId: string;
  seededFresh: boolean;
}> {
  if (reset) {
    await Promise.all([
      Factory.deleteMany({}),
      ProductionLine.deleteMany({}),
      Machine.deleteMany({}),
      ProductionOrder.deleteMany({}),
      MaintenanceWorkOrder.deleteMany({}),
      SimulationState.deleteMany({}),
      Recommendation.deleteMany({}),
      MachineAnomaly.deleteMany({}),
      Telemetry.deleteMany({}),
      MachineHealthRecord.deleteMany({}),
      FailureRiskRecord.deleteMany({}),
      RULRecord.deleteMany({}),
      ProductionRecord.deleteMany({}),
      EnergyRecord.deleteMany({}),
      Notification.deleteMany({}),
    ]);
  }

  // Ensure demo users exist
  for (const acc of DEMO_ACCOUNTS) {
    const existing = await User.findOne({ email: acc.email });
    if (!existing) {
      const hashedPassword = await bcrypt.hash(acc.password, 10);
      await User.create({
        name: acc.name,
        email: acc.email,
        password: hashedPassword,
        role: acc.role,
        isActive: true,
      });
    }
  }

  let factory = await Factory.findOne();
  if (factory) {
    return { factoryId: factory._id.toString(), seededFresh: false };
  }

  factory = await Factory.create({
    name: 'ForgeSphere Detroit Automotive Plant 01',
    location: 'Detroit, MI — Powertrain & Chassis Division',
    description:
      'Simulated automotive components manufacturing facility running 7 interconnected production stages and 6 industrial machine cells.',
    status: 'operational',
    productionCapacity: 1440,
    configuration: {
      shiftHoursPerDay: 16,
      targetOeePct: 85,
      electricityRatePerKwh: 0.14,
      currency: 'USD',
      plannedDailyOutput: 1440,
      stages: AUTOMOTIVE_STAGES.map((s) => s.name),
    },
  });

  const line = await ProductionLine.create({
    name: 'Line A — Powertrain & Chassis Sub-Assembly',
    factoryId: factory._id,
    stages: AUTOMOTIVE_STAGES,
    machineIds: MACHINE_SPECS.map((m) => m.machineId),
    capacity: 112,
    status: 'active',
  });

  for (const spec of MACHINE_SPECS) {
    const initialBaselines: Record<string, { mean: number; stdDev: number; sampleCount: number }> =
      {};
    for (const param of spec.applicableParameters) {
      const range = spec.operatingRanges[param];
      if (range) {
        initialBaselines[param] = {
          mean: range.nominal,
          stdDev: Math.max((range.max - range.min) / 8, Math.abs(range.nominal) * 0.03, 0.05),
          sampleCount: 12,
        };
      }
    }

    const initialTelemetry: Record<string, unknown> = {
      operatingHours: spec.operatingHours,
      productionCount: 0,
      goodCount: 0,
      rejectedCount: 0,
      operatingState: 'running',
      source: 'simulated',
      timestamp: new Date(),
    };
    for (const p of spec.applicableParameters) {
      if (spec.operatingRanges[p]) {
        initialTelemetry[p] = spec.operatingRanges[p].nominal;
      }
    }

    await Machine.create({
      machineId: spec.machineId,
      name: spec.name,
      type: spec.type,
      factoryId: factory._id,
      productionLineId: line._id,
      productionStage: spec.productionStage,
      status: 'running',
      operatingRanges: spec.operatingRanges,
      warningThresholds: spec.warningThresholds,
      criticalThresholds: spec.criticalThresholds,
      currentHealth: {
        score: 94.5,
        category: 'healthy',
        failureRiskScore: 8,
        failureRiskCategory: 'low',
        rulHours: null,
        rulSufficiency: 'insufficient',
        lastUpdated: new Date(),
      },
      currentTelemetry: initialTelemetry,
      baselineConfig: {
        parameters: initialBaselines,
        pendingProposals: [],
        adaptationHistory: [],
      },
      configuration: {
        applicableParameters: spec.applicableParameters,
        idealCycleTimeSec: spec.idealCycleTimeSec,
        ratedPowerKw: spec.ratedPowerKw,
        idlePowerKw: spec.idlePowerKw,
        capacityPerHour: spec.capacityPerHour,
        downstreamMachineIds: spec.downstreamMachineIds,
        maintenanceIntervalHours: spec.maintenanceIntervalHours,
        operatingHours: spec.operatingHours,
        productionCycles: spec.productionCycles,
        lastMaintenanceAt: new Date(Date.now() - 10 * 86400 * 1000),
        position3D: spec.position3D,
        description: spec.description,
      },
      maintenanceHistory: [
        {
          workOrderId: `WO-INIT-${spec.machineId}`,
          maintenanceType: 'preventive',
          completedAt: new Date(Date.now() - 10 * 86400 * 1000),
          performedBy: 'Vikram Patel (Maintenance Engineer)',
          notes: 'Baseline preventive calibration and sensor verification completed.',
          durationMinutes: 60,
        },
      ],
    });
  }

  const now = Date.now();
  await ProductionOrder.insertMany([
    {
      orderId: 'ORD-2026-101',
      factoryId: factory._id,
      productType: 'Aluminum Engine Block Housing (V6-EB)',
      quantity: 480,
      completedQuantity: 195,
      goodQuantity: 191,
      rejectedQuantity: 4,
      priority: 'urgent',
      startDate: new Date(now - 4 * 3600 * 1000),
      dueDate: new Date(now + 6 * 3600 * 1000),
      status: 'in_progress',
    },
    {
      orderId: 'ORD-2026-102',
      factoryId: factory._id,
      productType: 'Stamped Suspension Control Arm (SCA-400)',
      quantity: 620,
      completedQuantity: 140,
      goodQuantity: 138,
      rejectedQuantity: 2,
      priority: 'high',
      startDate: new Date(now - 2 * 3600 * 1000),
      dueDate: new Date(now + 10 * 3600 * 1000),
      status: 'in_progress',
    },
    {
      orderId: 'ORD-2026-103',
      factoryId: factory._id,
      productType: 'Robotic Sub-Frame Axle Carrier (AC-210)',
      quantity: 340,
      completedQuantity: 0,
      goodQuantity: 0,
      rejectedQuantity: 0,
      priority: 'medium',
      startDate: new Date(now + 1 * 3600 * 1000),
      dueDate: new Date(now + 16 * 3600 * 1000),
      status: 'planned',
    },
    {
      orderId: 'ORD-2026-104',
      factoryId: factory._id,
      productType: 'Finished Brake Caliper Bracket Kit (BCB-88)',
      quantity: 500,
      completedQuantity: 500,
      goodQuantity: 492,
      rejectedQuantity: 8,
      priority: 'medium',
      startDate: new Date(now - 14 * 3600 * 1000),
      dueDate: new Date(now - 2 * 3600 * 1000),
      status: 'completed',
    },
  ]);

  await MaintenanceWorkOrder.create({
    workOrderId: 'WO-2026-001',
    machineId: 'PRESS-001',
    machineName: 'Schuler 400T Hydraulic Press',
    factoryId: factory._id,
    maintenanceType: 'preventive',
    priority: 'medium',
    description: 'Scheduled 450-hour hydraulic fluid pressure relief valve inspection.',
    recommendedAction: 'Verify accumulator nitrogen pre-charge and inspect seal wear.',
    assignedTechnician: 'Vikram Patel (Maintenance Engineer)',
    scheduledDate: new Date(now + 18 * 3600 * 1000),
    estimatedDurationMinutes: 90,
    status: 'Scheduled',
    statusHistory: [
      {
        status: 'Scheduled',
        changedBy: 'Marcus Sterling (Factory Manager)',
        note: 'Initial preventive work order seeded for Line A schedule.',
        changedAt: new Date(now - 2 * 3600 * 1000),
      },
    ],
    createdBy: 'system-seed',
  });

  await SimulationState.create({
    factoryId: factory._id,
    status: 'running',
    speedMultiplier: 1,
    seed: 202604,
    tickCount: 0,
    activeScenarioMode: 'normal_operation',
    machineOverrides: {},
    simulationStartedAt: new Date(),
  });

  logger.info(`Seeded ForgeSphere automotive factory (${factory._id.toString()}) with 6 machines.`);
  return { factoryId: factory._id.toString(), seededFresh: true };
}
