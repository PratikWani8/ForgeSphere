import mongoose, { Document, Schema, Types } from 'mongoose';
import { env } from '../config/env';

export interface ITelemetry extends Document {
  machineId: string;
  factoryId: Types.ObjectId;
  temperature?: number;
  vibration?: number;
  pressure?: number;
  speed?: number;
  torque?: number;
  force?: number;
  load?: number;
  airflow?: number;
  positioningAccuracy?: number;
  throughput?: number;
  cycleTime?: number;
  errorCount?: number;
  powerConsumption: number;
  operatingHours: number;
  productionCount: number;
  goodCount: number;
  rejectedCount: number;
  operatingState: string;
  timestamp: Date;
  source: 'simulated' | 'gateway';
  simulationId?: string;
}

const TelemetrySchema = new Schema<ITelemetry>(
  {
    machineId: { type: String, required: true, uppercase: true, index: true },
    factoryId: { type: Schema.Types.ObjectId, ref: 'Factory', required: true, index: true },
    temperature: { type: Number },
    vibration: { type: Number },
    pressure: { type: Number },
    speed: { type: Number },
    torque: { type: Number },
    force: { type: Number },
    load: { type: Number },
    airflow: { type: Number },
    positioningAccuracy: { type: Number },
    throughput: { type: Number },
    cycleTime: { type: Number },
    errorCount: { type: Number },
    powerConsumption: { type: Number, required: true },
    operatingHours: { type: Number, required: true },
    productionCount: { type: Number, required: true },
    goodCount: { type: Number, default: 0 },
    rejectedCount: { type: Number, default: 0 },
    operatingState: { type: String, required: true },
    timestamp: { type: Date, required: true, default: Date.now },
    source: { type: String, enum: ['simulated', 'gateway'], default: 'simulated' },
    simulationId: { type: String },
  },
  { versionKey: false }
);

// Time-series-friendly compound indexes & automatic retention TTL
TelemetrySchema.index({ machineId: 1, timestamp: -1 });
TelemetrySchema.index({ factoryId: 1, timestamp: -1 });
TelemetrySchema.index(
  { timestamp: 1 },
  { expireAfterSeconds: env.TELEMETRY_RETENTION_DAYS * 86400 }
);

export const Telemetry = mongoose.model<ITelemetry>('Telemetry', TelemetrySchema);
