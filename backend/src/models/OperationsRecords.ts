import mongoose, { Document, Schema, Types } from 'mongoose';

export type WorkOrderStatus =
  | 'Pending'
  | 'Approved'
  | 'Scheduled'
  | 'In Progress'
  | 'Completed'
  | 'Rejected'
  | 'Cancelled';

export interface IMaintenanceWorkOrder extends Document {
  workOrderId: string;
  machineId: string;
  machineName: string;
  factoryId: Types.ObjectId;
  maintenanceType: 'preventive' | 'predictive' | 'corrective' | 'inspection';
  priority: 'low' | 'medium' | 'high' | 'critical';
  description: string;
  recommendedAction: string;
  assignedTechnician: string;
  scheduledDate: Date;
  estimatedDurationMinutes: number;
  status: WorkOrderStatus;
  completionNotes: string;
  maintenanceResetApplied: boolean;
  linkedRecommendationId?: string;
  statusHistory: Array<{
    status: WorkOrderStatus;
    changedBy: string;
    note?: string;
    changedAt: Date;
  }>;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const MaintenanceWorkOrderSchema = new Schema<IMaintenanceWorkOrder>(
  {
    workOrderId: { type: String, required: true, unique: true, index: true },
    machineId: { type: String, required: true, uppercase: true, index: true },
    machineName: { type: String, required: true },
    factoryId: { type: Schema.Types.ObjectId, ref: 'Factory', required: true, index: true },
    maintenanceType: {
      type: String,
      enum: ['preventive', 'predictive', 'corrective', 'inspection'],
      required: true,
    },
    priority: {
      type: String,
      enum: ['low', 'medium', 'high', 'critical'],
      default: 'medium',
      index: true,
    },
    description: { type: String, required: true },
    recommendedAction: { type: String, default: '' },
    assignedTechnician: { type: String, default: 'Unassigned' },
    scheduledDate: { type: Date, required: true },
    estimatedDurationMinutes: { type: Number, default: 90, min: 10 },
    status: {
      type: String,
      enum: ['Pending', 'Approved', 'Scheduled', 'In Progress', 'Completed', 'Rejected', 'Cancelled'],
      default: 'Pending',
      index: true,
    },
    completionNotes: { type: String, default: '' },
    maintenanceResetApplied: { type: Boolean, default: false },
    linkedRecommendationId: { type: String },
    statusHistory: [
      {
        status: { type: String, required: true },
        changedBy: { type: String, required: true },
        note: { type: String },
        changedAt: { type: Date, default: Date.now },
      },
    ],
    createdBy: { type: String, required: true },
  },
  { timestamps: true }
);

export const MaintenanceWorkOrder = mongoose.model<IMaintenanceWorkOrder>(
  'MaintenanceWorkOrder',
  MaintenanceWorkOrderSchema.index({ factoryId: 1, status: 1, createdAt: -1 }).index({
    machineId: 1,
    createdAt: -1,
  })
);

export type RecommendationStatus =
  | 'Pending'
  | 'Approved'
  | 'Rejected'
  | 'In Progress'
  | 'Completed';

export interface IRecommendation extends Document {
  recommendationId: string;
  title: string;
  category:
    | 'Predictive maintenance'
    | 'Production optimization'
    | 'Energy optimization'
    | 'Machine safety'
    | 'Operational efficiency';
  priority: 'low' | 'medium' | 'high' | 'critical';
  machineId?: string;
  productionStage?: string;
  factoryId: Types.ObjectId;
  evidence: Record<string, unknown>;
  explanation: string;
  suggestedAction: string;
  expectedImpact: string;
  status: RecommendationStatus;
  assignedTo?: string;
  linkedWorkOrderId?: string;
  statusHistory: Array<{
    status: RecommendationStatus;
    changedBy: string;
    note?: string;
    changedAt: Date;
  }>;
  createdAt: Date;
  updatedAt: Date;
}

const RecommendationSchema = new Schema<IRecommendation>(
  {
    recommendationId: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true },
    category: {
      type: String,
      enum: [
        'Predictive maintenance',
        'Production optimization',
        'Energy optimization',
        'Machine safety',
        'Operational efficiency',
      ],
      required: true,
      index: true,
    },
    priority: {
      type: String,
      enum: ['low', 'medium', 'high', 'critical'],
      default: 'medium',
      index: true,
    },
    machineId: { type: String, uppercase: true, index: true },
    productionStage: { type: String },
    factoryId: { type: Schema.Types.ObjectId, ref: 'Factory', required: true, index: true },
    evidence: { type: Schema.Types.Mixed, required: true },
    explanation: { type: String, required: true },
    suggestedAction: { type: String, required: true },
    expectedImpact: { type: String, required: true },
    status: {
      type: String,
      enum: ['Pending', 'Approved', 'Rejected', 'In Progress', 'Completed'],
      default: 'Pending',
      index: true,
    },
    assignedTo: { type: String },
    linkedWorkOrderId: { type: String },
    statusHistory: [
      {
        status: { type: String, required: true },
        changedBy: { type: String, required: true },
        note: { type: String },
        changedAt: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true }
);

RecommendationSchema.index({ factoryId: 1, status: 1, createdAt: -1 });
RecommendationSchema.index({ factoryId: 1, category: 1, createdAt: -1 });

export const Recommendation = mongoose.model<IRecommendation>(
  'Recommendation',
  RecommendationSchema
);

export interface ISimulationScenario extends Document {
  scenarioId: string;
  scenarioName: string;
  scenarioType: string;
  factoryId: Types.ObjectId;
  inputConfiguration: Record<string, unknown>;
  initialSnapshot: Record<string, unknown>;
  results: Record<string, unknown>;
  assumptions: string[];
  seed: number;
  status: 'configured' | 'completed' | 'failed';
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const SimulationScenarioSchema = new Schema<ISimulationScenario>(
  {
    scenarioId: { type: String, required: true, unique: true, index: true },
    scenarioName: { type: String, required: true },
    scenarioType: { type: String, required: true, index: true },
    factoryId: { type: Schema.Types.ObjectId, ref: 'Factory', required: true, index: true },
    inputConfiguration: { type: Schema.Types.Mixed, required: true },
    initialSnapshot: { type: Schema.Types.Mixed, default: {} },
    results: { type: Schema.Types.Mixed, default: {} },
    assumptions: { type: [String], default: [] },
    seed: { type: Number, default: 42 },
    status: {
      type: String,
      enum: ['configured', 'completed', 'failed'],
      default: 'configured',
    },
    createdBy: { type: String, required: true },
  },
  { timestamps: true }
);

SimulationScenarioSchema.index({ factoryId: 1, createdAt: -1 });

export const SimulationScenario = mongoose.model<ISimulationScenario>(
  'SimulationScenario',
  SimulationScenarioSchema
);

export interface ISimulationState extends Document {
  factoryId: Types.ObjectId;
  status: 'idle' | 'running' | 'paused' | 'stopped';
  speedMultiplier: number;
  seed: number;
  tickCount: number;
  activeScenarioMode: string;
  machineOverrides: Record<
    string,
    {
      mode: string;
      severity: number;
      ticksActive: number;
      note?: string;
    }
  >;
  simulationStartedAt?: Date;
  lastTickAt?: Date;
  updatedAt: Date;
}

const SimulationStateSchema = new Schema<ISimulationState>(
  {
    factoryId: { type: Schema.Types.ObjectId, ref: 'Factory', required: true, unique: true },
    status: {
      type: String,
      enum: ['idle', 'running', 'paused', 'stopped'],
      default: 'idle',
    },
    speedMultiplier: { type: Number, default: 1, min: 0.5, max: 10 },
    seed: { type: Number, default: 202604 },
    tickCount: { type: Number, default: 0 },
    activeScenarioMode: { type: String, default: 'normal_operation' },
    machineOverrides: { type: Schema.Types.Mixed, default: {} },
    simulationStartedAt: { type: Date },
    lastTickAt: { type: Date },
  },
  { timestamps: true }
);

export const SimulationState = mongoose.model<ISimulationState>(
  'SimulationState',
  SimulationStateSchema
);

export interface ICopilotConversation extends Document {
  conversationId: string;
  userId: Types.ObjectId;
  factoryId: Types.ObjectId;
  title: string;
  language: 'en' | 'hi' | 'mr';
  messages: Array<{
    role: 'user' | 'assistant';
    content: string;
    toolCalls?: Array<{ name: string; arguments: Record<string, unknown>; summary?: string }>;
    structuredData?: Record<string, unknown>;
    tokenUsage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number };
    timestamp: Date;
  }>;
  createdAt: Date;
  updatedAt: Date;
}

const CopilotConversationSchema = new Schema<ICopilotConversation>(
  {
    conversationId: { type: String, required: true, unique: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    factoryId: { type: Schema.Types.ObjectId, ref: 'Factory', required: true },
    title: { type: String, default: 'Factory Operations Session' },
    language: { type: String, enum: ['en', 'hi', 'mr'], default: 'en' },
    messages: { type: Schema.Types.Mixed, default: [] },
  },
  { timestamps: true }
);

CopilotConversationSchema.index({ userId: 1, updatedAt: -1 });

export const CopilotConversation = mongoose.model<ICopilotConversation>(
  'CopilotConversation',
  CopilotConversationSchema
);

export interface IGeneratedReport extends Document {
  reportId: string;
  title: string;
  reportType: string;
  factoryId: Types.ObjectId;
  dateRange: {
    preset: string;
    startDate: Date;
    endDate: Date;
  };
  machineId?: string;
  productionStage?: string;
  summaryMetrics: Record<string, unknown>;
  rows: Array<Record<string, unknown>>;
  notes: string[];
  generatedBy: string;
  createdAt: Date;
}

const GeneratedReportSchema = new Schema<IGeneratedReport>(
  {
    reportId: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true },
    reportType: { type: String, required: true, index: true },
    factoryId: { type: Schema.Types.ObjectId, ref: 'Factory', required: true, index: true },
    dateRange: {
      preset: { type: String, required: true },
      startDate: { type: Date, required: true },
      endDate: { type: Date, required: true },
    },
    machineId: { type: String },
    productionStage: { type: String },
    summaryMetrics: { type: Schema.Types.Mixed, default: {} },
    rows: { type: Schema.Types.Mixed, default: [] },
    notes: { type: [String], default: [] },
    generatedBy: { type: String, required: true },
  },
  { timestamps: true }
);

GeneratedReportSchema.index({ factoryId: 1, createdAt: -1 });

export const GeneratedReport = mongoose.model<IGeneratedReport>(
  'GeneratedReport',
  GeneratedReportSchema
);

export interface INotification extends Document {
  title: string;
  message: string;
  category: string;
  severity: 'info' | 'warning' | 'critical' | 'success';
  relatedMachineId?: string;
  factoryId: Types.ObjectId;
  isRead: boolean;
  createdAt: Date;
}

const NotificationSchema = new Schema<INotification>(
  {
    title: { type: String, required: true },
    message: { type: String, required: true },
    category: { type: String, required: true, index: true },
    severity: {
      type: String,
      enum: ['info', 'warning', 'critical', 'success'],
      default: 'info',
      index: true,
    },
    relatedMachineId: { type: String, uppercase: true },
    factoryId: { type: Schema.Types.ObjectId, ref: 'Factory', required: true, index: true },
    isRead: { type: Boolean, default: false, index: true },
  },
  { timestamps: true }
);

NotificationSchema.index({ factoryId: 1, isRead: 1, createdAt: -1 });

export const Notification = mongoose.model<INotification>('Notification', NotificationSchema);

export interface IAuditLog extends Document {
  userId?: Types.ObjectId;
  userEmail?: string;
  userRole?: string;
  action: string;
  resource: string;
  resourceId: string;
  previousValue?: unknown;
  newValue?: unknown;
  timestamp: Date;
}

const AuditLogSchema = new Schema<IAuditLog>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    userEmail: { type: String },
    userRole: { type: String },
    action: { type: String, required: true, index: true },
    resource: { type: String, required: true, index: true },
    resourceId: { type: String, required: true },
    previousValue: { type: Schema.Types.Mixed },
    newValue: { type: Schema.Types.Mixed },
    timestamp: { type: Date, default: Date.now, index: true },
  },
  { versionKey: false }
);

AuditLogSchema.index({ resource: 1, timestamp: -1 });
AuditLogSchema.index({ userId: 1, timestamp: -1 });

export const AuditLog = mongoose.model<IAuditLog>('AuditLog', AuditLogSchema);
