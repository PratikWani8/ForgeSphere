import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../middleware/auth';
import { Factory } from '../models/Factory';
import { ProductionLine } from '../models/ProductionLine';
import { Machine } from '../models/Machine';
import { Telemetry } from '../models/Telemetry';
import { MachineAnomaly } from '../models/MachineAnomaly';
import {
  FailureRiskRecord,
  MachineHealthRecord,
  RULRecord,
} from '../models/IntelligenceRecords';
import { MaintenanceWorkOrder } from '../models/OperationsRecords';
import { recordAuditLog } from '../services/auditService';
import {
  buildMachineFullDetails,
  findMachineByIdentifier,
  resolveFactoryId,
} from '../services/factorySnapshotService';
import { simulationEngine } from '../simulation/simulationEngine';
import { emitMachineEvent } from '../sockets/socketGateway';
import { AppError, sendSuccess } from '../utils/apiResponse';
import { asyncHandler } from '../utils/asyncHandler';
import { assertValidObjectId, parseBoundedInt, queryString } from '../utils/dbHelpers';

export const factoryRouter = Router();
export const machineRouter = Router();
export const telemetryRouter = Router();

// --- FACTORIES ---
factoryRouter.use(authenticate);

factoryRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const factories = await Factory.find().sort({ createdAt: 1 }).lean();
    sendSuccess(res, factories);
  })
);

factoryRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const idParam = String(req.params.id);
    assertValidObjectId(idParam, 'factory');
    const factory = await Factory.findById(idParam).lean();
    if (!factory) throw new AppError('Factory not found', 404, 'NOT_FOUND');
    const lines = await ProductionLine.find({ factoryId: factory._id }).lean();
    sendSuccess(res, { ...factory, productionLines: lines });
  })
);

const factorySchema = z.object({
  name: z.string().min(2),
  location: z.string().min(2),
  description: z.string().default(''),
  status: z.enum(['operational', 'degraded', 'maintenance', 'offline']).optional(),
  productionCapacity: z.number().positive(),
  configuration: z
    .object({
      shiftHoursPerDay: z.number().min(1).max(24).optional(),
      targetOeePct: z.number().min(1).max(100).optional(),
      electricityRatePerKwh: z.number().positive().optional(),
      currency: z.string().optional(),
      plannedDailyOutput: z.number().positive().optional(),
    })
    .optional(),
});

factoryRouter.post(
  '/',
  requireRoles('Admin', 'Factory Manager'),
  asyncHandler(async (req, res) => {
    const body = factorySchema.parse(req.body);
    const factory = await Factory.create(body);
    await recordAuditLog({
      user: req.user,
      action: 'CREATE',
      resource: 'Factory',
      resourceId: factory._id.toString(),
      newValue: body,
    });
    sendSuccess(res, factory, 201);
  })
);

factoryRouter.put(
  '/:id',
  requireRoles('Admin', 'Factory Manager'),
  asyncHandler(async (req, res) => {
    const idParam = String(req.params.id);
    assertValidObjectId(idParam, 'factory');
    const body = factorySchema.partial().parse(req.body);
    const existing = await Factory.findById(idParam);
    if (!existing) throw new AppError('Factory not found', 404, 'NOT_FOUND');
    const prev = existing.toObject();

    if (body.name) existing.name = body.name;
    if (body.location) existing.location = body.location;
    if (body.description !== undefined) existing.description = body.description;
    if (body.status) existing.status = body.status;
    if (body.productionCapacity) existing.productionCapacity = body.productionCapacity;
    if (body.configuration) {
      existing.configuration = { ...existing.configuration, ...body.configuration };
      existing.markModified('configuration');
    }
    await existing.save();

    await recordAuditLog({
      user: req.user,
      action: 'UPDATE',
      resource: 'Factory',
      resourceId: existing._id.toString(),
      previousValue: prev,
      newValue: existing.toObject(),
    });
    sendSuccess(res, existing);
  })
);

// --- MACHINES ---
machineRouter.use(authenticate);

machineRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter: Record<string, unknown> = {};
    const qFactoryId = queryString(req.query.factoryId);
    if (qFactoryId) {
      assertValidObjectId(qFactoryId, 'factory');
      filter.factoryId = qFactoryId;
    }
    const status = queryString(req.query.status);
    if (status && status !== 'all') filter.status = status;
    const stage = queryString(req.query.stage);
    if (stage && stage !== 'all') filter.productionStage = stage;
    const machines = await Machine.find(filter).sort({ machineId: 1 }).lean();
    sendSuccess(res, machines);
  })
);

machineRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const details = await buildMachineFullDetails(String(req.params.id));
    if (!details) throw new AppError('Machine not found', 404, 'NOT_FOUND');
    sendSuccess(res, details);
  })
);

const createMachineSchema = z.object({
  machineId: z.string().min(3),
  name: z.string().min(2),
  type: z.enum(['cnc', 'hydraulic_press', 'robotic_arm', 'conveyor', 'compressor', 'packaging']),
  factoryId: z.string().optional(),
  productionLineId: z.string().optional(),
  productionStage: z.string().min(2),
  operatingRanges: z.record(
    z.object({ min: z.number(), max: z.number(), nominal: z.number(), unit: z.string().default('') })
  ),
  warningThresholds: z.record(z.object({ min: z.number().optional(), max: z.number().optional() })),
  criticalThresholds: z.record(z.object({ min: z.number().optional(), max: z.number().optional() })),
  configuration: z.object({
    applicableParameters: z.array(z.string()).min(1),
    idealCycleTimeSec: z.number().positive(),
    ratedPowerKw: z.number().positive(),
    idlePowerKw: z.number().positive(),
    capacityPerHour: z.number().positive(),
    downstreamMachineIds: z.array(z.string()).default([]),
    maintenanceIntervalHours: z.number().positive().default(500),
    description: z.string().default(''),
  }),
});

machineRouter.post(
  '/',
  requireRoles('Admin', 'Factory Manager'),
  asyncHandler(async (req, res) => {
    const body = createMachineSchema.parse(req.body);
    const factoryId = await resolveFactoryId(body.factoryId);
    let lineId = body.productionLineId;
    if (!lineId) {
      const line = await ProductionLine.findOne({ factoryId });
      if (!line) throw new AppError('Production line not found', 404, 'NOT_FOUND');
      lineId = line._id.toString();
    }
    const existing = await Machine.findOne({ machineId: body.machineId.toUpperCase() });
    if (existing) throw new AppError('Machine ID already exists', 409, 'MACHINE_EXISTS');

    const created = await Machine.create({
      ...body,
      machineId: body.machineId.toUpperCase(),
      factoryId,
      productionLineId: lineId,
    });
    await recordAuditLog({
      user: req.user,
      action: 'CREATE',
      resource: 'Machine',
      resourceId: created.machineId,
      newValue: created.toObject(),
    });
    sendSuccess(res, created, 201);
  })
);

machineRouter.put(
  '/:id',
  requireRoles('Admin', 'Factory Manager', 'Maintenance Engineer'),
  asyncHandler(async (req, res) => {
    const machine = await findMachineByIdentifier(String(req.params.id));
    if (!machine) throw new AppError('Machine not found', 404, 'NOT_FOUND');
    const prev = machine.toObject();

    const updateSchema = z.object({
      name: z.string().min(2).optional(),
      status: z.enum(['running', 'warning', 'critical', 'maintenance', 'offline']).optional(),
      warningThresholds: z
        .record(z.object({ min: z.number().optional(), max: z.number().optional() }))
        .optional(),
      criticalThresholds: z
        .record(z.object({ min: z.number().optional(), max: z.number().optional() }))
        .optional(),
      configuration: z.record(z.unknown()).optional(),
    });

    const body = updateSchema.parse(req.body);
    if (body.name) machine.name = body.name;
    if (body.status) machine.status = body.status;
    if (body.warningThresholds) {
      machine.warningThresholds = { ...machine.warningThresholds, ...body.warningThresholds };
      machine.markModified('warningThresholds');
    }
    if (body.criticalThresholds) {
      machine.criticalThresholds = { ...machine.criticalThresholds, ...body.criticalThresholds };
      machine.markModified('criticalThresholds');
    }
    if (body.configuration) {
      machine.configuration = { ...machine.configuration, ...body.configuration };
      machine.markModified('configuration');
    }
    await machine.save();

    await recordAuditLog({
      user: req.user,
      action: 'UPDATE',
      resource: 'Machine',
      resourceId: machine.machineId,
      previousValue: prev,
      newValue: machine.toObject(),
    });
    sendSuccess(res, machine);
  })
);

machineRouter.get(
  '/:id/telemetry',
  asyncHandler(async (req, res) => {
    const machine = await findMachineByIdentifier(String(req.params.id));
    if (!machine) throw new AppError('Machine not found', 404, 'NOT_FOUND');
    const limit = parseBoundedInt(req.query.limit, 40, 1, 200);
    const records = await Telemetry.find({ machineId: machine.machineId })
      .sort({ timestamp: -1 })
      .limit(limit)
      .lean();
    sendSuccess(res, records.reverse());
  })
);

machineRouter.get(
  '/:id/health',
  asyncHandler(async (req, res) => {
    const machine = await findMachineByIdentifier(String(req.params.id));
    if (!machine) throw new AppError('Machine not found', 404, 'NOT_FOUND');
    const [healthHistory, riskHistory, rulHistory] = await Promise.all([
      MachineHealthRecord.find({ machineId: machine.machineId }).sort({ timestamp: -1 }).limit(30).lean(),
      FailureRiskRecord.find({ machineId: machine.machineId }).sort({ timestamp: -1 }).limit(30).lean(),
      RULRecord.find({ machineId: machine.machineId }).sort({ timestamp: -1 }).limit(10).lean(),
    ]);
    sendSuccess(res, {
      machineId: machine.machineId,
      currentHealth: machine.currentHealth,
      healthHistory: healthHistory.reverse(),
      riskHistory: riskHistory.reverse(),
      latestRul: rulHistory[0] ?? null,
    });
  })
);

machineRouter.get(
  '/:id/anomalies',
  asyncHandler(async (req, res) => {
    const machine = await findMachineByIdentifier(String(req.params.id));
    if (!machine) throw new AppError('Machine not found', 404, 'NOT_FOUND');
    const status = queryString(req.query.status);
    const filter: Record<string, unknown> = { machineId: machine.machineId };
    if (status && status !== 'all') filter.status = status;
    const anomalies = await MachineAnomaly.find(filter).sort({ timestamp: -1 }).limit(50).lean();
    sendSuccess(res, anomalies);
  })
);

machineRouter.get(
  '/:id/maintenance',
  asyncHandler(async (req, res) => {
    const machine = await findMachineByIdentifier(String(req.params.id));
    if (!machine) throw new AppError('Machine not found', 404, 'NOT_FOUND');
    const workOrders = await MaintenanceWorkOrder.find({ machineId: machine.machineId })
      .sort({ createdAt: -1 })
      .lean();
    sendSuccess(res, {
      machineId: machine.machineId,
      maintenanceHistory: machine.maintenanceHistory,
      workOrders,
    });
  })
);

machineRouter.post(
  '/:id/baselines/:parameter/review',
  requireRoles('Admin', 'Factory Manager', 'Maintenance Engineer'),
  asyncHandler(async (req, res) => {
    const machine = await findMachineByIdentifier(String(req.params.id));
    if (!machine) throw new AppError('Machine not found', 404, 'NOT_FOUND');
    const { decision } = z.object({ decision: z.enum(['approve', 'reject']) }).parse(req.body);
    const param = String(req.params.parameter);

    const proposals = machine.baselineConfig?.pendingProposals ?? [];
    const target = proposals.find((p) => p.parameter === param && p.status === 'pending');
    if (!target) {
      throw new AppError(`No pending baseline proposal found for ${param}`, 404, 'NOT_FOUND');
    }

    target.status = decision === 'approve' ? 'approved' : 'rejected';
    if (decision === 'approve') {
      const prev = machine.baselineConfig.parameters[param] ?? {
        mean: target.currentMean,
        stdDev: target.currentStdDev,
        sampleCount: 0,
      };
      machine.baselineConfig.parameters[param] = {
        mean: target.proposedMean,
        stdDev: target.proposedStdDev,
        sampleCount: target.sampleCount,
        lastAdaptedAt: new Date(),
      };
      machine.baselineConfig.adaptationHistory.unshift({
        parameter: param,
        previousMean: prev.mean,
        newMean: target.proposedMean,
        previousStdDev: prev.stdDev,
        newStdDev: target.proposedStdDev,
        reason: target.reason,
        approvedBy: req.user!.name,
        approvedAt: new Date(),
      });
    }
    machine.markModified('baselineConfig');
    await machine.save();

    await recordAuditLog({
      user: req.user,
      action: `BASELINE_${decision.toUpperCase()}`,
      resource: 'Machine',
      resourceId: machine.machineId,
      newValue: { parameter: param, decision, proposal: target },
    });

    sendSuccess(res, machine.baselineConfig);
  })
);

// --- TELEMETRY ---
telemetryRouter.use(authenticate);

telemetryRouter.get(
  '/latest',
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(queryString(req.query.factoryId));
    const machines = await Machine.find({ factoryId }).sort({ machineId: 1 }).lean();
    sendSuccess(
      res,
      machines.map((m) => ({
        machineId: m.machineId,
        name: m.name,
        status: m.status,
        productionStage: m.productionStage,
        currentHealth: m.currentHealth,
        telemetry: m.currentTelemetry,
      }))
    );
  })
);

telemetryRouter.get(
  '/history',
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(queryString(req.query.factoryId));
    const machineId = queryString(req.query.machineId);
    const page = parseBoundedInt(req.query.page, 1, 1, 10000);
    const limit = parseBoundedInt(req.query.limit, 50, 1, 200);

    const filter: Record<string, unknown> = { factoryId };
    if (machineId) filter.machineId = machineId.toUpperCase();

    const [total, rows] = await Promise.all([
      Telemetry.countDocuments(filter),
      Telemetry.find(filter)
        .sort({ timestamp: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);

    sendSuccess(res, rows.reverse(), 200, undefined, {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  })
);

const ingestSchema = z.object({
  machineId: z.string().min(2),
  temperature: z.number().optional(),
  vibration: z.number().optional(),
  pressure: z.number().optional(),
  speed: z.number().optional(),
  torque: z.number().optional(),
  force: z.number().optional(),
  load: z.number().optional(),
  airflow: z.number().optional(),
  positioningAccuracy: z.number().optional(),
  throughput: z.number().optional(),
  cycleTime: z.number().optional(),
  errorCount: z.number().optional(),
  powerConsumption: z.number().nonnegative(),
  operatingHours: z.number().nonnegative().optional(),
  productionCount: z.number().nonnegative().default(0),
  source: z.enum(['simulated', 'gateway']).default('gateway'),
});

telemetryRouter.post(
  '/ingest',
  requireRoles('Admin', 'Factory Manager', 'Maintenance Engineer'),
  asyncHandler(async (req, res) => {
    const body = ingestSchema.parse(req.body);
    const machine = await findMachineByIdentifier(body.machineId);
    if (!machine) throw new AppError('Machine not found', 404, 'NOT_FOUND');

    const timestamp = new Date();
    const doc = await Telemetry.create({
      ...body,
      machineId: machine.machineId,
      factoryId: machine.factoryId,
      operatingHours: body.operatingHours ?? machine.configuration.operatingHours,
      operatingState: machine.status,
      timestamp,
    });

    machine.currentTelemetry = doc.toObject() as unknown as Record<string, unknown>;
    machine.markModified('currentTelemetry');
    await simulationEngine.evaluateMachineIntelligence(machine, timestamp, true);
    await machine.save();

    emitMachineEvent(machine.factoryId.toString(), machine.machineId, 'telemetry:updated', {
      machineId: machine.machineId,
      status: machine.status,
      telemetry: machine.currentTelemetry,
      health: machine.currentHealth,
    });

    sendSuccess(res, doc, 201);
  })
);
