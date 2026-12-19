import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IProductionOrder extends Document {
  orderId: string;
  factoryId: Types.ObjectId;
  productType: string;
  quantity: number;
  completedQuantity: number;
  goodQuantity: number;
  rejectedQuantity: number;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  startDate: Date;
  dueDate: Date;
  status: 'planned' | 'in_progress' | 'completed' | 'delayed' | 'cancelled';
  createdAt: Date;
  updatedAt: Date;
}

const ProductionOrderSchema = new Schema<IProductionOrder>(
  {
    orderId: { type: String, required: true, unique: true, index: true },
    factoryId: { type: Schema.Types.ObjectId, ref: 'Factory', required: true, index: true },
    productType: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    completedQuantity: { type: Number, default: 0, min: 0 },
    goodQuantity: { type: Number, default: 0, min: 0 },
    rejectedQuantity: { type: Number, default: 0, min: 0 },
    priority: {
      type: String,
      enum: ['low', 'medium', 'high', 'urgent'],
      default: 'medium',
      index: true,
    },
    startDate: { type: Date, required: true },
    dueDate: { type: Date, required: true },
    status: {
      type: String,
      enum: ['planned', 'in_progress', 'completed', 'delayed', 'cancelled'],
      default: 'planned',
      index: true,
    },
  },
  { timestamps: true }
);

ProductionOrderSchema.index({ factoryId: 1, status: 1, priority: -1, dueDate: 1 });

export const ProductionOrder = mongoose.model<IProductionOrder>(
  'ProductionOrder',
  ProductionOrderSchema
);

export interface IProductionRecord extends Document {
  machineId: string;
  factoryId: Types.ObjectId;
  productionLineId: Types.ObjectId;
  productionStage: string;
  plannedCount: number;
  actualCount: number;
  goodCount: number;
  rejectedCount: number;
  cycleTime: number;
  idealCycleTime: number;
  downtime: number;
  plannedTime: number;
  operatingTime: number;
  queueLength: number;
  timestamp: Date;
  source: 'simulated' | 'gateway';
}

const ProductionRecordSchema = new Schema<IProductionRecord>(
  {
    machineId: { type: String, required: true, uppercase: true, index: true },
    factoryId: { type: Schema.Types.ObjectId, ref: 'Factory', required: true, index: true },
    productionLineId: { type: Schema.Types.ObjectId, ref: 'ProductionLine', required: true },
    productionStage: { type: String, required: true },
    plannedCount: { type: Number, required: true, min: 0 },
    actualCount: { type: Number, required: true, min: 0 },
    goodCount: { type: Number, required: true, min: 0 },
    rejectedCount: { type: Number, default: 0, min: 0 },
    cycleTime: { type: Number, required: true, min: 0 },
    idealCycleTime: { type: Number, required: true, min: 0.1 },
    downtime: { type: Number, default: 0, min: 0 },
    plannedTime: { type: Number, required: true, min: 0 },
    operatingTime: { type: Number, required: true, min: 0 },
    queueLength: { type: Number, default: 0, min: 0 },
    timestamp: { type: Date, required: true, default: Date.now },
    source: { type: String, enum: ['simulated', 'gateway'], default: 'simulated' },
  },
  { versionKey: false }
);

ProductionRecordSchema.index({ factoryId: 1, timestamp: -1 });
ProductionRecordSchema.index({ machineId: 1, timestamp: -1 });

export const ProductionRecord = mongoose.model<IProductionRecord>(
  'ProductionRecord',
  ProductionRecordSchema
);

export interface IEnergyRecord extends Document {
  machineId: string;
  factoryId: Types.ObjectId;
  energyConsumed: number;
  powerKw: number;
  operatingState: string;
  productionCount: number;
  goodCount: number;
  energyPerUnit: number | null;
  idleEnergy: number;
  timestamp: Date;
  source: 'simulated' | 'gateway';
}

const EnergyRecordSchema = new Schema<IEnergyRecord>(
  {
    machineId: { type: String, required: true, uppercase: true, index: true },
    factoryId: { type: Schema.Types.ObjectId, ref: 'Factory', required: true, index: true },
    energyConsumed: { type: Number, required: true, min: 0 },
    powerKw: { type: Number, required: true, min: 0 },
    operatingState: { type: String, required: true },
    productionCount: { type: Number, default: 0, min: 0 },
    goodCount: { type: Number, default: 0, min: 0 },
    energyPerUnit: { type: Number, default: null },
    idleEnergy: { type: Number, default: 0, min: 0 },
    timestamp: { type: Date, required: true, default: Date.now },
    source: { type: String, enum: ['simulated', 'gateway'], default: 'simulated' },
  },
  { versionKey: false }
);

EnergyRecordSchema.index({ factoryId: 1, timestamp: -1 });
EnergyRecordSchema.index({ machineId: 1, timestamp: -1 });

export const EnergyRecord = mongoose.model<IEnergyRecord>('EnergyRecord', EnergyRecordSchema);
