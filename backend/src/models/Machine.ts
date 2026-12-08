import mongoose, { Document, Schema, Types } from 'mongoose';

export type MachineType =
  | 'cnc'
  | 'hydraulic_press'
  | 'robotic_arm'
  | 'conveyor'
  | 'compressor'
  | 'packaging';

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

export interface BaselineAdaptationEntry {
  parameter: string;
  previousMean: number;
  newMean: number;
  previousStdDev: number;
  newStdDev: number;
  reason: string;
  approvedBy: string;
  approvedAt: Date;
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
  detectedAt: Date;
  status: 'pending' | 'approved' | 'rejected';
}

export interface ParameterBaseline {
  mean: number;
  stdDev: number;
  sampleCount: number;
  lastAdaptedAt?: Date;
}

export interface IMachine extends Document {
  machineId: string;
  name: string;
  type: MachineType;
  factoryId: Types.ObjectId;
  productionLineId: Types.ObjectId;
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
    lastUpdated: Date;
  };
  currentTelemetry: Record<string, unknown>;
  baselineConfig: {
    parameters: Record<string, ParameterBaseline>;
    pendingProposals: BaselineProposal[];
    adaptationHistory: BaselineAdaptationEntry[];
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
    lastMaintenanceAt: Date;
    position3D: { x: number; y: number; z: number; rotationY: number };
    description: string;
  };
  maintenanceHistory: Array<{
    workOrderId: string;
    maintenanceType: string;
    completedAt: Date;
    performedBy: string;
    notes: string;
    durationMinutes: number;
  }>;
  createdAt: Date;
  updatedAt: Date;
}

const MachineSchema = new Schema<IMachine>(
  {
    machineId: { type: String, required: true, unique: true, uppercase: true, trim: true, index: true },
    name: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: ['cnc', 'hydraulic_press', 'robotic_arm', 'conveyor', 'compressor', 'packaging'],
      required: true,
      index: true,
    },
    factoryId: { type: Schema.Types.ObjectId, ref: 'Factory', required: true, index: true },
    productionLineId: { type: Schema.Types.ObjectId, ref: 'ProductionLine', required: true },
    productionStage: { type: String, required: true, index: true },
    status: {
      type: String,
      enum: ['running', 'warning', 'critical', 'maintenance', 'offline'],
      default: 'running',
      index: true,
    },
    operatingRanges: { type: Schema.Types.Mixed, required: true },
    warningThresholds: { type: Schema.Types.Mixed, required: true },
    criticalThresholds: { type: Schema.Types.Mixed, required: true },
    currentHealth: {
      score: { type: Number, default: 95, min: 0, max: 100 },
      category: {
        type: String,
        enum: ['healthy', 'warning', 'critical', 'maintenance', 'offline'],
        default: 'healthy',
      },
      failureRiskScore: { type: Number, default: 10, min: 0, max: 100 },
      failureRiskCategory: {
        type: String,
        enum: ['low', 'moderate', 'high', 'critical'],
        default: 'low',
      },
      rulHours: { type: Number, default: null },
      rulSufficiency: {
        type: String,
        enum: ['sufficient', 'limited', 'insufficient'],
        default: 'insufficient',
      },
      lastUpdated: { type: Date, default: Date.now },
    },
    currentTelemetry: { type: Schema.Types.Mixed, default: {} },
    baselineConfig: {
      parameters: { type: Schema.Types.Mixed, default: {} },
      pendingProposals: { type: [Schema.Types.Mixed], default: [] },
      adaptationHistory: { type: [Schema.Types.Mixed], default: [] },
    },
    configuration: {
      applicableParameters: { type: [String], required: true },
      idealCycleTimeSec: { type: Number, required: true, min: 1 },
      ratedPowerKw: { type: Number, required: true, min: 0.1 },
      idlePowerKw: { type: Number, required: true, min: 0.05 },
      capacityPerHour: { type: Number, required: true, min: 1 },
      downstreamMachineIds: { type: [String], default: [] },
      maintenanceIntervalHours: { type: Number, default: 500 },
      operatingHours: { type: Number, default: 0 },
      productionCycles: { type: Number, default: 0 },
      lastMaintenanceAt: { type: Date, default: Date.now },
      position3D: {
        x: { type: Number, default: 0 },
        y: { type: Number, default: 0 },
        z: { type: Number, default: 0 },
        rotationY: { type: Number, default: 0 },
      },
      description: { type: String, default: '' },
    },
    maintenanceHistory: [
      {
        workOrderId: { type: String, required: true },
        maintenanceType: { type: String, required: true },
        completedAt: { type: Date, required: true },
        performedBy: { type: String, required: true },
        notes: { type: String, default: '' },
        durationMinutes: { type: Number, default: 60 },
      },
    ],
  },
  { timestamps: true }
);

MachineSchema.index({ factoryId: 1, status: 1 });
MachineSchema.index({ factoryId: 1, productionStage: 1 });

export const Machine = mongoose.model<IMachine>('Machine', MachineSchema);
