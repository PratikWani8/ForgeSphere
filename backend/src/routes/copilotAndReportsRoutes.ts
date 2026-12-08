import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env';
import { authenticate, requireRoles, verifyAiServiceSecret } from '../middleware/auth';
import { Factory } from '../models/Factory';
import { Machine } from '../models/Machine';
import { MachineAnomaly } from '../models/MachineAnomaly';
import { FailureRiskRecord, MachineHealthRecord, RULRecord } from '../models/IntelligenceRecords';
import {
  CopilotConversation,
  GeneratedReport,
  MaintenanceWorkOrder,
  Notification,
  Recommendation,
  SimulationScenario,
} from '../models/OperationsRecords';
import { Telemetry } from '../models/Telemetry';
import { aiClient } from '../services/aiClient';
import { recordAuditLog } from '../services/auditService';
import {
  buildDashboardOverview,
  buildMachineFullDetails,
  computeEnergyMetricsForFactory,
  computeProductionMetricsForFactory,
  resolveFactoryId,
} from '../services/factorySnapshotService';
import { AppError, sendSuccess } from '../utils/apiResponse';
import { asyncHandler } from '../utils/asyncHandler';

export const copilotRouter = Router();
export const internalToolsRouter = Router();
export const reportsRouter = Router();
export const notificationsRouter = Router();
export const dashboardRouter = Router();

// --- INTERNAL COPILOT TOOL GATEWAY (AI Service -> Express -> MongoDB) ---
internalToolsRouter.use(verifyAiServiceSecret);

internalToolsRouter.post(
  '/:toolName',
  asyncHandler(async (req, res) => {
    const toolName = String(req.params.toolName);
    const factoryId = await resolveFactoryId(req.body?.factoryId);
    const args = (req.body?.arguments || {}) as Record<string, unknown>;
    const machineId = typeof args.machineId === 'string' ? args.machineId.toUpperCase() : undefined;

    let result: unknown;

    switch (toolName) {
      case 'get_factory_overview': {
        const dash = await buildDashboardOverview(factoryId);
        result = {
          factoryName: dash.factory?.name,
          factoryStatus: dash.factory?.status,
          simulationStatus: dash.simulation?.status,
          kpis: dash.kpis,
          machineStatuses: dash.machines.map((m) => ({
            machineId: m.machineId,
            name: m.name,
            stage: m.productionStage,
            status: m.status,
            healthScore: m.currentHealth?.score,
            failureRiskScore: m.currentHealth?.failureRiskScore,
          })),
          timestamp: dash.timestamp,
        };
        break;
      }
      case 'get_machine_details': {
        if (!machineId) throw new AppError('machineId required', 400, 'VALIDATION_ERROR');
        result = await buildMachineFullDetails(machineId);
        break;
      }
      case 'get_machine_telemetry': {
        if (!machineId) throw new AppError('machineId required', 400, 'VALIDATION_ERROR');
        const limit = Math.min(30, Number(args.limit) || 10);
        const rows = await Telemetry.find({ machineId }).sort({ timestamp: -1 }).limit(limit).lean();
        result = { machineId, telemetrySource: 'simulated', readings: rows.reverse() };
        break;
      }
      case 'get_machine_health': {
        if (machineId) {
          const [m, rec] = await Promise.all([
            Machine.findOne({ machineId }).lean(),
            MachineHealthRecord.findOne({ machineId }).sort({ timestamp: -1 }).lean(),
          ]);
          result = { machineId, currentHealth: m?.currentHealth, latestCalculation: rec };
        } else {
          const machines = await Machine.find({ factoryId }).sort({ machineId: 1 }).lean();
          result = machines.map((m) => ({
            machineId: m.machineId,
            status: m.status,
            currentHealth: m.currentHealth,
          }));
        }
        break;
      }
      case 'get_failure_risk': {
        if (machineId) {
          const rec = await FailureRiskRecord.findOne({ machineId }).sort({ timestamp: -1 }).lean();
          result = rec;
        } else {
          const machines = await Machine.find({ factoryId }).sort({ 'currentHealth.failureRiskScore': -1 }).lean();
          result = machines.map((m) => ({
            machineId: m.machineId,
            riskScore: m.currentHealth?.failureRiskScore,
            riskCategory: m.currentHealth?.failureRiskCategory,
            riskType: 'rule_based_risk_score',
          }));
        }
        break;
      }
      case 'get_rul_estimate': {
        if (!machineId) throw new AppError('machineId required', 400, 'VALIDATION_ERROR');
        result = await RULRecord.findOne({ machineId }).sort({ timestamp: -1 }).lean();
        break;
      }
      case 'get_active_anomalies': {
        const filter: Record<string, unknown> = { factoryId };
        if (machineId) filter.machineId = machineId;
        const st = typeof args.status === 'string' ? args.status : 'active';
        if (st !== 'all') filter.status = st;
        result = await MachineAnomaly.find(filter).sort({ timestamp: -1 }).limit(20).lean();
        break;
      }
      case 'get_production_metrics': {
        result = await computeProductionMetricsForFactory(factoryId);
        break;
      }
      case 'get_energy_metrics': {
        result = await computeEnergyMetricsForFactory(factoryId);
        break;
      }
      case 'get_bottleneck_analysis': {
        const prod = await computeProductionMetricsForFactory(factoryId);
        result = {
          oee: prod.oee,
          primaryBottleneck: prod.primaryBottleneck,
          bottlenecks: prod.bottlenecks,
          affectedStages: prod.affectedStages,
        };
        break;
      }
      case 'get_maintenance_schedule': {
        const filter: Record<string, unknown> = { factoryId };
        if (machineId) filter.machineId = machineId;
        result = await MaintenanceWorkOrder.find(filter).sort({ createdAt: -1 }).limit(20).lean();
        break;
      }
      case 'get_recommendations': {
        const filter: Record<string, unknown> = { factoryId };
        if (machineId) filter.machineId = machineId;
        if (typeof args.status === 'string') filter.status = args.status;
        result = await Recommendation.find(filter).sort({ createdAt: -1 }).limit(20).lean();
        break;
      }
      case 'run_what_if_scenario': {
        const [factory, machines] = await Promise.all([
          Factory.findById(factoryId).lean(),
          Machine.find({ factoryId }).sort({ machineId: 1 }).lean(),
        ]);
        result = await aiClient.simulateScenario({
          scenarioType: args.scenarioType || 'cnc_failure',
          affectedMachineId: machineId || 'CNC-001',
          durationHours: Number(args.durationHours) || 8,
          severity: Number(args.severity) || 0.8,
          machines: machines.map((m) => ({
            machineId: m.machineId,
            name: m.name,
            productionStage: m.productionStage,
            status: m.status,
            capacityPerHour: m.configuration.capacityPerHour,
            idealCycleTimeSec: m.configuration.idealCycleTimeSec,
            ratedPowerKw: m.configuration.ratedPowerKw,
            idlePowerKw: m.configuration.idlePowerKw,
            healthScore: m.currentHealth?.score ?? 90,
          })),
          electricityRatePerKwh: factory?.configuration?.electricityRatePerKwh ?? 0.14,
          seed: 42,
        });
        break;
      }
      case 'optimize_production_schedule': {
        const { ProductionOrder } = await import('../models/ProductionRecords');
        const [factory, orders, machines] = await Promise.all([
          Factory.findById(factoryId).lean(),
          ProductionOrder.find({ factoryId, status: { $in: ['planned', 'in_progress', 'delayed'] } }).lean(),
          Machine.find({ factoryId }).lean(),
        ]);
        const priorityMap: Record<string, number> = { low: 1, medium: 2, high: 4, urgent: 6 };
        const now = Date.now();
        result = await aiClient.optimizeProduction({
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
          })),
          shiftHours: factory?.configuration?.shiftHoursPerDay ?? 16,
        });
        break;
      }
      case 'generate_factory_report': {
        result = await buildDashboardOverview(factoryId);
        break;
      }
      default:
        throw new AppError(`Unknown tool ${toolName}`, 404, 'UNKNOWN_TOOL');
    }

    sendSuccess(res, result);
  })
);

// --- COPILOT CHAT ---
copilotRouter.use(authenticate);

copilotRouter.post(
  '/chat',
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        conversationId: z.string().optional(),
        factoryId: z.string().optional(),
        message: z.string().min(1).max(2000),
        language: z.enum(['en', 'hi', 'mr']).default('en'),
      })
      .parse(req.body);

    const factoryId = await resolveFactoryId(body.factoryId);
    let convo = body.conversationId
      ? await CopilotConversation.findOne({
          conversationId: body.conversationId,
          userId: req.user!.userId,
        })
      : null;

    if (!convo) {
      convo = await CopilotConversation.create({
        conversationId: `COP-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
        userId: req.user!.userId,
        factoryId,
        title: body.message.slice(0, 60),
        language: body.language,
        messages: [],
      });
    }

    const history = convo.messages.map((m) => ({ role: m.role, content: m.content }));
    const callbackBaseUrl = `http://127.0.0.1:${env.PORT}/api/v1/internal/copilot-tools`;

    let aiResponse: {
      reply: string;
      toolCallsExecuted: Array<{ name: string; arguments: Record<string, unknown>; status?: string }>;
      modelUsed: string;
      tokenUsage: { promptTokens?: number; completionTokens?: number; totalTokens?: number };
      dataTimestamp: string;
      groqConfigured: boolean;
    };

    try {
      aiResponse = await aiClient.copilotChat({
        conversationId: convo.conversationId,
        factoryId,
        userId: req.user!.userId,
        userRole: req.user!.role,
        language: body.language,
        message: body.message,
        history,
        toolCallbackBaseUrl: callbackBaseUrl,
      });
    } catch {
      throw new AppError(
        'ForgeSphere Intelligence Service is currently unreachable',
        503,
        'AI_SERVICE_UNAVAILABLE'
      );
    }

    convo.messages.push({
      role: 'user',
      content: body.message,
      timestamp: new Date(),
    });
    convo.messages.push({
      role: 'assistant',
      content: aiResponse.reply,
      toolCalls: aiResponse.toolCallsExecuted,
      tokenUsage: aiResponse.tokenUsage,
      timestamp: new Date(),
    });
    await convo.save();

    sendSuccess(res, {
      conversationId: convo.conversationId,
      title: convo.title,
      ...aiResponse,
    });
  })
);

copilotRouter.get(
  '/conversations',
  asyncHandler(async (req, res) => {
    const convos = await CopilotConversation.find({ userId: req.user!.userId })
      .sort({ updatedAt: -1 })
      .limit(30)
      .select('conversationId title language createdAt updatedAt messages')
      .lean();
    sendSuccess(res, convos);
  })
);

copilotRouter.get(
  '/conversations/:id',
  asyncHandler(async (req, res) => {
    const convo = await CopilotConversation.findOne({
      conversationId: req.params.id,
      userId: req.user!.userId,
    }).lean();
    if (!convo) throw new AppError('Conversation not found', 404, 'NOT_FOUND');
    sendSuccess(res, convo);
  })
);

copilotRouter.delete(
  '/conversations/:id',
  asyncHandler(async (req, res) => {
    const deleted = await CopilotConversation.findOneAndDelete({
      conversationId: req.params.id,
      userId: req.user!.userId,
    });
    if (!deleted) throw new AppError('Conversation not found', 404, 'NOT_FOUND');
    sendSuccess(res, { deleted: true });
  })
);

// --- REPORTS ---
reportsRouter.use(authenticate);

reportsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(req.query.factoryId as string | undefined);
    const reports = await GeneratedReport.find({ factoryId }).sort({ createdAt: -1 }).limit(50).lean();
    sendSuccess(res, reports);
  })
);

const reportSchema = z.object({
  factoryId: z.string().optional(),
  reportType: z.enum([
    'factory_performance',
    'machine_health',
    'predictive_maintenance',
    'production',
    'energy_consumption',
    'anomaly',
    'maintenance_history',
    'scenario_comparison',
  ]),
  preset: z.enum(['daily', 'weekly', 'monthly', 'custom']).default('daily'),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  machineId: z.string().optional(),
  productionStage: z.string().optional(),
});

reportsRouter.post(
  '/generate',
  asyncHandler(async (req, res) => {
    const body = reportSchema.parse(req.body);
    const factoryId = await resolveFactoryId(body.factoryId);
    const endDate = body.endDate ? new Date(body.endDate) : new Date();
    const daysMap = { daily: 1, weekly: 7, monthly: 30, custom: 7 };
    const startDate = body.startDate
      ? new Date(body.startDate)
      : new Date(endDate.getTime() - daysMap[body.preset] * 86400 * 1000);

    const timeFilter = { $gte: startDate, $lte: endDate };
    const machineFilter = body.machineId ? { machineId: body.machineId.toUpperCase() } : {};

    let summaryMetrics: Record<string, unknown> = {};
    let rows: Array<Record<string, unknown>> = [];
    const notes: string[] = [
      `Report compiled exclusively from persisted ForgeSphere MongoDB records (${startDate.toISOString()} to ${endDate.toISOString()}).`,
      'All telemetry records originate from simulated automotive manufacturing operations unless marked as gateway.',
    ];

    switch (body.reportType) {
      case 'factory_performance': {
        const dash = await buildDashboardOverview(factoryId);
        summaryMetrics = dash.kpis;
        rows = dash.machines.map((m) => ({
          machineId: m.machineId,
          name: m.name,
          stage: m.productionStage,
          status: m.status,
          healthScore: m.currentHealth?.score,
          failureRiskScore: m.currentHealth?.failureRiskScore,
          operatingHours: m.configuration.operatingHours,
        }));
        break;
      }
      case 'machine_health': {
        const recs = await MachineHealthRecord.find({
          factoryId,
          ...machineFilter,
          timestamp: timeFilter,
        })
          .sort({ timestamp: -1 })
          .limit(100)
          .lean();
        const avg =
          recs.length > 0
            ? Math.round((recs.reduce((s, r) => s + r.healthScore, 0) / recs.length) * 10) / 10
            : 0;
        summaryMetrics = { recordCount: recs.length, averageHealthScore: avg };
        rows = recs.map((r) => ({
          machineId: r.machineId,
          healthScore: r.healthScore,
          category: r.healthCategory,
          explanation: r.calculationExplanation,
          timestamp: r.timestamp,
        }));
        break;
      }
      case 'predictive_maintenance': {
        const [risks, ruls] = await Promise.all([
          FailureRiskRecord.find({ factoryId, ...machineFilter, timestamp: timeFilter })
            .sort({ timestamp: -1 })
            .limit(60)
            .lean(),
          RULRecord.find({ factoryId, ...machineFilter }).sort({ timestamp: -1 }).limit(20).lean(),
        ]);
        summaryMetrics = {
          riskRecordsEvaluated: risks.length,
          rulRecordsEvaluated: ruls.length,
          disclaimer: 'Rule-based failure-risk scores and mathematical RUL estimates only.',
        };
        rows = risks.map((r) => ({
          machineId: r.machineId,
          riskScore: r.riskScore,
          riskCategory: r.riskCategory,
          riskType: r.riskType,
          recommendedAction: r.recommendedAction,
          timestamp: r.timestamp,
        }));
        break;
      }
      case 'production': {
        const prod = await computeProductionMetricsForFactory(factoryId);
        summaryMetrics = {
          plannedProduction: prod.plannedProduction,
          actualProduction: prod.actualProduction,
          efficiencyPct: prod.productionEfficiencyPct,
          oeePct: prod.oee.oee,
          availabilityPct: prod.oee.availability,
          performancePct: prod.oee.performance,
          qualityPct: prod.oee.quality,
        };
        rows = prod.orders.map((o) => ({
          orderId: o.orderId,
          productType: o.productType,
          quantity: o.quantity,
          completedQuantity: o.completedQuantity,
          priority: o.priority,
          status: o.status,
        }));
        break;
      }
      case 'energy_consumption': {
        const energy = (await computeEnergyMetricsForFactory(factoryId)) as Record<string, unknown>;
        summaryMetrics = {
          totalEnergyKwh: energy.totalEnergyKwh,
          totalIdleEnergyKwh: energy.totalIdleEnergyKwh,
          energyPerUnitKwh: energy.factoryEnergyPerUnitKwh,
          estimatedCost: energy.estimatedEnergyCost,
          peakDemandKw: energy.peakDemandKw,
        };
        rows = ((energy.machineBreakdown as Array<Record<string, unknown>>) || []);
        break;
      }
      case 'anomaly': {
        const anomalies = await MachineAnomaly.find({
          factoryId,
          ...machineFilter,
          timestamp: timeFilter,
        })
          .sort({ timestamp: -1 })
          .limit(100)
          .lean();
        summaryMetrics = {
          totalAnomalies: anomalies.length,
          activeCount: anomalies.filter((a) => a.status === 'active').length,
          criticalCount: anomalies.filter((a) => a.severity === 'critical').length,
        };
        rows = anomalies.map((a) => ({
          anomalyId: a.anomalyId,
          machineId: a.machineId,
          parameter: a.parameter,
          observedValue: a.observedValue,
          expectedValue: a.expectedValue,
          severity: a.severity,
          detectionMethod: a.detectionMethod,
          status: a.status,
          timestamp: a.timestamp,
        }));
        break;
      }
      case 'maintenance_history': {
        const wos = await MaintenanceWorkOrder.find({
          factoryId,
          ...machineFilter,
          createdAt: timeFilter,
        })
          .sort({ createdAt: -1 })
          .limit(100)
          .lean();
        summaryMetrics = {
          totalWorkOrders: wos.length,
          completedCount: wos.filter((w) => w.status === 'Completed').length,
        };
        rows = wos.map((w) => ({
          workOrderId: w.workOrderId,
          machineId: w.machineId,
          maintenanceType: w.maintenanceType,
          priority: w.priority,
          assignedTechnician: w.assignedTechnician,
          status: w.status,
          scheduledDate: w.scheduledDate,
          completionNotes: w.completionNotes,
        }));
        break;
      }
      case 'scenario_comparison': {
        const scenarios = await SimulationScenario.find({ factoryId })
          .sort({ createdAt: -1 })
          .limit(20)
          .lean();
        summaryMetrics = { scenarioCount: scenarios.length };
        rows = scenarios.map((s) => ({
          scenarioId: s.scenarioId,
          scenarioName: s.scenarioName,
          scenarioType: s.scenarioType,
          status: s.status,
          seed: s.seed,
          createdAt: s.createdAt,
        }));
        break;
      }
    }

    const report = await GeneratedReport.create({
      reportId: `RPT-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
      title: `${body.reportType.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())} Report`,
      reportType: body.reportType,
      factoryId,
      dateRange: { preset: body.preset, startDate, endDate },
      machineId: body.machineId?.toUpperCase(),
      productionStage: body.productionStage,
      summaryMetrics,
      rows,
      notes,
      generatedBy: req.user!.email,
    });

    await recordAuditLog({
      user: req.user,
      action: 'GENERATE_REPORT',
      resource: 'GeneratedReport',
      resourceId: report.reportId,
    });
    sendSuccess(res, report, 201);
  })
);

reportsRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const idParam = String(req.params.id);
    const report = await GeneratedReport.findOne({
      $or: [
        { reportId: idParam },
        { _id: idParam.match(/^[0-9a-fA-F]{24}$/) ? idParam : null },
      ],
    }).lean();
    if (!report) throw new AppError('Report not found', 404, 'NOT_FOUND');
    sendSuccess(res, report);
  })
);

reportsRouter.get(
  '/:id/export',
  asyncHandler(async (req, res) => {
    const idParam = String(req.params.id);
    const report = await GeneratedReport.findOne({
      $or: [
        { reportId: idParam },
        { _id: idParam.match(/^[0-9a-fA-F]{24}$/) ? idParam : null },
      ],
    }).lean();
    if (!report) throw new AppError('Report not found', 404, 'NOT_FOUND');

    const format = (req.query.format as string) || 'csv';
    if (format === 'csv') {
      const rows = report.rows || [];
      const headers = rows.length > 0 ? Object.keys(rows[0]) : ['message'];
      const escapeCsv = (v: unknown) => {
        const s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
        return `"${s.replace(/"/g, '""')}"`;
      };
      const csvLines = [
        headers.join(','),
        ...(rows.length > 0
          ? rows.map((row) => headers.map((h) => escapeCsv(row[h])).join(','))
          : ['"No records available for selected date range"']),
      ];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${report.reportId}.csv"`
      );
      res.send(csvLines.join('\n'));
      return;
    }

    sendSuccess(res, report);
  })
);

// --- NOTIFICATIONS ---
notificationsRouter.use(authenticate);

notificationsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(req.query.factoryId as string | undefined);
    const items = await Notification.find({ factoryId }).sort({ createdAt: -1 }).limit(50).lean();
    const unreadCount = items.filter((n) => !n.isRead).length;
    sendSuccess(res, { items, unreadCount });
  })
);

notificationsRouter.patch(
  '/read-all',
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(req.body?.factoryId);
    await Notification.updateMany({ factoryId, isRead: false }, { isRead: true });
    sendSuccess(res, { updated: true });
  })
);

notificationsRouter.patch(
  '/:id/read',
  asyncHandler(async (req, res) => {
    const updated = await Notification.findByIdAndUpdate(
      req.params.id,
      { isRead: true },
      { new: true }
    );
    if (!updated) throw new AppError('Notification not found', 404, 'NOT_FOUND');
    sendSuccess(res, updated);
  })
);

// --- DASHBOARD ---
dashboardRouter.use(authenticate);

dashboardRouter.get(
  '/overview',
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(req.query.factoryId as string | undefined);
    const data = await buildDashboardOverview(factoryId);
    sendSuccess(res, data);
  })
);

dashboardRouter.get(
  '/analytics',
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(req.query.factoryId as string | undefined);
    const [healthTrends, energyRecords, productionRecords] = await Promise.all([
      MachineHealthRecord.find({ factoryId }).sort({ timestamp: -1 }).limit(60).lean(),
      (await import('../models/ProductionRecords')).EnergyRecord.find({ factoryId })
        .sort({ timestamp: -1 })
        .limit(60)
        .lean(),
      (await import('../models/ProductionRecords')).ProductionRecord.find({ factoryId })
        .sort({ timestamp: -1 })
        .limit(60)
        .lean(),
    ]);
    sendSuccess(res, {
      healthTrends: healthTrends.reverse(),
      energyTrends: energyRecords.reverse(),
      productionTrends: productionRecords.reverse(),
    });
  })
);

dashboardRouter.get(
  '/activity',
  asyncHandler(async (req, res) => {
    const factoryId = await resolveFactoryId(req.query.factoryId as string | undefined);
    const [anomalies, recommendations, workOrders, notifications] = await Promise.all([
      MachineAnomaly.find({ factoryId }).sort({ timestamp: -1 }).limit(10).lean(),
      Recommendation.find({ factoryId }).sort({ createdAt: -1 }).limit(10).lean(),
      MaintenanceWorkOrder.find({ factoryId }).sort({ updatedAt: -1 }).limit(10).lean(),
      Notification.find({ factoryId }).sort({ createdAt: -1 }).limit(15).lean(),
    ]);
    sendSuccess(res, { anomalies, recommendations, workOrders, notifications });
  })
);
