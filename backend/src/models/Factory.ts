import mongoose, { Document, Schema } from 'mongoose';

export type FactoryStatus = 'operational' | 'degraded' | 'maintenance' | 'offline';

export interface IFactory extends Document {
  name: string;
  location: string;
  description: string;
  status: FactoryStatus;
  productionCapacity: number;
  configuration: {
    shiftHoursPerDay: number;
    targetOeePct: number;
    electricityRatePerKwh: number;
    currency: string;
    plannedDailyOutput: number;
    stages: string[];
  };
  createdAt: Date;
  updatedAt: Date;
}

const FactorySchema = new Schema<IFactory>(
  {
    name: { type: String, required: true, trim: true },
    location: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    status: {
      type: String,
      enum: ['operational', 'degraded', 'maintenance', 'offline'],
      default: 'operational',
      index: true,
    },
    productionCapacity: { type: Number, required: true, min: 1 },
    configuration: {
      shiftHoursPerDay: { type: Number, default: 16, min: 1, max: 24 },
      targetOeePct: { type: Number, default: 85, min: 1, max: 100 },
      electricityRatePerKwh: { type: Number, default: 0.14, min: 0.01 },
      currency: { type: String, default: 'USD' },
      plannedDailyOutput: { type: Number, default: 1440, min: 1 },
      stages: { type: [String], default: [] },
    },
  },
  { timestamps: true }
);

export const Factory = mongoose.model<IFactory>('Factory', FactorySchema);
