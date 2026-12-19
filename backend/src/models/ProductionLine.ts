import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IProductionStageSpec {
  order: number;
  name: string;
  description: string;
  machineIds: string[];
  targetCycleTimeSec: number;
  capacityPerHour: number;
}

export interface IProductionLine extends Document {
  name: string;
  factoryId: Types.ObjectId;
  stages: IProductionStageSpec[];
  machineIds: string[];
  capacity: number;
  status: 'active' | 'degraded' | 'paused' | 'maintenance';
  createdAt: Date;
  updatedAt: Date;
}

const ProductionLineSchema = new Schema<IProductionLine>(
  {
    name: { type: String, required: true, trim: true },
    factoryId: { type: Schema.Types.ObjectId, ref: 'Factory', required: true, index: true },
    stages: [
      {
        order: { type: Number, required: true },
        name: { type: String, required: true },
        description: { type: String, default: '' },
        machineIds: { type: [String], default: [] },
        targetCycleTimeSec: { type: Number, required: true },
        capacityPerHour: { type: Number, required: true },
      },
    ],
    machineIds: { type: [String], default: [] },
    capacity: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      enum: ['active', 'degraded', 'paused', 'maintenance'],
      default: 'active',
      index: true,
    },
  },
  { timestamps: true }
);

export const ProductionLine = mongoose.model<IProductionLine>(
  'ProductionLine',
  ProductionLineSchema
);
