import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../middleware/auth';
import { Factory } from '../models/Factory';
import { Machine } from '../models/Machine';
import {
  EnergyRecord,
  ProductionOrder,
  ProductionRecord,
} from '../models/ProductionRecords';
import { MaintenanceWorkOrder } from '../models/OperationsRecords';
import { aiClient } from '../services/aiClient';
import { recordAuditLog } from '../services/auditService';
import {
  computeEnergyMetricsForFactory,
  computeProductionMetricsForFactory,
  resolveFactoryId,
} from '../services/factorySnapshotService';
import { AppError, sendSuccess } from '../utils/apiResponse';
import { asyncHandler } from '../utils/asyncHandler';
import { parseBoundedInt, queryString } from '../utils/dbHelpers';

export const productionRouter = Router();
export const energyRouter = Router();

// --- PRODUCTION ---
productionRouter.use(authenticate);

productionRouter.get(
  '/overview',
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(queryString(req.query.factoryId));
    const metrics = await computeProductionMetricsForFactory(factoryId);
    sendSuccess(res, metrics);
  })
);

productionRouter.get(
  '/metrics',
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(queryString(req.query.factoryId));
    const filter: Record<string, unknown> = { factoryId };
    const machineId = queryString(req.query.machineId);
    if (machineId) filter.machineId = machineId.toUpperCase();
    const limit = parseBoundedInt(req.query.limit, 60, 1, 200);
    const records = await ProductionRecord.find(filter).sort({ timestamp: -1 }).limit(limit).lean();
    sendSuccess(res, records.reverse());
  })
);

productionRouter.get(
  '/orders',
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(queryString(req.query.factoryId));
    const filter: Record<string, unknown> = { factoryId };
    const status = queryString(req.query.status);
    if (status && status !== 'all') filter.status = status;
    const orders = await ProductionOrder.find(filter).sort({ priority: -1, dueDate: 1 }).lean();
    sendSuccess(res, orders);
  })
);

const createOrderSchema = z.object({
  factoryId: z.string().optional(),
  productType: z.string().min(3),
  quantity: z.number().int().positive(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  dueHoursFromNow: z.number().positive().default(16),
});

productionRouter.post(
  '/orders',
  requireRoles('Admin', 'Factory Manager', 'Production Manager'),
  asyncHandler(async (req, res) => {
    const body = createOrderSchema.parse(req.body);
    const factoryId = await resolveFactoryId(body.factoryId);
    const now = Date.now();
    const order = await ProductionOrder.create({
      orderId: `ORD-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
      factoryId,
      productType: body.productType,
      quantity: body.quantity,
      completedQuantity: 0,
      goodQuantity: 0,
      rejectedQuantity: 0,
      priority: body.priority,
      startDate: new Date(now),
      dueDate: new Date(now + body.dueHoursFromNow * 3600 * 1000),
      status: 'planned',
    });
    await recordAuditLog({
      user: req.user,
      action: 'CREATE_ORDER',
      resource: 'ProductionOrder',
      resourceId: order.orderId,
      newValue: order.toObject(),
    });
    sendSuccess(res, order, 201);
  })
);

productionRouter.get(
  '/bottlenecks',
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(req.query.factoryId as string | undefined);
    const metrics = await computeProductionMetricsForFactory(factoryId);
    sendSuccess(res, {
      oee: metrics.oee,
      primaryBottleneck: metrics.primaryBottleneck,
      bottlenecks: metrics.bottlenecks,
      affectedStages: metrics.affectedStages,
    });
  })
);

productionRouter.post(
  '/optimize',
  requireRoles('Admin', 'Factory Manager', 'Production Manager', 'Analyst'),
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(req.body?.factoryId);
    const [factory, orders, machines, activeMaint] = await Promise.all([
      Factory.findById(factoryId).lean(),
      ProductionOrder.find({
        factoryId,
        status: { $in: ['planned', 'in_progress', 'delayed'] },
      }).lean(),
      Machine.find({ factoryId }).lean(),
      MaintenanceWorkOrder.find({
        factoryId,
        status: { $in: ['Approved', 'Scheduled', 'In Progress'] },
      }).lean(),
    ]);

    const priorityMap: Record<string, number> = { low: 1, medium: 2, high: 4, urgent: 6 };
    const maintByMachine = new Map<string, number>();
    for (const wo of activeMaint) {
      maintByMachine.set(
        wo.machineId,
        (maintByMachine.get(wo.machineId) ?? 0) + (wo.estimatedDurationMinutes || 60) / 60
      );
    }

    const now = Date.now();
    const optPayload = {
      orders: orders.map((o) => ({
        orderId: o.orderId,
        productType: o.productType,
        remainingQuantity: Math.max(1, o.quantity - o.completedQuantity),
        priorityWeight: priorityMap[o.priority] ?? 2,
        dueHours: Math.max(1, (new Date(o.dueDate).getTime() - now) / 3600000),
      })),
      machines: machines.map((m) => ({
        machineId: m.machineId,
        productionStage: m.productionStage,
        status: m.status,
        capacityPerHour: m.configuration.capacityPerHour,
        healthScore: m.currentHealth?.score ?? 85,
        hasMaintenanceConflict: maintByMachine.has(m.machineId),
        maintenanceWindowHours: maintByMachine.get(m.machineId) ?? 0,
      })),
      shiftHours: factory?.configuration?.shiftHoursPerDay ?? 16,
    };

    try {
      const optimized = await aiClient.optimizeProduction<typeof optPayload, Record<string, unknown>>(
        optPayload
      );
      await recordAuditLog({
        user: req.user,
        action: 'OPTIMIZE_PRODUCTION',
        resource: 'ProductionOrder',
        resourceId: factoryId,
        newValue: { orderCount: orders.length },
      });
      sendSuccess(res, optimized);
    } catch {
      throw new AppError(
        'Production optimization service (OR-Tools) is currently unavailable',
        503,
        'AI_SERVICE_UNAVAILABLE'
      );
    }
  })
);

// --- ENERGY ---
energyRouter.use(authenticate);

energyRouter.get(
  '/overview',
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(queryString(req.query.factoryId));
    const data = await computeEnergyMetricsForFactory(factoryId);
    sendSuccess(res, data);
  })
);

energyRouter.get(
  '/consumption',
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(queryString(req.query.factoryId));
    const limit = parseBoundedInt(req.query.limit, 60, 1, 200);
    const records = await EnergyRecord.find({ factoryId }).sort({ timestamp: -1 }).limit(limit).lean();
    sendSuccess(res, records.reverse());
  })
);

energyRouter.get(
  '/machine/:machineId',
  asyncHandler(async (req, res) => {
    const machineId = String(req.params.machineId).toUpperCase();
    const records = await EnergyRecord.find({ machineId }).sort({ timestamp: -1 }).limit(60).lean();
    if (!records.length) {
      sendSuccess(res, { machineId, totalEnergyKwh: 0, records: [] });
      return;
    }
    const totalEnergy = records.reduce((s, r) => s + r.energyConsumed, 0);
    const totalIdle = records.reduce((s, r) => s + r.idleEnergy, 0);
    const totalGood = records.reduce((s, r) => s + r.goodCount, 0);
    sendSuccess(res, {
      machineId,
      totalEnergyKwh: Math.round(totalEnergy * 1000) / 1000,
      idleEnergyKwh: Math.round(totalIdle * 1000) / 1000,
      energyPerUnitKwh: totalGood > 0 ? Math.round((totalEnergy / totalGood) * 10000) / 10000 : null,
      records: records.reverse(),
    });
  })
);

energyRouter.get(
  '/forecast',
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(queryString(req.query.factoryId));
    const data = (await computeEnergyMetricsForFactory(factoryId)) as Record<string, unknown>;
    sendSuccess(res, {
      forecast: data.forecast ?? [],
      forecastAssumptions: data.forecastAssumptions ?? [],
      forecastLimitations: data.forecastLimitations ?? '',
    });
  })
);

energyRouter.get(
  '/recommendations',
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(queryString(req.query.factoryId));
    const data = (await computeEnergyMetricsForFactory(factoryId)) as Record<string, unknown>;
    sendSuccess(res, {
      opportunities: data.opportunities ?? [],
      machineBreakdown: data.machineBreakdown ?? [],
    });
  })
);
