import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../middleware/auth';
import { Factory } from '../models/Factory';
import { Machine } from '../models/Machine';
import {
  MaintenanceWorkOrder,
  Notification,
  Recommendation,
  RecommendationStatus,
  SimulationScenario,
  WorkOrderStatus,
} from '../models/OperationsRecords';
import { aiClient } from '../services/aiClient';
import { recordAuditLog } from '../services/auditService';
import { resolveFactoryId } from '../services/factorySnapshotService';
import { emitFactoryEvent } from '../sockets/socketGateway';
import { AppError, sendSuccess } from '../utils/apiResponse';
import { asyncHandler } from '../utils/asyncHandler';

export const recommendationRouter = Router();
export const scenarioRouter = Router();
export const maintenanceRouter = Router();

// --- RECOMMENDATIONS ---
recommendationRouter.use(authenticate);

recommendationRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(req.query.factoryId as string | undefined);
    const filter: Record<string, unknown> = { factoryId };
    if (req.query.status && req.query.status !== 'all') filter.status = req.query.status;
    if (req.query.category && req.query.category !== 'all') filter.category = req.query.category;
    if (req.query.machineId) filter.machineId = String(req.query.machineId).toUpperCase();

    const items = await Recommendation.find(filter).sort({ createdAt: -1 }).limit(100).lean();
    sendSuccess(res, items);
  })
);

recommendationRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const idParam = String(req.params.id);
    const rec = await Recommendation.findOne({
      $or: [
        { recommendationId: idParam },
        { _id: idParam.match(/^[0-9a-fA-F]{24}$/) ? idParam : null },
      ],
    }).lean();
    if (!rec) throw new AppError('Recommendation not found', 404, 'NOT_FOUND');
    sendSuccess(res, rec);
  })
);

const createRecSchema = z.object({
  factoryId: z.string().optional(),
  title: z.string().min(4),
  category: z.enum([
    'Predictive maintenance',
    'Production optimization',
    'Energy optimization',
    'Machine safety',
    'Operational efficiency',
  ]),
  priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
  machineId: z.string().optional(),
  productionStage: z.string().optional(),
  evidence: z.record(z.unknown()),
  explanation: z.string().min(5),
  suggestedAction: z.string().min(5),
  expectedImpact: z.string().min(3),
});

recommendationRouter.post(
  '/',
  requireRoles('Admin', 'Factory Manager', 'Maintenance Engineer', 'Production Manager'),
  asyncHandler(async (req, res) => {
    const body = createRecSchema.parse(req.body);
    const factoryId = await resolveFactoryId(body.factoryId);
    const rec = await Recommendation.create({
      ...body,
      recommendationId: `REC-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
      factoryId,
      machineId: body.machineId?.toUpperCase(),
      status: 'Pending',
      statusHistory: [
        {
          status: 'Pending',
          changedBy: req.user!.name,
          note: 'Created recommendation',
          changedAt: new Date(),
        },
      ],
    });
    emitFactoryEvent(factoryId, 'recommendation:created', rec.toObject());
    await recordAuditLog({
      user: req.user,
      action: 'CREATE_RECOMMENDATION',
      resource: 'Recommendation',
      resourceId: rec.recommendationId,
      newValue: rec.toObject(),
    });
    sendSuccess(res, rec, 201);
  })
);

recommendationRouter.patch(
  '/:id/status',
  requireRoles('Admin', 'Factory Manager', 'Maintenance Engineer', 'Production Manager'),
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        status: z.enum(['Pending', 'Approved', 'Rejected', 'In Progress', 'Completed']),
        assignedTo: z.string().optional(),
        note: z.string().optional(),
        createWorkOrder: z.boolean().optional(),
        scheduledDate: z.string().optional(),
      })
      .parse(req.body);

    const idParam = String(req.params.id);
    const rec = await Recommendation.findOne({
      $or: [
        { recommendationId: idParam },
        { _id: idParam.match(/^[0-9a-fA-F]{24}$/) ? idParam : null },
      ],
    });
    if (!rec) throw new AppError('Recommendation not found', 404, 'NOT_FOUND');

    const prevStatus = rec.status;
    rec.status = body.status as RecommendationStatus;
    if (body.assignedTo) rec.assignedTo = body.assignedTo;
    rec.statusHistory.push({
      status: rec.status,
      changedBy: req.user!.name,
      note: body.note ?? `Transitioned from ${prevStatus} to ${rec.status}`,
      changedAt: new Date(),
    });

    // Optional automatic linked work order creation upon recommendation approval
    if (body.status === 'Approved' && body.createWorkOrder && rec.machineId && !rec.linkedWorkOrderId) {
      const machine = await Machine.findOne({ machineId: rec.machineId }).lean();
      const wo = await MaintenanceWorkOrder.create({
        workOrderId: `WO-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`,
        machineId: rec.machineId,
        machineName: machine?.name ?? rec.machineId,
        factoryId: rec.factoryId,
        maintenanceType: rec.category === 'Machine safety' ? 'corrective' : 'predictive',
        priority: rec.priority,
        description: rec.title,
        recommendedAction: rec.suggestedAction,
        assignedTechnician: body.assignedTo || 'Vikram Patel (Maintenance Engineer)',
        scheduledDate: body.scheduledDate ? new Date(body.scheduledDate) : new Date(Date.now() + 2 * 3600 * 1000),
        estimatedDurationMinutes: 90,
        status: 'Approved',
        linkedRecommendationId: rec.recommendationId,
        statusHistory: [
          {
            status: 'Approved',
            changedBy: req.user!.name,
            note: `Created from approved recommendation ${rec.recommendationId}`,
            changedAt: new Date(),
          },
        ],
        createdBy: req.user!.email,
      });
      rec.linkedWorkOrderId = wo.workOrderId;
      emitFactoryEvent(rec.factoryId.toString(), 'maintenance:updated', wo.toObject());
    }

    await rec.save();
    emitFactoryEvent(rec.factoryId.toString(), 'recommendation:updated', rec.toObject());
    await recordAuditLog({
      user: req.user,
      action: 'RECOMMENDATION_STATUS_CHANGE',
      resource: 'Recommendation',
      resourceId: rec.recommendationId,
      previousValue: { status: prevStatus },
      newValue: { status: rec.status, linkedWorkOrderId: rec.linkedWorkOrderId },
    });
    sendSuccess(res, rec);
  })
);

// --- WHAT-IF SCENARIOS ---
scenarioRouter.use(authenticate);

scenarioRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(req.query.factoryId as string | undefined);
    const scenarios = await SimulationScenario.find({ factoryId })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    sendSuccess(res, scenarios);
  })
);

scenarioRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const idParam = String(req.params.id);
    const scenario = await SimulationScenario.findOne({
      $or: [
        { scenarioId: idParam },
        { _id: idParam.match(/^[0-9a-fA-F]{24}$/) ? idParam : null },
      ],
    }).lean();
    if (!scenario) throw new AppError('Scenario not found', 404, 'NOT_FOUND');
    sendSuccess(res, scenario);
  })
);

const scenarioConfigSchema = z.object({
  factoryId: z.string().optional(),
  scenarioName: z.string().min(3),
  scenarioType: z.enum([
    'cnc_failure',
    'hydraulic_press_degradation',
    'increased_demand',
    'reduced_demand',
    'scheduled_maintenance',
    'energy_price_increase',
    'conveyor_slowdown',
    'robotic_assembly_delay',
    'multiple_machine_failures',
    'production_bottleneck',
  ]),
  affectedMachineId: z.string().optional(),
  secondaryMachineIds: z.array(z.string()).default([]),
  durationHours: z.number().positive().max(168).default(8),
  severity: z.number().min(0.1).max(1.0).default(0.8),
  demandMultiplier: z.number().min(0.2).max(3.0).default(1.0),
  machineAvailabilityPct: z.number().min(0).max(100).default(100),
  maintenanceDurationHours: z.number().min(0).max(48).default(2),
  electricityRatePerKwh: z.number().positive().optional(),
  seed: z.number().int().default(42),
  autoRun: z.boolean().default(true),
});

async function executeIsolatedScenario(scenarioDoc: InstanceType<typeof SimulationScenario>) {
  const [factory, machines] = await Promise.all([
    Factory.findById(scenarioDoc.factoryId).lean(),
    Machine.find({ factoryId: scenarioDoc.factoryId }).sort({ machineId: 1 }).lean(),
  ]);

  const snapshot = machines.map((m) => ({
    machineId: m.machineId,
    name: m.name,
    productionStage: m.productionStage,
    status: m.status,
    capacityPerHour: m.configuration.capacityPerHour,
    idealCycleTimeSec: m.configuration.idealCycleTimeSec,
    ratedPowerKw: m.configuration.ratedPowerKw,
    idlePowerKw: m.configuration.idlePowerKw,
    healthScore: m.currentHealth?.score ?? 90,
  }));

  const cfg = scenarioDoc.inputConfiguration as Record<string, unknown>;
  const results = await aiClient.simulateScenario<Record<string, unknown>, Record<string, unknown>>({
    scenarioType: scenarioDoc.scenarioType,
    affectedMachineId: cfg.affectedMachineId,
    secondaryMachineIds: cfg.secondaryMachineIds ?? [],
    durationHours: cfg.durationHours ?? 8,
    severity: cfg.severity ?? 0.8,
    demandMultiplier: cfg.demandMultiplier ?? 1.0,
    machineAvailabilityPct: cfg.machineAvailabilityPct ?? 100,
    maintenanceDurationHours: cfg.maintenanceDurationHours ?? 2,
    electricityRatePerKwh:
      cfg.electricityRatePerKwh ?? factory?.configuration?.electricityRatePerKwh ?? 0.14,
    seed: scenarioDoc.seed,
    machines: snapshot,
    baselineDemandUnitsPerHour: Math.round((factory?.configuration?.plannedDailyOutput ?? 1440) / (factory?.configuration?.shiftHoursPerDay ?? 16)),
  });

  scenarioDoc.initialSnapshot = { capturedAt: new Date().toISOString(), machines: snapshot };
  scenarioDoc.results = results;
  scenarioDoc.assumptions = (results.assumptions as string[]) ?? [];
  scenarioDoc.status = 'completed';
  await scenarioDoc.save();
  return scenarioDoc;
}

scenarioRouter.post(
  '/',
  requireRoles('Admin', 'Factory Manager', 'Production Manager', 'Maintenance Engineer', 'Analyst'),
  asyncHandler(async (req, res) => {
    const body = scenarioConfigSchema.parse(req.body);
    const factoryId = await resolveFactoryId(body.factoryId);
    const doc = await SimulationScenario.create({
      scenarioId: `SCN-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
      scenarioName: body.scenarioName,
      scenarioType: body.scenarioType,
      factoryId,
      inputConfiguration: {
        affectedMachineId: body.affectedMachineId?.toUpperCase(),
        secondaryMachineIds: body.secondaryMachineIds.map((s) => s.toUpperCase()),
        durationHours: body.durationHours,
        severity: body.severity,
        demandMultiplier: body.demandMultiplier,
        machineAvailabilityPct: body.machineAvailabilityPct,
        maintenanceDurationHours: body.maintenanceDurationHours,
        electricityRatePerKwh: body.electricityRatePerKwh,
      },
      seed: body.seed,
      status: 'configured',
      createdBy: req.user!.email,
    });

    if (body.autoRun) {
      await executeIsolatedScenario(doc);
    }

    await recordAuditLog({
      user: req.user,
      action: 'CREATE_SCENARIO',
      resource: 'SimulationScenario',
      resourceId: doc.scenarioId,
      newValue: { scenarioType: doc.scenarioType, seed: doc.seed },
    });
    sendSuccess(res, doc, 201);
  })
);

scenarioRouter.post(
  '/:id/run',
  requireRoles('Admin', 'Factory Manager', 'Production Manager', 'Maintenance Engineer', 'Analyst'),
  asyncHandler(async (req, res) => {
    const idParam = String(req.params.id);
    const doc = await SimulationScenario.findOne({
      $or: [
        { scenarioId: idParam },
        { _id: idParam.match(/^[0-9a-fA-F]{24}$/) ? idParam : null },
      ],
    });
    if (!doc) throw new AppError('Scenario not found', 404, 'NOT_FOUND');
    await executeIsolatedScenario(doc);
    sendSuccess(res, doc);
  })
);

scenarioRouter.get(
  '/:id/results',
  asyncHandler(async (req, res) => {
    const idParam = String(req.params.id);
    const doc = await SimulationScenario.findOne({
      $or: [
        { scenarioId: idParam },
        { _id: idParam.match(/^[0-9a-fA-F]{24}$/) ? idParam : null },
      ],
    }).lean();
    if (!doc) throw new AppError('Scenario not found', 404, 'NOT_FOUND');
    sendSuccess(res, {
      scenarioId: doc.scenarioId,
      scenarioName: doc.scenarioName,
      scenarioType: doc.scenarioType,
      status: doc.status,
      results: doc.results,
      assumptions: doc.assumptions,
    });
  })
);

scenarioRouter.delete(
  '/:id',
  requireRoles('Admin', 'Factory Manager', 'Production Manager', 'Analyst'),
  asyncHandler(async (req, res) => {
    const idParam = String(req.params.id);
    const deleted = await SimulationScenario.findOneAndDelete({
      $or: [
        { scenarioId: idParam },
        { _id: idParam.match(/^[0-9a-fA-F]{24}$/) ? idParam : null },
      ],
    });
    if (!deleted) throw new AppError('Scenario not found', 404, 'NOT_FOUND');
    sendSuccess(res, { deleted: true, scenarioId: deleted.scenarioId });
  })
);

// --- MAINTENANCE ---
maintenanceRouter.use(authenticate);

maintenanceRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(req.query.factoryId as string | undefined);
    const filter: Record<string, unknown> = { factoryId };
    if (req.query.status && req.query.status !== 'all') filter.status = req.query.status;
    if (req.query.machineId) filter.machineId = String(req.query.machineId).toUpperCase();
    const orders = await MaintenanceWorkOrder.find(filter).sort({ createdAt: -1 }).limit(100).lean();
    sendSuccess(res, orders);
  })
);

maintenanceRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const idParam = String(req.params.id);
    const wo = await MaintenanceWorkOrder.findOne({
      $or: [
        { workOrderId: idParam },
        { _id: idParam.match(/^[0-9a-fA-F]{24}$/) ? idParam : null },
      ],
    }).lean();
    if (!wo) throw new AppError('Work order not found', 404, 'NOT_FOUND');
    sendSuccess(res, wo);
  })
);

const createWoSchema = z.object({
  factoryId: z.string().optional(),
  machineId: z.string().min(2),
  maintenanceType: z.enum(['preventive', 'predictive', 'corrective', 'inspection']),
  priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
  description: z.string().min(4),
  recommendedAction: z.string().default(''),
  assignedTechnician: z.string().default('Vikram Patel (Maintenance Engineer)'),
  scheduledDate: z.string(),
  estimatedDurationMinutes: z.number().int().min(10).max(1440).default(90),
  linkedRecommendationId: z.string().optional(),
});

maintenanceRouter.post(
  '/',
  requireRoles('Admin', 'Factory Manager', 'Maintenance Engineer', 'Production Manager'),
  asyncHandler(async (req, res) => {
    const body = createWoSchema.parse(req.body);
    const machine = await Machine.findOne({ machineId: body.machineId.toUpperCase() });
    if (!machine) throw new AppError('Machine not found', 404, 'NOT_FOUND');
    const factoryId = machine.factoryId.toString();

    const wo = await MaintenanceWorkOrder.create({
      workOrderId: `WO-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`,
      machineId: machine.machineId,
      machineName: machine.name,
      factoryId: machine.factoryId,
      maintenanceType: body.maintenanceType,
      priority: body.priority,
      description: body.description,
      recommendedAction: body.recommendedAction,
      assignedTechnician: body.assignedTechnician,
      scheduledDate: new Date(body.scheduledDate),
      estimatedDurationMinutes: body.estimatedDurationMinutes,
      status: 'Pending',
      linkedRecommendationId: body.linkedRecommendationId,
      statusHistory: [
        {
          status: 'Pending',
          changedBy: req.user!.name,
          note: 'Work order created',
          changedAt: new Date(),
        },
      ],
      createdBy: req.user!.email,
    });

    if (body.linkedRecommendationId) {
      await Recommendation.findOneAndUpdate(
        { recommendationId: body.linkedRecommendationId },
        { linkedWorkOrderId: wo.workOrderId }
      );
    }

    emitFactoryEvent(factoryId, 'maintenance:updated', wo.toObject());
    await recordAuditLog({
      user: req.user,
      action: 'CREATE_WORK_ORDER',
      resource: 'MaintenanceWorkOrder',
      resourceId: wo.workOrderId,
      newValue: wo.toObject(),
    });
    sendSuccess(res, wo, 201);
  })
);

maintenanceRouter.put(
  '/:id',
  requireRoles('Admin', 'Factory Manager', 'Maintenance Engineer'),
  asyncHandler(async (req, res) => {
    const idParam = String(req.params.id);
    const wo = await MaintenanceWorkOrder.findOne({
      $or: [
        { workOrderId: idParam },
        { _id: idParam.match(/^[0-9a-fA-F]{24}$/) ? idParam : null },
      ],
    });
    if (!wo) throw new AppError('Work order not found', 404, 'NOT_FOUND');

    const body = z
      .object({
        assignedTechnician: z.string().optional(),
        scheduledDate: z.string().optional(),
        priority: z.enum(['low', 'medium', 'high', 'critical']).optional(),
        estimatedDurationMinutes: z.number().int().min(10).optional(),
        description: z.string().optional(),
      })
      .parse(req.body);

    if (body.assignedTechnician) wo.assignedTechnician = body.assignedTechnician;
    if (body.scheduledDate) wo.scheduledDate = new Date(body.scheduledDate);
    if (body.priority) wo.priority = body.priority;
    if (body.estimatedDurationMinutes) wo.estimatedDurationMinutes = body.estimatedDurationMinutes;
    if (body.description) wo.description = body.description;
    await wo.save();

    emitFactoryEvent(wo.factoryId.toString(), 'maintenance:updated', wo.toObject());
    sendSuccess(res, wo);
  })
);

const ALLOWED_WO_TRANSITIONS: Record<WorkOrderStatus, WorkOrderStatus[]> = {
  Pending: ['Approved', 'Scheduled', 'Rejected', 'Cancelled'],
  Approved: ['Scheduled', 'In Progress', 'Cancelled'],
  Scheduled: ['In Progress', 'Cancelled'],
  'In Progress': ['Completed', 'Cancelled'],
  Completed: [],
  Rejected: [],
  Cancelled: [],
};

maintenanceRouter.patch(
  '/:id/status',
  requireRoles('Admin', 'Factory Manager', 'Maintenance Engineer'),
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        status: z.enum([
          'Pending',
          'Approved',
          'Scheduled',
          'In Progress',
          'Completed',
          'Rejected',
          'Cancelled',
        ]),
        completionNotes: z.string().optional(),
        assignedTechnician: z.string().optional(),
        scheduledDate: z.string().optional(),
        maintenanceResetApplied: z.boolean().default(false),
      })
      .parse(req.body);

    const idParam = String(req.params.id);
    const wo = await MaintenanceWorkOrder.findOne({
      $or: [
        { workOrderId: idParam },
        { _id: idParam.match(/^[0-9a-fA-F]{24}$/) ? idParam : null },
      ],
    });
    if (!wo) throw new AppError('Work order not found', 404, 'NOT_FOUND');

    const prevStatus = wo.status;
    if (
      prevStatus !== body.status &&
      !ALLOWED_WO_TRANSITIONS[prevStatus].includes(body.status as WorkOrderStatus)
    ) {
      throw new AppError(
        `Invalid work order transition from ${prevStatus} to ${body.status}`,
        400,
        'INVALID_STATUS_TRANSITION'
      );
    }

    wo.status = body.status as WorkOrderStatus;
    if (body.assignedTechnician) wo.assignedTechnician = body.assignedTechnician;
    if (body.scheduledDate) wo.scheduledDate = new Date(body.scheduledDate);
    if (body.completionNotes) wo.completionNotes = body.completionNotes;
    wo.statusHistory.push({
      status: wo.status,
      changedBy: req.user!.name,
      note: body.completionNotes ?? `Status updated to ${wo.status}`,
      changedAt: new Date(),
    });

    const machine = await Machine.findOne({ machineId: wo.machineId });

    // If entering maintenance execution, reflect maintenance mode on machine
    if (body.status === 'In Progress' && machine) {
      machine.status = 'maintenance';
      await machine.save();
    }

    // Upon completion: record history and update maintenance timestamp.
    // IMPORTANT: Never automatically force health score to 100!
    // Require subsequent telemetry and optional documented maintenance-reset procedure to clear fault simulation override.
    if (body.status === 'Completed' && machine) {
      wo.maintenanceResetApplied = body.maintenanceResetApplied;
      machine.maintenanceHistory.unshift({
        workOrderId: wo.workOrderId,
        maintenanceType: wo.maintenanceType,
        completedAt: new Date(),
        performedBy: wo.assignedTechnician,
        notes: body.completionNotes || 'Completed work order inspection and service.',
        durationMinutes: wo.estimatedDurationMinutes,
      });
      machine.configuration.lastMaintenanceAt = new Date();
      machine.status = 'running';
      machine.markModified('configuration');
      await machine.save();

      if (body.maintenanceResetApplied) {
        const { SimulationState } = await import('../models/OperationsRecords');
        const simState = await SimulationState.findOne({ factoryId: machine.factoryId });
        if (simState?.machineOverrides?.[machine.machineId]) {
          delete simState.machineOverrides[machine.machineId];
          simState.markModified('machineOverrides');
          await simState.save();
        }
      }

      if (wo.linkedRecommendationId) {
        const rec = await Recommendation.findOne({ recommendationId: wo.linkedRecommendationId });
        if (rec) {
          rec.status = 'Completed';
          rec.statusHistory.push({
            status: 'Completed',
            changedBy: req.user!.name,
            note: `Completed via work order ${wo.workOrderId}`,
            changedAt: new Date(),
          });
          await rec.save();
          emitFactoryEvent(wo.factoryId.toString(), 'recommendation:updated', rec.toObject());
        }
      }

      const notif = await Notification.create({
        title: `${wo.machineId} Maintenance Completed`,
        message: `${wo.workOrderId} completed by ${wo.assignedTechnician}. Awaiting fresh telemetry cycles to verify post-service health recovery.`,
        category: 'maintenance',
        severity: 'success',
        relatedMachineId: wo.machineId,
        factoryId: wo.factoryId,
      });
      emitFactoryEvent(wo.factoryId.toString(), 'notification:created', notif.toObject());
    }

    await wo.save();
    emitFactoryEvent(wo.factoryId.toString(), 'maintenance:updated', wo.toObject());
    await recordAuditLog({
      user: req.user,
      action: 'WORK_ORDER_STATUS_CHANGE',
      resource: 'MaintenanceWorkOrder',
      resourceId: wo.workOrderId,
      previousValue: { status: prevStatus },
      newValue: { status: wo.status, maintenanceResetApplied: wo.maintenanceResetApplied },
    });
    sendSuccess(res, wo);
  })
);
