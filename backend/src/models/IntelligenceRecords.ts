import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IMachineHealthRecord extends Document {
  machineId: string;
  factoryId: Types.ObjectId;
  healthScore: number;
  healthCategory: 'healthy' | 'warning' | 'critical' | 'maintenance' | 'offline';
  contributingFactors: Array<{
    parameter: string;
    impact: string;
    deduction: number;
    detail?: string;
  }>;
  calculationExplanation: string;
  calculationVersion: string;
  timestamp: Date;
}

const MachineHealthRecordSchema = new Schema<IMachineHealthRecord>(
  {
    machineId: { type: String, required: true, uppercase: true, index: true },
    factoryId: { type: Schema.Types.ObjectId, ref: 'Factory', required: true, index: true },
    healthScore: { type: Number, required: true, min: 0, max: 100 },
    healthCategory: {
      type: String,
      enum: ['healthy', 'warning', 'critical', 'maintenance', 'offline'],
      required: true,
    },
    contributingFactors: { type: Schema.Types.Mixed, default: [] },
    calculationExplanation: { type: String, required: true },
    calculationVersion: { type: String, default: '1.0' },
    timestamp: { type: Date, required: true, default: Date.now },
  },
  { versionKey: false }
);

MachineHealthRecordSchema.index({ machineId: 1, timestamp: -1 });
MachineHealthRecordSchema.index({ factoryId: 1, timestamp: -1 });

export const MachineHealthRecord = mongoose.model<IMachineHealthRecord>(
  'MachineHealthRecord',
  MachineHealthRecordSchema
);

export interface IFailureRiskRecord extends Document {
  machineId: string;
  factoryId: Types.ObjectId;
  riskScore: number;
  riskCategory: 'low' | 'moderate' | 'high' | 'critical';
  riskType: string;
  contributingFactors: string[];
  recommendedAction: string;
  supportingTelemetry: Record<string, unknown>;
  timestamp: Date;
}

const FailureRiskRecordSchema = new Schema<IFailureRiskRecord>(
  {
    machineId: { type: String, required: true, uppercase: true, index: true },
    factoryId: { type: Schema.Types.ObjectId, ref: 'Factory', required: true, index: true },
    riskScore: { type: Number, required: true, min: 0, max: 100 },
    riskCategory: {
      type: String,
      enum: ['low', 'moderate', 'high', 'critical'],
      required: true,
    },
    riskType: { type: String, default: 'rule_based_risk_score' },
    contributingFactors: { type: [String], default: [] },
    recommendedAction: { type: String, required: true },
    supportingTelemetry: { type: Schema.Types.Mixed, default: {} },
    timestamp: { type: Date, required: true, default: Date.now },
  },
  { versionKey: false }
);

FailureRiskRecordSchema.index({ machineId: 1, timestamp: -1 });

export const FailureRiskRecord = mongoose.model<IFailureRiskRecord>(
  'FailureRiskRecord',
  FailureRiskRecordSchema
);

export interface IRULRecord extends Document {
  machineId: string;
  factoryId: Types.ObjectId;
  estimatedHours: number | null;
  degradationRatePerHour: number;
  degradationTrend: string;
  assumptions: string[];
  dataSufficiency: 'sufficient' | 'limited' | 'insufficient';
  uncertaintyDescription: string;
  timestamp: Date;
}

const RULRecordSchema = new Schema<IRULRecord>(
  {
    machineId: { type: String, required: true, uppercase: true, index: true },
    factoryId: { type: Schema.Types.ObjectId, ref: 'Factory', required: true, index: true },
    estimatedHours: { type: Number, default: null },
    degradationRatePerHour: { type: Number, default: 0 },
    degradationTrend: { type: String, required: true },
    assumptions: { type: [String], default: [] },
    dataSufficiency: {
      type: String,
      enum: ['sufficient', 'limited', 'insufficient'],
      required: true,
    },
    uncertaintyDescription: { type: String, required: true },
    timestamp: { type: Date, required: true, default: Date.now },
  },
  { versionKey: false }
);

RULRecordSchema.index({ machineId: 1, timestamp: -1 });

export const RULRecord = mongoose.model<IRULRecord>('RULRecord', RULRecordSchema);
