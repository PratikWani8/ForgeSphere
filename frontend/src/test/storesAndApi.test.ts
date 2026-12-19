import { beforeEach, describe, expect, it, vi } from 'vitest';

const { socketHandlers, mockSocketInstance, mockAxiosPost } = vi.hoisted(() => {
  const handlers: Record<string, (...args: unknown[]) => void> = {};
  const sock = {
    on: vi.fn((event: string, cb: (...args: unknown[]) => void) => {
      handlers[event] = cb;
      return sock;
    }),
    emit: vi.fn(),
    disconnect: vi.fn(),
  };
  return {
    socketHandlers: handlers,
    mockSocketInstance: sock,
    mockAxiosPost: vi.fn(),
  };
});

vi.mock('socket.io-client', () => ({
  io: vi.fn(() => mockSocketInstance),
}));

vi.mock('axios', () => {
  const reqHandlers: Array<(cfg: Record<string, unknown>) => Record<string, unknown>> = [];
  const resHandlers: Array<{ ok: (r: unknown) => unknown; err: (e: unknown) => unknown }> = [];
  const instance = Object.assign(
    vi.fn((cfg: Record<string, unknown>) => Promise.resolve({ data: { retried: true, cfg } })),
    {
      interceptors: {
        request: { use: (fn: (c: Record<string, unknown>) => Record<string, unknown>) => reqHandlers.push(fn) },
        response: { use: (ok: (r: unknown) => unknown, err: (e: unknown) => unknown) => resHandlers.push({ ok, err }) },
      },
      get: vi.fn(),
      post: vi.fn(),
      __reqHandlers: reqHandlers,
      __resHandlers: resHandlers,
    }
  );
  return {
    default: {
      create: vi.fn(() => instance),
      post: mockAxiosPost,
    },
  };
});

import { api, unwrap } from '../services/api';
import { useAuthStore } from '../stores/useAuthStore';
import { useFactoryStore } from '../stores/useFactoryStore';
import type { MachineItem } from '../types';

const baseMachine: MachineItem = {
  _id: 'm1',
  machineId: 'CNC-001',
  name: 'CNC',
  type: 'cnc',
  factoryId: 'f1',
  productionLineId: 'l1',
  productionStage: 'CNC Machining',
  status: 'running',
  operatingRanges: {},
  warningThresholds: {},
  criticalThresholds: {},
  currentHealth: {
    score: 90,
    category: 'healthy',
    failureRiskScore: 15,
    failureRiskCategory: 'low',
    rulHours: 300,
    rulSufficiency: 'sufficient',
    lastUpdated: new Date().toISOString(),
  },
  currentTelemetry: { temperature: 52 },
  configuration: {
    applicableParameters: ['temperature'],
    idealCycleTimeSec: 30,
    ratedPowerKw: 20,
    idlePowerKw: 3,
    capacityPerHour: 110,
    downstreamMachineIds: [],
    maintenanceIntervalHours: 500,
    operatingHours: 100,
    productionCycles: 500,
    lastMaintenanceAt: new Date().toISOString(),
    position3D: { x: 0, y: 0, z: 0, rotationY: 0 },
    description: 'CNC',
  },
  maintenanceHistory: [],
};

describe('Frontend Stores & API Interceptor Unit Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('injects Authorization bearer header and handles 401 refresh rotation + fallback cleanup', async () => {
    localStorage.setItem('forgesphere_access_token', 'tok-init');
    localStorage.setItem('forgesphere_refresh_token', 'ref-init');

    const inst = api as unknown as {
      __reqHandlers: Array<(c: { headers: Record<string, string> }) => { headers: Record<string, string> }>;
      __resHandlers: Array<{ ok: (v: unknown) => unknown; err: (e: unknown) => Promise<unknown> }>;
    };

    const injected = inst.__reqHandlers[0]({ headers: {} });
    expect(injected.headers.Authorization).toBe('Bearer tok-init');

    // Successful refresh rotation
    mockAxiosPost.mockResolvedValueOnce({
      data: { data: { accessToken: 'tok-next', refreshToken: 'ref-next' } },
    });
    const retryRes = (await inst.__resHandlers[0].err({
      response: { status: 401 },
      config: { headers: {} },
    })) as { data: { retried: boolean } };
    expect(retryRes.data.retried).toBe(true);
    expect(localStorage.getItem('forgesphere_access_token')).toBe('tok-next');

    // Failed refresh clears stored tokens
    mockAxiosPost.mockRejectedValueOnce(new Error('Refresh expired'));
    await expect(
      inst.__resHandlers[0].err({ response: { status: 401 }, config: { headers: {} } })
    ).rejects.toThrow();
    expect(localStorage.getItem('forgesphere_access_token')).toBeNull();
    expect(unwrap({ data: { data: 42 } })).toBe(42);
  });

  it('handles register, login failures, fetchMe error fallback, and clearError in useAuthStore', async () => {
    const mockedApi = api as unknown as {
      get: ReturnType<typeof vi.fn>;
      post: ReturnType<typeof vi.fn>;
    };

    mockedApi.post.mockRejectedValueOnce({ response: { data: { error: { message: 'Bad pass' } } } });
    await expect(useAuthStore.getState().login('a@b.com', 'wrong')).rejects.toBeTruthy();
    expect(useAuthStore.getState().error).toBe('Bad pass');
    useAuthStore.getState().clearError();
    expect(useAuthStore.getState().error).toBeNull();

    mockedApi.post.mockResolvedValueOnce({
      data: {
        data: {
          user: { id: 'u2', name: 'Operator', email: 'op@local', role: 'Analyst' },
          accessToken: 'a2',
          refreshToken: 'r2',
        },
      },
    });
    await useAuthStore.getState().register('Operator', 'op@local', 'Pass!1234', 'Analyst');
    expect(useAuthStore.getState().user?.email).toBe('op@local');

    mockedApi.get.mockRejectedValueOnce(new Error('401'));
    await useAuthStore.getState().fetchMe();
    expect(useAuthStore.getState().accessToken).toBeNull();
  });

  it('processes Socket.IO lifecycle and real-time telemetry, status, health, anomaly & alert events', () => {
    vi.useFakeTimers();
    const store = useFactoryStore.getState();
    store.hydrateMachines([baseMachine]);
    store.connectSocket('jwt-1', 'f1');

    // Re-calling with same factoryId is a no-op
    store.connectSocket('jwt-1', 'f1');

    socketHandlers['connect']();
    expect(useFactoryStore.getState().connected).toBe(true);
    expect(mockSocketInstance.emit).toHaveBeenCalledWith('subscribe:factory', 'f1');

    socketHandlers['telemetry:updated']({
      machineId: 'CNC-001',
      status: 'warning',
      telemetry: { temperature: 74 },
      health: { ...baseMachine.currentHealth, score: 78 },
    });
    expect(useFactoryStore.getState().machinesById['CNC-001'].currentHealth.score).toBe(78);

    socketHandlers['machine:status-changed']({
      machineId: 'CNC-001',
      previousStatus: 'running',
      status: 'critical',
    });
    expect(useFactoryStore.getState().toasts.length).toBeGreaterThanOrEqual(1);

    socketHandlers['machine:health-updated']({
      machineId: 'CNC-001',
      health: { ...baseMachine.currentHealth, score: 61 },
    });
    expect(useFactoryStore.getState().machinesById['CNC-001'].currentHealth.score).toBe(61);

    socketHandlers['anomaly:detected']({
      anomalyId: 'A1',
      machineId: 'CNC-001',
      parameter: 'temperature',
      observedValue: 82,
      expectedValue: '35-75',
      severity: 'critical',
      detectionMethod: 'z_score',
      explanation: 'High temp',
      status: 'active',
      occurrenceCount: 1,
      timestamp: new Date().toISOString(),
    });
    expect(useFactoryStore.getState().machinesById['CNC-001'].latestAnomaly?.anomalyId).toBe('A1');

    socketHandlers['simulation:status-changed']({ status: 'paused', tickCount: 10 });
    expect(useFactoryStore.getState().simulation?.tickCount).toBe(10);

    socketHandlers['notification:created']({
      _id: 'n9',
      title: 'Overheat',
      message: 'CNC hot',
      category: 'anomaly',
      severity: 'critical',
      isRead: false,
      createdAt: new Date().toISOString(),
    });
    expect(useFactoryStore.getState().unreadCount).toBeGreaterThanOrEqual(1);

    // Advance timer to fire auto toast dismiss
    vi.advanceTimersByTime(5100);
    expect(useFactoryStore.getState().toasts).toHaveLength(0);

    socketHandlers['disconnect']();
    expect(useFactoryStore.getState().connected).toBe(false);

    // Connect with different factoryId disconnects existing socket
    useFactoryStore.getState().connectSocket('jwt-1', 'f2');
    expect(mockSocketInstance.disconnect).toHaveBeenCalled();

    useFactoryStore.getState().disconnectSocket();
    expect(useFactoryStore.getState().socket).toBeNull();
    vi.useRealTimers();
  });
});
