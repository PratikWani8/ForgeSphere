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
import { ensureSeededFactory } from '../utils/seedData';
import { initSocketGateway } from '../sockets/socketGateway';
import { Machine } from '../models/Machine';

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
});
