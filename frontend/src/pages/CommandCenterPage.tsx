import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Cpu,
  Factory as FactoryIcon,
  Gauge,
  Pause,
  Play,
  RotateCcw,
  Sliders,
  Square,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, unwrap } from '../services/api';
import { DashboardOverview, MachineItem } from '../types';
import { useFactoryStore } from '../stores/useFactoryStore';
import { useAuthStore } from '../stores/useAuthStore';
import { KpiCard } from '../components/common/KpiCard';
import { StatusBadge } from '../components/common/StatusBadge';
import { ErrorBanner, LoadingState } from '../components/common/UiFeedback';

const SIM_MODE_OPTIONS = [
  { value: 'normal_operation', label: 'Normal Operation' },
  { value: 'high_production_load', label: 'High Production Load' },
  { value: 'gradual_degradation', label: 'Gradual Degradation (Temp + Vib)' },
  { value: 'abnormal_vibration', label: 'Abnormal Vibration' },
  { value: 'temperature_increase', label: 'Temperature Increase' },
  { value: 'pressure_instability', label: 'Pressure Instability' },
  { value: 'machine_failure', label: 'Machine Failure (Stoppage)' },
  { value: 'maintenance_mode', label: 'Maintenance Mode' },
  { value: 'production_bottleneck', label: 'Production Bottleneck' },
  { value: 'energy_inefficiency', label: 'Energy Inefficiency' },
];

export const CommandCenterPage: React.FC = () => {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const {
    machinesById,
    simulation,
    hydrateMachines,
    hydrateSimulation,
    hydrateNotifications,
    pushToast,
  } = useFactoryStore(
    useShallow((s) => ({
      machinesById: s.machinesById,
      simulation: s.simulation,
      hydrateMachines: s.hydrateMachines,
      hydrateSimulation: s.hydrateSimulation,
      hydrateNotifications: s.hydrateNotifications,
      pushToast: s.pushToast,
    }))
  );

  const [selectedSimMachine, setSelectedSimMachine] = useState('CNC-001');
  const [selectedSimMode, setSelectedSimMode] = useState('gradual_degradation');
  const [simBusy, setSimBusy] = useState(false);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['dashboard-overview'],
    queryFn: async () => unwrap<DashboardOverview>(await api.get('/dashboard/overview')),
    refetchInterval: 10000,
  });

  useEffect(() => {
    if (data) {
      hydrateMachines(data.machines);
      hydrateSimulation(data.simulation);
      hydrateNotifications(data.recentNotifications);
    }
  }, [data, hydrateMachines, hydrateSimulation, hydrateNotifications]);

  // Merge live Socket.IO machine updates with initial dashboard snapshot
  const liveMachines: MachineItem[] = useMemo(() => {
    const storeList = Object.values(machinesById);
    if (storeList.length > 0) {
      return storeList.sort((a, b) => a.machineId.localeCompare(b.machineId));
    }
    return data?.machines ?? [];
  }, [machinesById, data]);

  const liveKpis = useMemo(() => {
    if (!data) return null;
    if (liveMachines.length === 0) return data.kpis;
    const total = liveMachines.length;
    const running = liveMachines.filter((m) => m.status === 'running').length;
    const warning = liveMachines.filter((m) => m.status === 'warning').length;
    const critical = liveMachines.filter((m) => m.status === 'critical').length;
    const offline = liveMachines.filter((m) => m.status === 'offline').length;
    const avgHealth =
      Math.round(
        (liveMachines.reduce((s, m) => s + (m.currentHealth?.score ?? 0), 0) / total) * 10
      ) / 10;
    const highRisk = liveMachines.filter(
      (m) => (m.currentHealth?.failureRiskScore ?? 0) >= 60
    ).length;

    return {
      ...data.kpis,
      totalMachines: total,
      runningMachines: running,
      warningMachines: warning,
      criticalMachines: critical,
      offlineMachines: offline,
      averageMachineHealth: avgHealth,
      highRiskMachines: highRisk,
    };
  }, [data, liveMachines]);

  const canControl =
    user?.role &&
    ['Admin', 'Factory Manager', 'Production Manager', 'Maintenance Engineer'].includes(user.role);

  const runSimAction = async (action: 'start' | 'pause' | 'resume' | 'stop' | 'reset') => {
    if (!data?.factory?._id) return;
    setSimBusy(true);
    try {
      await api.post(`/simulation/${action}`, { factoryId: data.factory._id });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
      pushToast({
        title: `Simulation ${action.toUpperCase()}`,
        message: `Factory telemetry engine updated (${action}).`,
        severity: 'info',
      });
    } catch (err: unknown) {
      pushToast({
        title: 'Simulation Action Failed',
        message:
          (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data
            ?.error?.message || 'Permission or server error',
        severity: 'critical',
      });
    } finally {
      setSimBusy(false);
    }
  };

  const applyMachineCondition = async () => {
    if (!data?.factory?._id) return;
    setSimBusy(true);
    try {
      await api.post('/simulation/scenarios', {
        factoryId: data.factory._id,
        machineId: selectedSimMachine,
        mode: selectedSimMode,
        severity: 0.85,
        advanceTicks: 3,
      });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
      pushToast({
        title: `${selectedSimMachine} Condition Applied`,
        message: `Simulated ${selectedSimMode.replace(/_/g, ' ')} over 3 telemetry cycles.`,
        severity: selectedSimMode === 'normal_operation' ? 'success' : 'warning',
      });
    } catch {
      pushToast({
        title: 'Failed to inject condition',
        message: 'Check user role permissions.',
        severity: 'critical',
      });
    } finally {
      setSimBusy(false);
    }
  };

  const changeSpeed = async (speedMultiplier: number) => {
    if (!data?.factory?._id) return;
    try {
      await api.put('/simulation/config', {
        factoryId: data.factory._id,
        speedMultiplier,
      });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
    } catch {
      // ignore
    }
  };

  if (isLoading) return <LoadingState />;
  if (error || !data || !liveKpis) {
    return (
      <ErrorBanner
        message="Unable to load Command Center overview. Ensure Express backend and MongoDB are running."
        onRetry={() => void refetch()}
      />
    );
  }

  const prod = data.production;
  const energy = data.energy;

  return (
    <div className="space-y-6">
      {/* Header Banner + Simulation Orchestrator */}
      <div className="scada-panel flex flex-col gap-4 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <FactoryIcon className="h-4 w-4 text-[#00D5FF]" />
            <h2 className="text-base font-semibold text-[#F3F6F8]">{data.factory.name}</h2>
            <StatusBadge status={data.factory.status} showDot />
            <span className="rounded border border-[#34414C] bg-[#101418] px-2 py-0.5 text-[10px] font-mono text-[#00D5FF]">
              SIMULATED INDUSTRIAL TELEMETRY
            </span>
          </div>
          <p className="mt-1 text-xs text-[#9BAAB6]">
            {data.factory.location} · Line Availability:{' '}
            <span className="font-mono text-[#F3F6F8]">{prod.oee.availability}%</span> · Tick #
            <span className="font-mono text-[#F3F6F8]">{simulation?.tickCount ?? 0}</span>
          </p>
        </div>

        {/* Simulation Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-md border border-[#34414C] bg-[#101418] p-1">
            <button
              disabled={!canControl || simBusy}
              onClick={() =>
                void runSimAction(simulation?.status === 'paused' ? 'resume' : 'start')
              }
              className="flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium text-[#32D583] hover:bg-[#202830] disabled:opacity-40"
            >
              <Play className="h-3.5 w-3.5" /> Start
            </button>
            <button
              disabled={!canControl || simBusy}
              onClick={() => void runSimAction('pause')}
              className="flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium text-[#F5B942] hover:bg-[#202830] disabled:opacity-40"
            >
              <Pause className="h-3.5 w-3.5" /> Pause
            </button>
            <button
              disabled={!canControl || simBusy}
              onClick={() => void runSimAction('stop')}
              className="flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium text-[#F04438] hover:bg-[#202830] disabled:opacity-40"
            >
              <Square className="h-3.5 w-3.5" /> Stop
            </button>
            <button
              disabled={!canControl || simBusy}
              onClick={() => void runSimAction('reset')}
              className="flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium text-[#9BAAB6] hover:bg-[#202830] disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>
          </div>

          <select
            aria-label="Simulation speed multiplier"
            value={simulation?.speedMultiplier ?? 1}
            disabled={!canControl}
            onChange={(e) => void changeSpeed(Number(e.target.value))}
            className="rounded border border-[#34414C] bg-[#101418] px-2.5 py-1.5 text-xs font-mono text-[#F3F6F8] focus:border-[#00D5FF] focus:outline-none"
            title="Simulation speed"
          >
            <option value={0.5}>0.5x Speed</option>
            <option value={1}>1x Speed</option>
            <option value={2}>2x Speed</option>
            <option value={5}>5x Speed</option>
          </select>
        </div>
      </div>

      {/* Condition Injection Control Bar */}
      {canControl && (
        <div className="scada-elevated flex flex-col gap-3 px-4 py-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex items-start sm:items-center gap-2 text-xs text-[#9BAAB6]">
            <Sliders className="mt-0.5 sm:mt-0 h-4 w-4 shrink-0 text-[#FF8A32]" />
            <span>
              <span className="font-semibold text-[#F3F6F8]">Machine Scenario Injector: </span>
              Inject realistic faults or load regimes directly into the simulation engine.
            </span>
          </div>
          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
            <select
              aria-label="Target machine for scenario injection"
              value={selectedSimMachine}
              onChange={(e) => setSelectedSimMachine(e.target.value)}
              className="min-w-0 rounded border border-[#34414C] bg-[#101418] px-2.5 py-1.5 text-xs text-[#F3F6F8]"
            >
              {liveMachines.map((m) => (
                <option key={m.machineId} value={m.machineId}>
                  {m.machineId} — {m.productionStage}
                </option>
              ))}
            </select>
            <select
              aria-label="Simulated condition mode"
              value={selectedSimMode}
              onChange={(e) => setSelectedSimMode(e.target.value)}
              className="min-w-0 rounded border border-[#34414C] bg-[#101418] px-2.5 py-1.5 text-xs text-[#F3F6F8]"
            >
              {SIM_MODE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={simBusy}
              onClick={() => void applyMachineCondition()}
              className="rounded bg-[#FF8A32] px-3 py-1.5 text-xs font-semibold text-[#101418] hover:bg-[#FF8A32]/90 disabled:opacity-50"
            >
              {simBusy ? 'Applying...' : 'Apply Condition'}
            </button>
          </div>
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <KpiCard
          label="Machine Fleet Status"
          value={`${liveKpis.runningMachines}/${liveKpis.totalMachines} Run`}
          sublabel={`${liveKpis.warningMachines} Warn · ${liveKpis.criticalMachines} Crit · ${liveKpis.offlineMachines} Off`}
          icon={Cpu}
          accent={
            liveKpis.criticalMachines > 0 || liveKpis.offlineMachines > 0
              ? 'red'
              : liveKpis.warningMachines > 0
              ? 'yellow'
              : 'green'
          }
        />
        <KpiCard
          label="Average Machine Health"
          value={`${liveKpis.averageMachineHealth}%`}
          sublabel={`${liveKpis.highRiskMachines} high-risk machine(s)`}
          icon={Activity}
          accent={
            liveKpis.averageMachineHealth >= 80
              ? 'green'
              : liveKpis.averageMachineHealth >= 60
              ? 'yellow'
              : 'red'
          }
        />
        <KpiCard
          label="Factory OEE"
          value={`${liveKpis.factoryOee}%`}
          sublabel={`Avail ${prod.oee.availability}% · Perf ${prod.oee.performance}%`}
          icon={Gauge}
          accent="cyan"
        />
        <KpiCard
          label="Production Output"
          value={liveKpis.totalProductionOutput.toLocaleString()}
          sublabel={`${liveKpis.productionEfficiency}% of ${prod.plannedProduction} planned`}
          icon={FactoryIcon}
          accent="cyan"
        />
        <KpiCard
          label="Energy & Alerts"
          value={`${liveKpis.energyConsumptionKwh.toFixed(1)} kWh`}
          sublabel={`${liveKpis.activeAnomalies} anomalies · ${liveKpis.pendingMaintenanceWorkOrders} open WOs`}
          icon={liveKpis.activeAnomalies > 0 ? AlertTriangle : Zap}
          accent={liveKpis.activeAnomalies > 0 ? 'orange' : 'green'}
        />
      </div>

      {/* Machine Health Overview Table */}
      <div className="scada-panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#34414C] px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold text-[#F3F6F8]">Machine Health Overview</h3>
            <p className="text-xs text-[#9BAAB6]">
              Live per-machine telemetry, weighted health scores, and rule-based risk indices
            </p>
          </div>
          <Link
            to="/digital-twin"
            className="flex items-center gap-1.5 text-xs font-medium text-[#00D5FF] hover:underline"
          >
            Open 3D Digital Twin <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-[780px] w-full text-left text-xs">
            <caption className="sr-only">Real-time machine health and telemetry overview</caption>
            <thead className="border-b border-[#34414C] bg-[#202830] text-[11px] uppercase tracking-wider text-[#9BAAB6]">
              <tr>
                <th scope="col" className="px-4 py-3">Machine</th>
                <th scope="col" className="px-4 py-3">Stage</th>
                <th scope="col" className="px-4 py-3">State</th>
                <th scope="col" className="px-4 py-3">Health</th>
                <th scope="col" className="px-4 py-3">Rule Risk</th>
                <th scope="col" className="px-4 py-3">Key Telemetry</th>
                <th scope="col" className="px-4 py-3">Latest Anomaly</th>
                <th scope="col" className="px-4 py-3">Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#34414C]/60">
              {liveMachines.map((m) => (
                <tr key={m.machineId} className="hover:bg-[#202830]/60">
                  <td className="px-4 py-3">
                    <Link
                      to={`/machines/${m.machineId}`}
                      className="font-mono font-semibold text-[#00D5FF] hover:underline"
                    >
                      {m.machineId}
                    </Link>
                    <div className="text-[11px] text-[#9BAAB6]">{m.name}</div>
                  </td>
                  <td className="px-4 py-3 text-[#F3F6F8]">{m.productionStage}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={m.status} showDot />
                  </td>
                  <td className="px-4 py-3 font-mono font-semibold">
                    <span
                      className={
                        m.currentHealth.score >= 80
                          ? 'text-[#32D583]'
                          : m.currentHealth.score >= 55
                          ? 'text-[#F5B942]'
                          : 'text-[#F04438]'
                      }
                    >
                      {m.currentHealth.score.toFixed(1)}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-mono text-[#F3F6F8]">
                      {m.currentHealth.failureRiskScore}/100
                    </span>{' '}
                    <StatusBadge status={m.currentHealth.failureRiskCategory} className="ml-1" />
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-[#9BAAB6]">
                    {m.currentTelemetry?.temperature !== undefined &&
                      `T:${Number(m.currentTelemetry.temperature).toFixed(1)}°C `}
                    {m.currentTelemetry?.vibration !== undefined &&
                      `V:${Number(m.currentTelemetry.vibration).toFixed(2)} `}
                    {m.currentTelemetry?.pressure !== undefined &&
                      `P:${Number(m.currentTelemetry.pressure).toFixed(1)}bar `}
                    {m.currentTelemetry?.powerConsumption !== undefined &&
                      `⚡${Number(m.currentTelemetry.powerConsumption).toFixed(1)}kW`}
                  </td>
                  <td className="px-4 py-3 max-w-[220px]">
                    {m.latestAnomaly ? (
                      <div className="truncate text-[11px] text-[#F5B942]">
                        {m.latestAnomaly.parameter}: {m.latestAnomaly.observedValue} (
                        {m.latestAnomaly.severity})
                      </div>
                    ) : (
                      <span className="text-[11px] text-[#9BAAB6]">None active</span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-[#9BAAB6]">
                    {m.currentHealth.lastUpdated
                      ? new Date(m.currentHealth.lastUpdated).toLocaleTimeString()
                      : '--'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Production + Energy + Alerts Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Production Overview */}
        <div className="scada-panel p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#F3F6F8]">Production Overview</h3>
            <Link to="/production" className="text-xs text-[#00D5FF] hover:underline">
              Details
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="scada-elevated p-3">
              <div className="text-[#9BAAB6]">Planned / Actual</div>
              <div className="mt-1 font-mono text-base font-bold text-[#F3F6F8]">
                {prod.actualProduction} / {prod.plannedProduction}
              </div>
            </div>
            <div className="scada-elevated p-3">
              <div className="text-[#9BAAB6]">Throughput</div>
              <div className="mt-1 font-mono text-base font-bold text-[#00D5FF]">
                {prod.throughputPerHour} u/hr
              </div>
            </div>
            <div className="scada-elevated p-3">
              <div className="text-[#9BAAB6]">Rejected Units</div>
              <div className="mt-1 font-mono text-base font-bold text-[#FF8A32]">
                {prod.rejectedComponents}
              </div>
            </div>
            <div className="scada-elevated p-3">
              <div className="text-[#9BAAB6]">Quality Yield</div>
              <div className="mt-1 font-mono text-base font-bold text-[#32D583]">
                {prod.oee.quality}%
              </div>
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs text-[#9BAAB6]">
              <span>Production Target Progress</span>
              <span className="font-mono text-[#F3F6F8]">{prod.targetCompletionPct}%</span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#101418]">
              <div
                className="h-full bg-[#00D5FF] transition-all"
                style={{ width: `${Math.min(100, prod.targetCompletionPct)}%` }}
              />
            </div>
          </div>

          {prod.primaryBottleneck && (
            <div className="rounded border border-[#FF8A32]/40 bg-[#FF8A32]/10 p-3 text-xs">
              <div className="font-semibold text-[#FF8A32]">
                Bottleneck Watch: {String(prod.primaryBottleneck.machineId)} (
                {String(prod.primaryBottleneck.productionStage)})
              </div>
              <p className="mt-1 text-[#9BAAB6]">
                {String(prod.primaryBottleneck.expectedProductionImpact)}
              </p>
            </div>
          )}
        </div>

        {/* Energy Overview */}
        <div className="scada-panel p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#F3F6F8]">Energy Overview</h3>
            <Link to="/energy" className="text-xs text-[#00D5FF] hover:underline">
              Details
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="scada-elevated p-3">
              <div className="text-[#9BAAB6]">Total Energy</div>
              <div className="mt-1 font-mono text-base font-bold text-[#F3F6F8]">
                {energy.totalEnergyKwh.toFixed(2)} kWh
              </div>
            </div>
            <div className="scada-elevated p-3">
              <div className="text-[#9BAAB6]">Energy / Unit</div>
              <div className="mt-1 font-mono text-base font-bold text-[#00D5FF]">
                {energy.factoryEnergyPerUnitKwh !== null
                  ? `${energy.factoryEnergyPerUnitKwh.toFixed(3)} kWh`
                  : 'N/A'}
              </div>
            </div>
            <div className="scada-elevated p-3">
              <div className="text-[#9BAAB6]">Peak Demand</div>
              <div className="mt-1 font-mono text-base font-bold text-[#FF8A32]">
                {energy.peakDemandKw.toFixed(1)} kW
              </div>
            </div>
            <div className="scada-elevated p-3">
              <div className="text-[#9BAAB6]">Idle Energy</div>
              <div className="mt-1 font-mono text-base font-bold text-[#F5B942]">
                {energy.totalIdleEnergyKwh.toFixed(2)} kWh
              </div>
            </div>
          </div>

          <div
            className="h-44 w-full"
            role="region"
            aria-label="Energy consumption vs idle energy bar chart by machine"
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={energy.machineBreakdown}>
                <CartesianGrid strokeDasharray="3 3" stroke="#34414C" vertical={false} />
                <XAxis dataKey="machineId" stroke="#9BAAB6" fontSize={10} />
                <YAxis stroke="#9BAAB6" fontSize={10} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#202830',
                    borderColor: '#34414C',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="totalEnergyKwh" name="Total kWh" fill="#00D5FF" radius={[3, 3, 0, 0]} />
                <Bar dataKey="idleEnergyKwh" name="Idle kWh" fill="#FF8A32" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Alerts & Operational Activity */}
        <div className="scada-panel flex flex-col p-4">
          <div className="flex items-center justify-between pb-3">
            <h3 className="text-sm font-semibold text-[#F3F6F8]">Alerts & Live Activity</h3>
            <Link to="/decisions" className="text-xs text-[#00D5FF] hover:underline">
              Decision Center
            </Link>
          </div>
          <div className="flex-1 space-y-2.5 overflow-y-auto max-h-72 pr-1">
            {data.activeAnomalies.length === 0 && data.recentNotifications.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#9BAAB6]">
                All monitored industrial cells operating within expected statistical bounds.
              </p>
            ) : (
              <>
                {data.activeAnomalies.map((a) => (
                  <div
                    key={a.anomalyId}
                    className="rounded border border-[#F5B942]/35 bg-[#202830] p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 font-mono font-semibold text-[#F3F6F8]">
                        <AlertOctagon className="h-3.5 w-3.5 text-[#F5B942]" />
                        {a.machineId} · {a.parameter}
                      </span>
                      <StatusBadge status={a.severity} />
                    </div>
                    <p className="mt-1 text-[11px] text-[#9BAAB6]">{a.explanation}</p>
                    <div className="mt-1 flex justify-between font-mono text-[10px] text-[#9BAAB6]">
                      <span>Method: {a.detectionMethod}</span>
                      <span>Hits: {a.occurrenceCount}</span>
                    </div>
                  </div>
                ))}
                {data.recentNotifications.slice(0, 5).map((n) => (
                  <div
                    key={n._id}
                    className="rounded border border-[#34414C] bg-[#101418]/70 p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 font-medium text-[#F3F6F8]">
                        <Wrench className="h-3.5 w-3.5 text-[#00D5FF]" />
                        {n.title}
                      </span>
                      <StatusBadge status={n.severity} />
                    </div>
                    <p className="mt-1 text-[11px] text-[#9BAAB6]">{n.message}</p>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
