import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockPost = vi.fn();
const mockGet = vi.fn();
const mockPatch = vi.fn();
const mockPut = vi.fn();

vi.mock('../services/api', () => ({
  api: {
    get: (...args: unknown[]) => mockGet(...args),
    post: (...args: unknown[]) => mockPost(...args),
    patch: (...args: unknown[]) => mockPatch(...args),
    put: (...args: unknown[]) => mockPut(...args),
  },
  unwrap: <T,>(res: { data: { data: T } }): T => res.data.data,
}));

// Mock WebGL 3D Canvas cleanly in JSDOM while preserving 2D fallback / DigitalTwin interactions
vi.mock('../components/digital-twin/FactoryScene3D', () => ({
  STATUS_COLORS: {
    running: '#32D583',
    warning: '#F5B942',
    critical: '#F04438',
    maintenance: '#00A9CC',
    offline: '#6B7280',
  },
  FactoryScene3D: ({ machines, onSelect }: { machines: Array<{ machineId: string; status: string }>; onSelect: (id: string) => void }) => (
    <div data-testid="mock-3d-scene">
      {machines.map((m) => (
        <button key={m.machineId} onClick={() => onSelect(m.machineId)}>
          {m.machineId}:{m.status}
        </button>
      ))}
    </div>
  ),
}));

import { LoginPage } from '../pages/LoginPage';
import { CommandCenterPage } from '../pages/CommandCenterPage';
import { DigitalTwinPage } from '../pages/DigitalTwinPage';
import { DecisionCenterPage } from '../pages/DecisionCenterPage';
import { MaintenanceCenterPage } from '../pages/MaintenanceCenterPage';
import { FactoryCopilotPage } from '../pages/FactoryCopilotPage';
import { ReportsInsightsPage } from '../pages/ReportsInsightsPage';
import { AppShell } from '../components/layout/AppShell';
import { AppRoutes } from '../App';
import { useAuthStore } from '../stores/useAuthStore';
import { useFactoryStore } from '../stores/useFactoryStore';

const sampleMachine = {
  _id: 'm1',
  machineId: 'CNC-001',
  name: 'Haas VF-4 Precision CNC Center',
  type: 'cnc' as const,
  factoryId: 'f1',
  productionLineId: 'l1',
  productionStage: 'CNC Machining',
  status: 'running' as const,
  operatingRanges: { temperature: { min: 35, max: 75, nominal: 52, unit: '°C' } },
  warningThresholds: { temperature: { max: 72 } },
  criticalThresholds: { temperature: { max: 85 } },
  currentHealth: {
    score: 91.5,
    category: 'healthy' as const,
    failureRiskScore: 14,
    failureRiskCategory: 'low' as const,
    rulHours: 450,
    rulSufficiency: 'sufficient' as const,
    lastUpdated: new Date().toISOString(),
  },
  currentTelemetry: { temperature: 53.2, vibration: 1.8, powerConsumption: 18.4 },
  configuration: {
    applicableParameters: ['temperature'],
    idealCycleTimeSec: 32,
    ratedPowerKw: 22.5,
    idlePowerKw: 3.4,
    capacityPerHour: 112,
    downstreamMachineIds: ['PRESS-001'],
    maintenanceIntervalHours: 500,
    operatingHours: 312.5,
    productionCycles: 34820,
    lastMaintenanceAt: new Date().toISOString(),
    position3D: { x: -10, y: 0, z: -2.5, rotationY: 0 },
    description: 'CNC',
  },
  maintenanceHistory: [],
};

const sampleDashboard = {
  factory: {
    _id: 'f1',
    name: 'ForgeSphere Detroit Plant 01',
    location: 'Detroit, MI',
    description: 'Test',
    status: 'operational',
    productionCapacity: 1440,
    configuration: {
      shiftHoursPerDay: 16,
      targetOeePct: 85,
      electricityRatePerKwh: 0.14,
      currency: 'USD',
      plannedDailyOutput: 1440,
      stages: ['CNC Machining'],
    },
  },
  simulation: {
    factoryId: 'f1',
    status: 'running',
    speedMultiplier: 1,
    seed: 202604,
    tickCount: 5,
    activeScenarioMode: 'normal_operation',
    machineOverrides: {},
  },
  kpis: {
    totalMachines: 1,
    runningMachines: 1,
    warningMachines: 0,
    criticalMachines: 0,
    maintenanceMachines: 0,
    offlineMachines: 0,
    averageMachineHealth: 91.5,
    factoryOee: 89.2,
    totalProductionOutput: 335,
    productionEfficiency: 76.5,
    energyConsumptionKwh: 12.4,
    activeAnomalies: 0,
    highRiskMachines: 0,
    pendingMaintenanceWorkOrders: 1,
    pendingRecommendations: 1,
  },
  machines: [sampleMachine],
  production: {
    plannedProduction: 480,
    actualProduction: 335,
    goodComponents: 330,
    rejectedComponents: 5,
    productionEfficiencyPct: 76.5,
    targetCompletionPct: 76.5,
    throughputPerHour: 108,
    oee: { availability: 98, performance: 95, quality: 96, oee: 89.2, explanation: 'OEE' },
    primaryBottleneck: null,
    bottlenecks: [],
    affectedStages: [],
    orders: [],
    stages: [],
  },
  energy: {
    totalEnergyKwh: 12.4,
    totalIdleEnergyKwh: 1.1,
    totalGoodUnits: 330,
    factoryEnergyPerUnitKwh: 0.037,
    estimatedEnergyCost: 1.74,
    peakDemandKw: 18.4,
    machineBreakdown: [],
    opportunities: [],
    forecast: [],
    forecastAssumptions: [],
    forecastLimitations: '',
  },
  activeAnomalies: [],
  recentNotifications: [],
  timestamp: new Date().toISOString(),
};

function renderWithQuery(ui: React.ReactNode, initialRoute = '/') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialRoute]}>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe('ForgeSphere Frontend UI Workflows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      user: { id: 'u1', name: 'Admin User', email: 'admin@forgesphere.local', role: 'Admin' },
      accessToken: 'test-token',
      isLoading: false,
      error: null,
    });
    useFactoryStore.setState({
      machinesById: {},
      simulation: null,
      notifications: [],
      unreadCount: 0,
      toasts: [],
    });
  });

  it('fills demo login credentials and authenticates user', async () => {
    mockPost.mockResolvedValueOnce({
      data: {
        data: {
          user: { id: 'u1', name: 'Admin', email: 'admin@forgesphere.local', role: 'Admin' },
          accessToken: 'tok123',
          refreshToken: 'ref123',
        },
      },
    });
    renderWithQuery(
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<div>Dashboard Home</div>} />
      </Routes>,
      '/login'
    );
    fireEvent.click(screen.getByText('Admin'));
    fireEvent.click(screen.getByRole('button', { name: /Access Control Room/i }));
    await waitFor(() => expect(mockPost).toHaveBeenCalledWith('/auth/login', expect.anything()));
  });

  it('loads Command Center KPIs and executes simulation pause/scenario controls', async () => {
    mockGet.mockResolvedValue({ data: { data: sampleDashboard } });
    mockPost.mockResolvedValue({ data: { data: {} } });

    renderWithQuery(<CommandCenterPage />);
    expect(await screen.findByText('ForgeSphere Detroit Plant 01')).toBeInTheDocument();
    expect(screen.getByText('89.2%')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Pause/i }));
    await waitFor(() => expect(mockPost).toHaveBeenCalledWith('/simulation/pause', { factoryId: 'f1' }));

    fireEvent.click(screen.getByRole('button', { name: /Apply Condition/i }));
    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith('/simulation/scenarios', expect.objectContaining({ machineId: 'CNC-001' }))
    );
  });

  it('falls back to 2D schematic without WebGL, synchronizes Digital Twin status, and toggles 3D view', async () => {
    mockGet.mockImplementation((url: string) => {
      if (url.includes('/machines/CNC-001')) {
        return Promise.resolve({ data: { data: { anomalies: [], latestRulRecord: null } } });
      }
      return Promise.resolve({ data: { data: sampleDashboard } });
    });

    renderWithQuery(<DigitalTwinPage />);
    expect(await screen.findByText('Interactive Factory Digital Twin')).toBeInTheDocument();
    // JSDOM has no WebGL -> automatically activates 2D schematic fallback
    expect(await screen.findByText('2D Interactive Schematic Digital Twin')).toBeInTheDocument();

    // Switch to 3D mode and simulate real-time Socket.IO status update in Zustand store
    fireEvent.click(screen.getByRole('button', { name: '3D' }));
    expect(await screen.findByTestId('mock-3d-scene')).toBeInTheDocument();

    useFactoryStore.setState({
      machinesById: {
        'CNC-001': { ...sampleMachine, status: 'warning' },
      },
    });

    await waitFor(() => expect(screen.getByText('CNC-001:warning')).toBeInTheDocument());
  });

  it('approves recommendation and completes maintenance work order', async () => {
    const rec = {
      _id: 'r1',
      recommendationId: 'REC-CNC-1',
      title: 'Inspect CNC-001 vibration',
      category: 'Predictive maintenance',
      priority: 'high',
      machineId: 'CNC-001',
      evidence: { healthScore: 65, failureRiskScore: 72 },
      explanation: 'High vibration',
      suggestedAction: 'Inspect bearing',
      expectedImpact: 'Prevent stoppage',
      status: 'Pending',
      statusHistory: [],
      createdAt: new Date().toISOString(),
    };
    mockGet.mockResolvedValue({ data: { data: [rec] } });
    mockPatch.mockResolvedValue({ data: { data: { ...rec, status: 'Approved' } } });

    renderWithQuery(<DecisionCenterPage />);
    expect(await screen.findByText('Inspect CNC-001 vibration')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Approve & Schedule WO/i }));
    await waitFor(() =>
      expect(mockPatch).toHaveBeenCalledWith(
        '/recommendations/REC-CNC-1/status',
        expect.objectContaining({ status: 'Approved', createWorkOrder: true })
      )
    );

    const wo = {
      _id: 'w1',
      workOrderId: 'WO-2026-88',
      machineId: 'CNC-001',
      machineName: 'CNC',
      maintenanceType: 'predictive',
      priority: 'high',
      description: 'Inspect bearing',
      recommendedAction: 'Calibrate',
      assignedTechnician: 'Vikram Patel',
      scheduledDate: new Date().toISOString(),
      estimatedDurationMinutes: 60,
      status: 'In Progress',
      completionNotes: '',
      maintenanceResetApplied: false,
      statusHistory: [],
      createdAt: new Date().toISOString(),
    };
    mockGet.mockImplementation((url: string) =>
      Promise.resolve({ data: { data: url.includes('/machines') ? [sampleMachine] : [wo] } })
    );
    mockPatch.mockResolvedValue({ data: { data: { ...wo, status: 'Completed' } } });

    renderWithQuery(<MaintenanceCenterPage />);
    expect(await screen.findByText('WO-2026-88')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Complete Work Order/i }));
    fireEvent.click(screen.getByRole('button', { name: /Confirm Completion/i }));
    await waitFor(() =>
      expect(mockPatch).toHaveBeenCalledWith(
        '/maintenance/WO-2026-88/status',
        expect.objectContaining({ status: 'Completed' })
      )
    );
  });

  it('sends question to Factory Copilot and filters/generates Reports', async () => {
    mockGet.mockResolvedValue({ data: { data: [] } });
    mockPost.mockResolvedValue({
      data: {
        data: {
          conversationId: 'COP-1',
          reply: 'CNC-001 shows elevated vibration (4.2 mm/s) affecting downstream stages.',
          toolCallsExecuted: [{ name: 'get_machine_health', arguments: { machineId: 'CNC-001' } }],
          tokenUsage: { totalTokens: 120 },
          dataTimestamp: new Date().toISOString(),
        },
      },
    });

    renderWithQuery(<FactoryCopilotPage />);
    const promptBtn = await screen.findByText('Why is CNC-001 at risk, and how will it affect production?');
    fireEvent.click(promptBtn);
    expect(
      await screen.findByText(/CNC-001 shows elevated vibration/i)
    ).toBeInTheDocument();

    mockGet.mockImplementation((url: string) =>
      Promise.resolve({ data: { data: url.includes('/machines') ? [sampleMachine] : [] } })
    );
    mockPost.mockResolvedValue({
      data: {
        data: {
          reportId: 'RPT-1',
          title: 'Factory Performance Report',
          reportType: 'factory_performance',
          dateRange: { preset: 'weekly', startDate: new Date().toISOString(), endDate: new Date().toISOString() },
          summaryMetrics: { averageMachineHealth: 91.5 },
          rows: [{ machineId: 'CNC-001', healthScore: 91.5 }],
          notes: [],
          generatedBy: 'admin@forgesphere.local',
          createdAt: new Date().toISOString(),
        },
      },
    });

    renderWithQuery(<ReportsInsightsPage />);
    const genBtn = await screen.findByRole('button', { name: /Generate Report/i });
    fireEvent.click(genBtn);
    expect(await screen.findByText('Factory Performance Report')).toBeInTheDocument();
  });

  it('toggles mobile navigation drawer and mobile search bar in AppShell', async () => {
    renderWithQuery(
      <Routes>
        <Route path="/" element={<AppShell />}>
          <Route index element={<div>Home View</div>} />
        </Route>
      </Routes>,
      '/'
    );

    expect(screen.getByText('Home View')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Open navigation/i }));
    expect(await screen.findByRole('button', { name: /Close navigation/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Toggle search/i }));
    const searchInputs = screen.getAllByPlaceholderText(/Search machine \(CNC-001\) or module/i);
    expect(searchInputs.length).toBeGreaterThanOrEqual(2);
  });

  it('keeps user authenticated across page refresh while hydrating /auth/me', async () => {
    localStorage.setItem('forgesphere_access_token', 'persisted-jwt');
    useAuthStore.setState({
      user: null,
      accessToken: 'persisted-jwt',
      isLoading: false,
      isHydrating: true,
      error: null,
    });

    mockGet.mockImplementation((url: string) => {
      if (url === '/auth/me') {
        return Promise.resolve({
          data: { data: { id: 'u1', name: 'Admin User', email: 'admin@forgesphere.local', role: 'Admin' } },
        });
      }
      if (url === '/factories') {
        return Promise.resolve({ data: { data: [{ _id: 'f1' }] } });
      }
      return Promise.resolve({ data: { data: sampleDashboard } });
    });

    renderWithQuery(<AppRoutes />, '/');
    expect(await screen.findByText('ForgeSphere Detroit Plant 01')).toBeInTheDocument();
    localStorage.removeItem('forgesphere_access_token');
  });
});
