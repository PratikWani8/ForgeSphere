import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRoles } from '../middleware/auth';
import { Machine } from '../models/Machine';
import { MachineAnomaly } from '../models/MachineAnomaly';
import {
  FailureRiskRecord,
  MachineHealthRecord,
  RULRecord,
} from '../models/IntelligenceRecords';
import { SimulationState } from '../models/OperationsRecords';
import { aiClient } from '../services/aiClient';
import { recordAuditLog } from '../services/auditService';
import { findMachineByIdentifier, resolveFactoryId } from '../services/factorySnapshotService';
import { SIMULATION_MODES, simulationEngine } from '../simulation/simulationEngine';
import { emitFactoryEvent } from '../sockets/socketGateway';
import { ensureSeededFactory } from '../utils/seedData';
import { AppError, sendSuccess } from '../utils/apiResponse';
import { asyncHandler } from '../utils/asyncHandler';
import { buildCustomOrIdFilter, parseBoundedInt, queryString } from '../utils/dbHelpers';

export const simulationRouter = Router();
export const intelligenceRouter = Router();

// --- SIMULATION ---
simulationRouter.use(authenticate);

simulationRouter.get(
  '/status',
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(queryString(req.query.factoryId));
    const state = await SimulationState.findOne({ factoryId }).lean();
    sendSuccess(res, {
      ...state,
      loopIntervalMs: simulationEngine.getLoopIntervalMs(),
      availableModes: SIMULATION_MODES,
    });
  })
);

async function setSimulationLifecycle(
  factoryId: string,
  status: 'running' | 'paused' | 'stopped',
  user: Express.Request['user']
) {
  const state = await SimulationState.findOne({ factoryId });
  if (!state) throw new AppError('Simulation state not initialized', 404, 'NOT_FOUND');
  const prev = state.status;
  state.status = status;
  if (status === 'running' && !state.simulationStartedAt) {
    state.simulationStartedAt = new Date();
  }
  await state.save();

  if (status === 'running') {
    simulationEngine.scheduleLoop(state.speedMultiplier);
    await simulationEngine.runSingleFactoryTick(factoryId, new Date(), true);
  } else {
    simulationEngine.stopLoop();
  }

  emitFactoryEvent(factoryId, 'simulation:status-changed', {
    factoryId,
    previousStatus: prev,
    status,
    speedMultiplier: state.speedMultiplier,
    activeScenarioMode: state.activeScenarioMode,
    machineOverrides: state.machineOverrides,
    tickCount: state.tickCount,
  });

  await recordAuditLog({
    user,
    action: `SIMULATION_${status.toUpperCase()}`,
    resource: 'SimulationState',
    resourceId: factoryId,
    previousValue: { status: prev },
    newValue: { status },
  });

  return state;
}

simulationRouter.post(
  '/start',
  requireRoles('Admin', 'Factory Manager', 'Production Manager', 'Maintenance Engineer'),
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(req.body?.factoryId);
    const state = await setSimulationLifecycle(factoryId, 'running', req.user);
    sendSuccess(res, state);
  })
);

simulationRouter.post(
  '/pause',
  requireRoles('Admin', 'Factory Manager', 'Production Manager', 'Maintenance Engineer'),
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(req.body?.factoryId);
    const state = await setSimulationLifecycle(factoryId, 'paused', req.user);
    sendSuccess(res, state);
  })
);

simulationRouter.post(
  '/resume',
  requireRoles('Admin', 'Factory Manager', 'Production Manager', 'Maintenance Engineer'),
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(req.body?.factoryId);
    const state = await setSimulationLifecycle(factoryId, 'running', req.user);
    sendSuccess(res, state);
  })
);

simulationRouter.post(
  '/stop',
  requireRoles('Admin', 'Factory Manager', 'Production Manager', 'Maintenance Engineer'),
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(req.body?.factoryId);
    const state = await setSimulationLifecycle(factoryId, 'stopped', req.user);
    sendSuccess(res, state);
  })
);

simulationRouter.post(
  '/reset',
  requireRoles('Admin', 'Factory Manager', 'Maintenance Engineer'),
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(req.body?.factoryId);
    simulationEngine.stopLoop();
    await ensureSeededFactory(true);
    const freshFactoryId = await resolveFactoryId();
    await simulationEngine.seedHistoricalSimulationTicks(freshFactoryId, 12);
    const state = await SimulationState.findOne({ factoryId: freshFactoryId });
    if (state && state.status === 'running') {
      simulationEngine.scheduleLoop(state.speedMultiplier);
    }
    emitFactoryEvent(freshFactoryId, 'simulation:status-changed', {
      factoryId: freshFactoryId,
      status: state?.status ?? 'running',
      reset: true,
    });
    await recordAuditLog({
      user: req.user,
      action: 'SIMULATION_RESET',
      resource: 'SimulationState',
      resourceId: factoryId,
    });
    sendSuccess(res, state);
  })
);

const simConfigSchema = z.object({
  factoryId: z.string().optional(),
  speedMultiplier: z.number().min(0.5).max(10).optional(),
  seed: z.number().int().optional(),
  activeScenarioMode: z.enum(SIMULATION_MODES).optional(),
  machineOverride: z
    .object({
      machineId: z.string(),
      mode: z.enum(SIMULATION_MODES).nullable(),
      severity: z.number().min(0.1).max(1.0).default(0.8),
      note: z.string().optional(),
    })
    .optional(),
});

simulationRouter.put(
  '/config',
  requireRoles('Admin', 'Factory Manager', 'Production Manager', 'Maintenance Engineer'),
  asyncHandler(async (req, res) => {
    const body = simConfigSchema.parse(req.body);
    const factoryId = await resolveFactoryId(body.factoryId);
    const state = await SimulationState.findOne({ factoryId });
    if (!state) throw new AppError('Simulation state not found', 404, 'NOT_FOUND');

    if (body.speedMultiplier !== undefined) {
      state.speedMultiplier = body.speedMultiplier;
      if (state.status === 'running') {
        simulationEngine.scheduleLoop(state.speedMultiplier);
      }
    }
    if (body.seed !== undefined) state.seed = body.seed;
    if (body.activeScenarioMode !== undefined) {
      state.activeScenarioMode = body.activeScenarioMode;
    }
    if (body.machineOverride) {
      const mId = body.machineOverride.machineId.toUpperCase();
      if (!state.machineOverrides) state.machineOverrides = {};
      if (body.machineOverride.mode === null || body.machineOverride.mode === 'normal_operation') {
        delete state.machineOverrides[mId];
      } else {
        state.machineOverrides[mId] = {
          mode: body.machineOverride.mode,
          severity: body.machineOverride.severity,
          ticksActive: 0,
          note: body.machineOverride.note,
        };
      }
      state.markModified('machineOverrides');
    }

    await state.save();
    // Run an immediate tick so UI sees injected condition right away when running
    if (state.status === 'running') {
      await simulationEngine.runSingleFactoryTick(factoryId, new Date(), true);
    }

    emitFactoryEvent(factoryId, 'simulation:status-changed', {
      factoryId,
      status: state.status,
      speedMultiplier: state.speedMultiplier,
      activeScenarioMode: state.activeScenarioMode,
      machineOverrides: state.machineOverrides,
      tickCount: state.tickCount,
    });

    await recordAuditLog({
      user: req.user,
      action: 'SIMULATION_CONFIG_UPDATE',
      resource: 'SimulationState',
      resourceId: factoryId,
      newValue: body,
    });

    sendSuccess(res, state);
  })
);

simulationRouter.post(
  '/scenarios',
  requireRoles('Admin', 'Factory Manager', 'Production Manager', 'Maintenance Engineer'),
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        factoryId: z.string().optional(),
        machineId: z.string(),
        mode: z.enum(SIMULATION_MODES),
        severity: z.number().min(0.1).max(1.0).default(0.85),
        advanceTicks: z.number().int().min(1).max(10).default(3),
      })
      .parse(req.body);

    const factoryId = await resolveFactoryId(body.factoryId);
    const state = await SimulationState.findOne({ factoryId });
    if (!state) throw new AppError('Simulation state not found', 404, 'NOT_FOUND');

    const mId = body.machineId.toUpperCase();
    if (!state.machineOverrides) state.machineOverrides = {};
    if (body.mode === 'normal_operation') {
      delete state.machineOverrides[mId];
    } else {
      state.machineOverrides[mId] = {
        mode: body.mode,
        severity: body.severity,
        ticksActive: 0,
      };
    }
    state.markModified('machineOverrides');
    await state.save();

    for (let i = 0; i < body.advanceTicks; i++) {
      await simulationEngine.runSingleFactoryTick(factoryId, new Date(), i === body.advanceTicks - 1);
    }

    const updatedState = await SimulationState.findOne({ factoryId }).lean();
    emitFactoryEvent(factoryId, 'simulation:completed', {
      factoryId,
      machineId: mId,
      mode: body.mode,
      ticksAdvanced: body.advanceTicks,
    });
    sendSuccess(res, updatedState);
  })
);

// --- INTELLIGENCE ---
intelligenceRouter.use(authenticate);

intelligenceRouter.get(
  '/overview',
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(queryString(req.query.factoryId));
    const [machines, activeAnomalies, methods] = await Promise.all([
      Machine.find({ factoryId }).sort({ 'currentHealth.score': 1 }).lean(),
      MachineAnomaly.find({ factoryId, status: { $in: ['active', 'acknowledged'] } })
        .sort({ timestamp: -1 })
        .limit(30)
        .lean(),
      aiClient.getMethods().catch(() => ({ mlModelsTrained: false, methods: [] })),
    ]);

    sendSuccess(res, {
      leaderboard: machines.map((m) => ({
        machineId: m.machineId,
        name: m.name,
        productionStage: m.productionStage,
        status: m.status,
        currentHealth: m.currentHealth,
        baselineConfig: m.baselineConfig,
      })),
      activeAnomalies,
      methods,
    });
  })
);

intelligenceRouter.get(
  '/anomalies',
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(queryString(req.query.factoryId));
    const filter: Record<string, unknown> = { factoryId };
    const machineId = queryString(req.query.machineId);
    const status = queryString(req.query.status);
    const severity = queryString(req.query.severity);
    if (machineId) filter.machineId = machineId.toUpperCase();
    if (status && status !== 'all') filter.status = status;
    if (severity && severity !== 'all') filter.severity = severity;

    const page = parseBoundedInt(req.query.page, 1, 1, 10000);
    const limit = parseBoundedInt(req.query.limit, 30, 1, 100);
    const [total, items] = await Promise.all([
      MachineAnomaly.countDocuments(filter),
      MachineAnomaly.find(filter)
        .sort({ timestamp: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
    ]);

    sendSuccess(res, items, 200, undefined, {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  })
);

intelligenceRouter.patch(
  '/anomalies/:id/status',
  requireRoles('Admin', 'Factory Manager', 'Maintenance Engineer'),
  asyncHandler(async (req, res) => {
    const { status } = z.object({ status: z.enum(['acknowledged', 'resolved']) }).parse(req.body);
    const anomaly = await MachineAnomaly.findOne(
      buildCustomOrIdFilter('anomalyId', String(req.params.id))
    );
    if (!anomaly) throw new AppError('Anomaly not found', 404, 'NOT_FOUND');
    anomaly.status = status;
    if (status === 'resolved') anomaly.resolvedAt = new Date();
    await anomaly.save();
    sendSuccess(res, anomaly);
  })
);

intelligenceRouter.get(
  '/health',
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(queryString(req.query.factoryId));
    const filter: Record<string, unknown> = { factoryId };
    const machineId = queryString(req.query.machineId);
    if (machineId) filter.machineId = machineId.toUpperCase();
    const limit = parseBoundedInt(req.query.limit, 60, 1, 200);
    const records = await MachineHealthRecord.find(filter)
      .sort({ timestamp: -1 })
      .limit(limit)
      .lean();
    sendSuccess(res, records.reverse());
  })
);

intelligenceRouter.get(
  '/failure-risk',
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(queryString(req.query.factoryId));
    const filter: Record<string, unknown> = { factoryId };
    const machineId = queryString(req.query.machineId);
    if (machineId) filter.machineId = machineId.toUpperCase();
    const limit = parseBoundedInt(req.query.limit, 60, 1, 200);
    const records = await FailureRiskRecord.find(filter)
      .sort({ timestamp: -1 })
      .limit(limit)
      .lean();
    sendSuccess(res, records.reverse());
  })
);

intelligenceRouter.get(
  '/rul',
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(queryString(req.query.factoryId));
    const machines = await Machine.find({ factoryId }).sort({ machineId: 1 }).lean();
    const latestRuls = await Promise.all(
      machines.map((m) =>
        RULRecord.findOne({ machineId: m.machineId }).sort({ timestamp: -1 }).lean()
      )
    );
    sendSuccess(res, latestRuls.filter(Boolean));
  })
);

intelligenceRouter.post(
  '/analyze/:machineId',
  requireRoles('Admin', 'Factory Manager', 'Maintenance Engineer', 'Analyst'),
  asyncHandler(async (req, res) => {
    const machine = await findMachineByIdentifier(String(req.params.machineId));
    if (!machine) throw new AppError('Machine not found', 404, 'NOT_FOUND');
    await simulationEngine.evaluateMachineIntelligence(machine, new Date(), true);
    await machine.save();
    sendSuccess(res, {
      machineId: machine.machineId,
      status: machine.status,
      currentHealth: machine.currentHealth,
    });
  })
);
