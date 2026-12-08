import http from 'http';
import mongoose from 'mongoose';
import request from 'supertest';
import { io as ioClient, Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// Mock aiClient so backend integration tests stay isolated from external AI HTTP server
vi.mock('../services/aiClient', () => ({
  aiClient: {
    healthCheck: vi.fn().mockResolvedValue({ status: 'ok', groqConfigured: false }),
    getMethods: vi.fn().mockResolvedValue({ mlModelsTrained: false, methods: [] }),
    analyzeAnomalies: vi.fn().mockResolvedValue({ anomalies: [], parameterStatistics: {} }),
    analyzeMachineHealth: vi.fn().mockResolvedValue({
      healthScore: 84.5,
      category: 'healthy',
      contributingFactors: [],
      calculationExplanation: 'Test mock calculation',
      calculationVersion: '1.0',
    }),
    analyzeFailureRisk: vi.fn().mockResolvedValue({
      riskScore: 24,
      category: 'low',
      riskType: 'rule_based_risk_score',
      contributingFactors: ['Nominal'],
      recommendedAction: 'Continue monitoring',
      supportingTelemetry: {},
    }),
    analyzeRul: vi.fn().mockResolvedValue({
      estimatedHours: 420,
      degradationRatePerHour: 0.1,
      degradationTrend: 'stable',
      assumptions: ['Mock'],
      dataSufficiency: 'sufficient',
      uncertaintyDescription: 'Mock RUL',
    }),
    evaluateAdaptiveBaselines: vi.fn().mockResolvedValue({ proposals: [] }),
    analyzeBottlenecks: vi.fn().mockResolvedValue({
      oee: { availability: 98, performance: 95, quality: 98, oee: 91.2, explanation: 'Mock OEE' },
      primaryBottleneck: null,
      bottlenecks: [],
      affectedStages: [],
    }),
    analyzeEnergy: vi.fn().mockResolvedValue({
      totalEnergyKwh: 10.5,
      totalIdleEnergyKwh: 1.2,
      totalGoodUnits: 100,
      factoryEnergyPerUnitKwh: 0.105,
      estimatedEnergyCost: 1.47,
      peakDemandKw: 24,
      machineBreakdown: [],
      opportunities: [],
      forecast: [],
      forecastAssumptions: [],
      forecastLimitations: 'Mock',
    }),
    optimizeProduction: vi.fn().mockResolvedValue({
      solverStatus: 'OPTIMAL',
      existingSchedule: [],
      optimizedSchedule: [],
      expectedThroughputDeltaPct: 4.5,
      resourceUtilizationDeltaPct: 3.2,
      constraints: [],
      explanation: 'Mock OR-Tools',
    }),
    simulateScenario: vi.fn().mockResolvedValue({
      scenarioType: 'cnc_failure',
      seed: 42,
      currentCondition: { label: 'Current', expectedTotalOutput: 700 },
      simulatedScenario: { label: 'Scenario', expectedTotalOutput: 250 },
      mitigationStrategy: { label: 'Mitigated', expectedTotalOutput: 520 },
      downstreamImpacts: ['CNC bottleneck'],
      mitigationDescription: 'Buffer recovery',
      assumptions: ['Isolated snapshot'],
    }),
    copilotChat: vi.fn().mockResolvedValue({
      reply: 'Mock Copilot reply',
      toolCallsExecuted: [],
      modelUsed: 'llama-3.3-70b-versatile',
      tokenUsage: { promptTokens: 10, completionTokens: 10, totalTokens: 20 },
      dataTimestamp: new Date().toISOString(),
      groqConfigured: true,
    }),
  },
}));

import { createApp } from '../app';
import { aiClient } from '../services/aiClient';
import { ensureSeededFactory } from '../utils/seedData';
import { initSocketGateway } from '../sockets/socketGateway';
import { Machine } from '../models/Machine';
import { MachineAnomaly } from '../models/MachineAnomaly';
import { GeneratedReport, Notification } from '../models/OperationsRecords';
import { env } from '../config/env';

let server: http.Server;
let baseUrl: string;
let adminToken: string;
let analystToken: string;
let factoryId: string;
let mongoServer: { stop: () => Promise<void> } | null = null;

beforeAll(async () => {
  const testUri = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/forgesphere_test';
  try {
    await mongoose.connect(testUri, { serverSelectionTimeoutMS: 2500 });
    await mongoose.connection.dropDatabase();
  } catch {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
  }

  const seeded = await ensureSeededFactory(true);
  factoryId = seeded.factoryId;

  const app = createApp();
  server = http.createServer(app);
  initSocketGateway(server);

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  await mongoose.disconnect();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

describe('ForgeSphere Backend API & Lifecycle Tests', () => {
  it('registers, logs in, fetches /auth/me, and rejects invalid auth', async () => {
    const unauth = await request(server).get('/api/v1/machines');
    expect(unauth.status).toBe(401);

    const adminLogin = await request(server).post('/api/v1/auth/login').send({
      email: 'admin@forgesphere.local',
      password: 'ForgeAdmin!2026',
    });
    expect(adminLogin.status).toBe(200);
    adminToken = adminLogin.body.data.accessToken;

    const analystLogin = await request(server).post('/api/v1/auth/login').send({
      email: 'analyst@forgesphere.local',
      password: 'ForgeAnalyst!2026',
    });
    expect(analystLogin.status).toBe(200);
    analystToken = analystLogin.body.data.accessToken;

    const meRes = await request(server)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.role).toBe('Admin');

    const regRes = await request(server).post('/api/v1/auth/register').send({
      name: 'Test Operator',
      email: 'operator@forgesphere.local',
      password: 'OperatorPass!2026',
      role: 'Admin', // should safely downgrade self-registration to Analyst
    });
    expect(regRes.status).toBe(201);
    expect(regRes.body.data.user.role).toBe('Analyst');
  });

  it('enforces RBAC on sensitive operations & validates inputs', async () => {
    const forbiddenWo = await request(server)
      .post('/api/v1/maintenance')
      .set('Authorization', `Bearer ${analystToken}`)
      .send({
        machineId: 'CNC-001',
        maintenanceType: 'inspection',
        description: 'Analyst should not create WO',
        scheduledDate: new Date().toISOString(),
      });
    expect(forbiddenWo.status).toBe(403);

    const badValidation = await request(server)
      .post('/api/v1/telemetry/ingest')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ machineId: 'CNC-001', powerConsumption: -5 });
    expect(badValidation.status).toBe(400);
  });

  it('lists 6 machines, ingests telemetry, and updates simulation controls', async () => {
    const machinesRes = await request(server)
      .get('/api/v1/machines')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(machinesRes.status).toBe(200);
    expect(machinesRes.body.data).toHaveLength(6);

    const ingestRes = await request(server)
      .post('/api/v1/telemetry/ingest')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        machineId: 'CNC-001',
        temperature: 61.2,
        vibration: 2.1,
        torque: 50,
        speed: 8800,
        powerConsumption: 19.5,
        productionCount: 12,
        source: 'gateway',
      });
    expect(ingestRes.status).toBe(201);
    expect(ingestRes.body.data.machineId).toBe('CNC-001');

    const simPause = await request(server)
      .post('/api/v1/simulation/pause')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ factoryId });
    expect(simPause.status).toBe(200);
    expect(simPause.body.data.status).toBe('paused');

    const simConfig = await request(server)
      .put('/api/v1/simulation/config')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        factoryId,
        speedMultiplier: 2,
        machineOverride: {
          machineId: 'CNC-001',
          mode: 'gradual_degradation',
          severity: 0.85,
        },
      });
    expect(simConfig.status).toBe(200);
    expect(simConfig.body.data.machineOverrides['CNC-001'].mode).toBe('gradual_degradation');
  });

  it('runs recommendation approval -> linked maintenance work order -> completion without resetting health to 100', async () => {
    await Machine.findOneAndUpdate(
      { machineId: 'CNC-001' },
      { 'currentHealth.score': 62.5 }
    );

    const recRes = await request(server)
      .post('/api/v1/recommendations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Inspect CNC-001 spindle vibration',
        category: 'Predictive maintenance',
        priority: 'high',
        machineId: 'CNC-001',
        evidence: { vibration: 4.3, healthScore: 62.5 },
        explanation: 'Vibration exceeded warning threshold',
        suggestedAction: 'Inspect spindle bearing alignment',
        expectedImpact: 'Restores CNC machining stability',
      });
    expect(recRes.status).toBe(201);
    const recId = recRes.body.data.recommendationId;

    const approveRes = await request(server)
      .patch(`/api/v1/recommendations/${recId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        status: 'Approved',
        assignedTo: 'Vikram Patel (Maintenance Engineer)',
        createWorkOrder: true,
      });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe('Approved');
    const woId = approveRes.body.data.linkedWorkOrderId;
    expect(woId).toBeTruthy();

    // Follow valid lifecycle: Approved -> Scheduled -> In Progress -> Completed
    for (const nextStatus of ['Scheduled', 'In Progress', 'Completed']) {
      const stepRes = await request(server)
        .patch(`/api/v1/maintenance/${woId}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          status: nextStatus,
          completionNotes: nextStatus === 'Completed' ? 'Bearing lubricated and aligned' : undefined,
          maintenanceResetApplied: nextStatus === 'Completed',
        });
      expect(stepRes.status).toBe(200);
      expect(stepRes.body.data.status).toBe(nextStatus);
    }

    const cncAfter = await Machine.findOne({ machineId: 'CNC-001' }).lean();
    expect(cncAfter!.currentHealth.score).toBe(62.5); // Never magically forced to 100
    expect(cncAfter!.maintenanceHistory[0].workOrderId).toBe(woId);
  });

  it('delivers authenticated Socket.IO events on simulation updates', async () => {
    const clientSocket: Socket = ioClient(baseUrl, {
      auth: { token: adminToken },
      transports: ['websocket'],
    });

    await new Promise<void>((resolve, reject) => {
      clientSocket.on('connect', () => {
        clientSocket.emit('subscribe:factory', factoryId);
        resolve();
      });
      clientSocket.on('connect_error', reject);
    });

    const eventPromise = new Promise<Record<string, unknown>>((resolve) => {
      clientSocket.once('simulation:status-changed', (payload) => resolve(payload));
    });

    await request(server)
      .post('/api/v1/simulation/start')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ factoryId });

    const received = await eventPromise;
    expect(received.status).toBe('running');

    await request(server)
      .post('/api/v1/simulation/stop')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ factoryId });

    clientSocket.disconnect();
  });

  it('exercises auth refresh/logout, security hardening, dashboard, production, energy, scenarios, copilot, tools, reports & notifications', async () => {
    // 1. Health & Auth refresh / logout / invalid login
    const health = await request(server).get('/health');
    expect(health.status).toBe(200);

    const badLogin = await request(server).post('/api/v1/auth/login').send({
      email: 'admin@forgesphere.local',
      password: 'WrongPassword!',
    });
    expect(badLogin.status).toBe(401);

    const opLogin = await request(server).post('/api/v1/auth/login').send({
      email: 'operator@forgesphere.local',
      password: 'OperatorPass!2026',
    });
    expect(opLogin.status).toBe(200);
    const refreshRes = await request(server)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: opLogin.body.data.refreshToken });
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.data.accessToken).toBeTruthy();

    const logoutRes = await request(server)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${refreshRes.body.data.accessToken}`);
    expect(logoutRes.status).toBe(200);

    // 2. Security checks: Invalid ObjectId -> 400 INVALID_ID, NoSQL operator query stripped
    const badFactory = await request(server)
      .get('/api/v1/factories/not-an-object-id')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(badFactory.status).toBe(400);
    expect(badFactory.body.error.code).toBe('INVALID_ID');

    const badNotif = await request(server)
      .patch('/api/v1/notifications/bad-id/read')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(badNotif.status).toBe(400);

    const injMachines = await request(server)
      .get('/api/v1/machines?status[$ne]=offline')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(injMachines.status).toBe(200);
    expect(injMachines.body.data).toHaveLength(6);

    // 3. Factory, Machine details, Telemetry, Adaptive Baselines
    const factoriesRes = await request(server)
      .get('/api/v1/factories')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(factoriesRes.status).toBe(200);

    const factoryDetail = await request(server)
      .get(`/api/v1/factories/${factoryId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(factoryDetail.status).toBe(200);

    const updateFactory = await request(server)
      .put(`/api/v1/factories/${factoryId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ configuration: { targetOeePct: 86 } });
    expect(updateFactory.status).toBe(200);

    await Machine.findOneAndUpdate(
      { machineId: 'CNC-001' },
      {
        $set: {
          'baselineConfig.pendingProposals': [
            {
              parameter: 'temperature',
              currentMean: 52,
              proposedMean: 54.5,
              currentStdDev: 2,
              proposedStdDev: 2.1,
              driftSigma: 1.25,
              sampleCount: 15,
              reason: 'Seasonal shift',
              status: 'pending',
              createdAt: new Date(),
            },
          ],
        },
      }
    );
    const approveBaseline = await request(server)
      .post('/api/v1/machines/CNC-001/baselines/temperature/review')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'approve' });
    expect(approveBaseline.status).toBe(200);

    for (const path of [
      '/api/v1/machines/CNC-001',
      '/api/v1/machines/CNC-001/telemetry',
      '/api/v1/machines/CNC-001/health',
      '/api/v1/machines/CNC-001/anomalies',
      '/api/v1/machines/CNC-001/maintenance',
      '/api/v1/telemetry/latest',
      '/api/v1/telemetry/history',
    ]) {
      const r = await request(server).get(path).set('Authorization', `Bearer ${adminToken}`);
      expect(r.status).toBe(200);
    }

    // 4. Simulation scenarios, status & intelligence routes
    const simScenario = await request(server)
      .post('/api/v1/simulation/scenarios')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ machineId: 'CNC-001', mode: 'abnormal_vibration', severity: 0.85, advanceTicks: 1 });
    expect(simScenario.status).toBe(200);

    const anomDoc = await MachineAnomaly.create({
      anomalyId: 'ANM-TEST-1',
      machineId: 'CNC-001',
      factoryId,
      parameter: 'vibration',
      observedValue: 4.5,
      expectedValue: '0.5-3.5 mm/s',
      severity: 'high',
      detectionMethod: 'z_score',
      explanation: 'Test anomaly',
      status: 'active',
    });
    const ackAnom = await request(server)
      .patch(`/api/v1/intelligence/anomalies/${anomDoc.anomalyId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'acknowledged' });
    expect(ackAnom.status).toBe(200);

    for (const path of [
      '/api/v1/simulation/status',
      '/api/v1/intelligence/overview',
      '/api/v1/intelligence/anomalies',
      '/api/v1/intelligence/health',
      '/api/v1/intelligence/failure-risk',
      '/api/v1/intelligence/rul',
      '/api/v1/dashboard/overview',
      '/api/v1/dashboard/analytics',
      '/api/v1/dashboard/activity',
      '/api/v1/production/overview',
      '/api/v1/production/metrics',
      '/api/v1/production/orders',
      '/api/v1/energy/overview',
      '/api/v1/energy/consumption',
      '/api/v1/energy/machine/CNC-001',
      '/api/v1/energy/forecast',
      '/api/v1/energy/recommendations',
    ]) {
      const r = await request(server).get(path).set('Authorization', `Bearer ${adminToken}`);
      expect(r.status).toBe(200);
    }

    const analyzeOne = await request(server)
      .post('/api/v1/intelligence/analyze/CNC-001')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(analyzeOne.status).toBe(200);

    // 5. Production orders & optimization, What-If scenarios CRUD
    const newOrder = await request(server)
      .post('/api/v1/production/orders')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ productType: 'EV Motor Rotor Shaft', quantity: 240, priority: 'high' });
    expect(newOrder.status).toBe(201);

    const optRes = await request(server)
      .post('/api/v1/production/optimize')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ factoryId });
    expect(optRes.status).toBe(200);

    const createScen = await request(server)
      .post('/api/v1/scenarios')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        scenarioName: 'CNC Spindle Loss Test',
        scenarioType: 'cnc_failure',
        affectedMachineId: 'CNC-001',
        durationHours: 6,
      });
    expect(createScen.status).toBe(201);
    const scenId = createScen.body.data.scenarioId;

    expect((await request(server).get('/api/v1/scenarios').set('Authorization', `Bearer ${adminToken}`)).status).toBe(200);
    expect((await request(server).get(`/api/v1/scenarios/${scenId}`).set('Authorization', `Bearer ${adminToken}`)).status).toBe(200);
    expect((await request(server).get(`/api/v1/scenarios/${scenId}/results`).set('Authorization', `Bearer ${adminToken}`)).status).toBe(200);
    expect((await request(server).post(`/api/v1/scenarios/${scenId}/run`).set('Authorization', `Bearer ${adminToken}`)).status).toBe(200);
    expect((await request(server).delete(`/api/v1/scenarios/${scenId}`).set('Authorization', `Bearer ${adminToken}`)).status).toBe(200);

    // 6. Copilot chat & conversations + Internal Tools Gateway + Secret Enforcement
    const unauthTool = await request(server).post('/api/v1/internal/copilot-tools/get_factory_overview').send({});
    expect(unauthTool.status).toBe(401);

    const toolNames = [
      'get_factory_overview',
      'get_machine_details',
      'get_machine_telemetry',
      'get_machine_health',
      'get_failure_risk',
      'get_rul_estimate',
      'get_active_anomalies',
      'get_production_metrics',
      'get_energy_metrics',
      'get_bottleneck_analysis',
      'get_maintenance_schedule',
      'get_recommendations',
      'run_what_if_scenario',
      'optimize_production_schedule',
      'generate_factory_report',
    ];
    for (const tool of toolNames) {
      const tr = await request(server)
        .post(`/api/v1/internal/copilot-tools/${tool}`)
        .set('X-AI-Service-Secret', env.AI_SERVICE_SECRET)
        .send({ factoryId, arguments: { machineId: 'CNC-001' } });
      expect(tr.status).toBe(200);
    }

    const chatRes = await request(server)
      .post('/api/v1/copilot/chat')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ message: 'Summarize CNC-001 status', language: 'en' });
    expect(chatRes.status).toBe(200);
    const cid = chatRes.body.data.conversationId;

    expect((await request(server).get('/api/v1/copilot/conversations').set('Authorization', `Bearer ${adminToken}`)).status).toBe(200);
    expect((await request(server).get(`/api/v1/copilot/conversations/${cid}`).set('Authorization', `Bearer ${adminToken}`)).status).toBe(200);
    expect((await request(server).delete(`/api/v1/copilot/conversations/${cid}`).set('Authorization', `Bearer ${adminToken}`)).status).toBe(200);

    // 7. Reports generation, CSV formula injection neutralization, & notifications
    for (const reportType of [
      'factory_performance',
      'machine_health',
      'predictive_maintenance',
      'production',
      'energy_consumption',
      'anomaly',
      'maintenance_history',
      'scenario_comparison',
    ]) {
      const rr = await request(server)
        .post('/api/v1/reports/generate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reportType, preset: 'daily' });
      expect(rr.status).toBe(201);
    }

    const injReport = await GeneratedReport.create({
      reportId: 'RPT-CSV-INJ-1',
      title: 'CSV Injection Guard Report',
      reportType: 'anomaly',
      factoryId,
      dateRange: { preset: 'daily', startDate: new Date(), endDate: new Date() },
      rows: [{ note: '=CMD|calc', normal: 'ok' }],
      generatedBy: 'admin@forgesphere.local',
    });
    const csvExport = await request(server)
      .get(`/api/v1/reports/${injReport.reportId}/export?format=csv`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(csvExport.status).toBe(200);
    expect(csvExport.text).toContain('"\'=CMD|calc"');

    const nDoc = await Notification.create({
      title: 'Test alert',
      message: 'Alert body',
      category: 'system',
      severity: 'info',
      factoryId,
    });
    expect((await request(server).get('/api/v1/notifications').set('Authorization', `Bearer ${adminToken}`)).status).toBe(200);
    expect((await request(server).patch(`/api/v1/notifications/${nDoc._id}/read`).set('Authorization', `Bearer ${adminToken}`)).status).toBe(200);
    expect((await request(server).patch('/api/v1/notifications/read-all').set('Authorization', `Bearer ${adminToken}`).send({ factoryId })).status).toBe(200);
  });

  it('exercises simulation fault modes, anomaly escalation, auto-recommendations & reset', async () => {
    vi.mocked(aiClient.analyzeAnomalies).mockResolvedValue({
      anomalies: [
        {
          parameter: 'temperature',
          observedValue: 86.5,
          expectedValue: '35-75 °C',
          baselineMean: 52,
          zScore: 4.1,
          ewmaValue: 78,
          severity: 'critical',
          detectionMethod: 'critical_threshold_and_z_score',
          explanation: 'Critical thermal runaway in test simulation',
        },
      ],
      parameterStatistics: {},
    });
    vi.mocked(aiClient.analyzeMachineHealth).mockResolvedValue({
      healthScore: 42,
      category: 'critical',
      contributingFactors: [],
      calculationExplanation: 'Critical test health',
      calculationVersion: '1.0',
    });
    vi.mocked(aiClient.analyzeFailureRisk).mockResolvedValue({
      riskScore: 84,
      category: 'critical',
      riskType: 'rule_based_risk_score',
      contributingFactors: ['Critical temperature'],
      recommendedAction: 'Create urgent work order',
      supportingTelemetry: {},
    });

    for (const mode of [
      'machine_failure',
      'maintenance_mode',
      'pressure_instability',
      'energy_inefficiency',
      'high_production_load',
    ]) {
      const res = await request(server)
        .post('/api/v1/simulation/scenarios')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ machineId: 'PRESS-001', mode, severity: 0.9, advanceTicks: 1 });
      expect(res.status).toBe(200);
    }

    const resetRes = await request(server)
      .post('/api/v1/simulation/reset')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ factoryId });
    expect(resetRes.status).toBe(200);
  });
});
