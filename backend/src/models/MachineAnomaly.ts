import mongoose, { Document, Schema, Types } from 'mongoose';

export type AnomalySeverity = 'low' | 'medium' | 'high' | 'critical';
export type AnomalyStatus = 'active' | 'acknowledged' | 'resolved';

export interface IMachineAnomaly extends Document {
  anomalyId: string;
  machineId: string;
  factoryId: Types.ObjectId;
  parameter: string;
  observedValue: number;
  expectedValue: string;
  baselineMean?: number;
  zScore?: number;
  ewmaValue?: number;
  severity: AnomalySeverity;
  detectionMethod: string;
  explanation: string;
  status: AnomalyStatus;
  occurrenceCount: number;
  lastSeenAt: Date;
  resolvedAt?: Date;
  timestamp: Date;
}

const MachineAnomalySchema = new Schema<IMachineAnomaly>(
  {
    anomalyId: { type: String, required: true, unique: true, index: true },
    machineId: { type: String, required: true, uppercase: true, index: true },
    factoryId: { type: Schema.Types.ObjectId, ref: 'Factory', required: true, index: true },
    parameter: { type: String, required: true },
    observedValue: { type: Number, required: true },
    expectedValue: { type: String, required: true },
    baselineMean: { type: Number },
    zScore: { type: Number },
    ewmaValue: { type: Number },
    severity: {
      type: String,
      enum: ['low', 'medium', 'high', 'critical'],
      required: true,
      index: true,
    },
    detectionMethod: { type: String, required: true },
    explanation: { type: String, required: true },
    status: {
      type: String,
      enum: ['active', 'acknowledged', 'resolved'],
      default: 'active',
      index: true,
    },
    occurrenceCount: { type: Number, default: 1 },
    lastSeenAt: { type: Date, default: Date.now },
    resolvedAt: { type: Date },
    timestamp: { type: Date, required: true, default: Date.now },
  },
  { versionKey: false }
);

MachineAnomalySchema.index({ machineId: 1, parameter: 1, status: 1 });
MachineAnomalySchema.index({ factoryId: 1, status: 1, timestamp: -1 });

export const MachineAnomaly = mongoose.model<IMachineAnomaly>(
  'MachineAnomaly',
  MachineAnomalySchema
);
