import React, { Component, ErrorInfo, ReactNode, Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import {
  Box,
  Layers,
  Maximize2,
  Minimize2,
  RotateCcw,
  Wrench,
  X,
} from 'lucide-react';
import { api, unwrap } from '../services/api';
import { DashboardOverview, MachineItem } from '../types';
import { useFactoryStore } from '../stores/useFactoryStore';
import { FactoryMap2D } from '../components/digital-twin/FactoryMap2D';
import { StatusBadge } from '../components/common/StatusBadge';
import { ErrorBanner, LoadingState } from '../components/common/UiFeedback';

const FactoryScene3D = lazy(() =>
  import('../components/digital-twin/FactoryScene3D').then((m) => ({ default: m.FactoryScene3D }))
);

const TWIN_STATUS_COLORS: Record<string, string> = {
  running: '#32D583',
  warning: '#F5B942',
  critical: '#F04438',
  maintenance: '#FF8A32',
  offline: '#6E7F8D',
};

class WebGLErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: ReactNode; children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }
  componentDidCatch(_err: Error, _info: ErrorInfo) {}
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function detectWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))
    );
  } catch {
    return false;
  }
}

export const DigitalTwinPage: React.FC = () => {
  const { machinesById, hydrateMachines } = useFactoryStore(
    useShallow((s) => ({ machinesById: s.machinesById, hydrateMachines: s.hydrateMachines }))
  );
  const [selectedId, setSelectedId] = useState<string | null>('CNC-001');
  const [viewMode, setViewMode] = useState<'3d' | '2d'>(() => (detectWebGL() ? '3d' : '2d'));
  const [zoneFilter, setZoneFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [fullscreen, setFullscreen] = useState(false);
  const [cameraResetKey, setCameraResetKey] = useState(0);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (fullscreen) setFullscreen(false);
        else setSelectedId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreen]);

  const overviewQuery = useQuery({
    queryKey: ['dashboard-overview'],
    queryFn: async () => unwrap<DashboardOverview>(await api.get('/dashboard/overview')),
    refetchInterval: 10000,
  });

  useEffect(() => {
    if (overviewQuery.data) {
      hydrateMachines(overviewQuery.data.machines);
    }
  }, [overviewQuery.data, hydrateMachines]);

  const machines: MachineItem[] = useMemo(() => {
    const storeList = Object.values(machinesById);
    if (storeList.length > 0) {
      return storeList.sort((a, b) => a.machineId.localeCompare(b.machineId));
    }
    return overviewQuery.data?.machines ?? [];
  }, [machinesById, overviewQuery.data]);

  const selectedMachine = useMemo(
    () => machines.find((m) => m.machineId === selectedId) || null,
    [machines, selectedId]
  );

  const machineDetailQuery = useQuery({
    queryKey: ['twin-machine-detail', selectedId],
    queryFn: async () =>
      unwrap<{
        anomalies: Array<{ anomalyId: string; parameter: string; severity: string; explanation: string }>;
        latestRulRecord: { estimatedHours: number | null; dataSufficiency: string } | null;
      }>(await api.get(`/machines/${selectedId}`)),
    enabled: Boolean(selectedId),
    refetchInterval: 6000,
  });

  if (overviewQuery.isLoading && machines.length === 0) return <LoadingState />;
  if (overviewQuery.error && machines.length === 0) {
    return (
      <ErrorBanner
        message="Unable to load Digital Twin state."
        onRetry={() => void overviewQuery.refetch()}
      />
    );
  }

  const stages = Array.from(new Set(machines.map((m) => m.productionStage)));

  return (
    <div
      className={`flex flex-col gap-3 sm:gap-4 ${
        fullscreen
          ? 'fixed inset-0 z-50 h-[100dvh] bg-[#101418] p-3 sm:p-4'
          : 'min-h-[calc(100dvh-7.5rem)] lg:h-[calc(100dvh-8rem)]'
      }`}
    >
      {/* Top Toolbar */}
      <div className="scada-panel flex flex-col gap-3 px-3 py-2.5 sm:px-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F3F6F8]">
            <Box className="h-4 w-4 text-[#00D5FF]" />
            <span>Interactive Factory Digital Twin</span>
          </div>
          <div className="hidden sm:flex flex-wrap items-center gap-2 text-[11px]">
            {(['running', 'warning', 'critical', 'maintenance', 'offline'] as const).map((st) => (
              <span key={st} className="flex items-center gap-1 text-[#9BAAB6] capitalize">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: TWIN_STATUS_COLORS[st] }}
                />
                {st}
              </span>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Production Zone Filter"
            value={zoneFilter}
            onChange={(e) => setZoneFilter(e.target.value)}
            className="min-w-0 flex-1 sm:flex-initial rounded border border-[#34414C] bg-[#101418] px-2.5 py-1.5 text-xs text-[#F3F6F8]"
          >
            <option value="all">All 7 Stages</option>
            {stages.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <select
            aria-label="Status Filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-w-0 flex-1 sm:flex-initial rounded border border-[#34414C] bg-[#101418] px-2.5 py-1.5 text-xs text-[#F3F6F8]"
          >
            <option value="all">All Statuses</option>
            <option value="running">Running</option>
            <option value="warning">Warning</option>
            <option value="critical">Critical</option>
            <option value="maintenance">Maintenance</option>
            <option value="offline">Offline</option>
          </select>

          <div className="flex rounded border border-[#34414C] bg-[#101418] p-0.5 text-xs" role="group" aria-label="Digital Twin projection mode">
            <button
              type="button"
              onClick={() => setViewMode('3d')}
              aria-pressed={viewMode === '3d'}
              className={`rounded px-2.5 py-1 font-medium ${
                viewMode === '3d' ? 'bg-[#00D5FF] text-[#101418]' : 'text-[#9BAAB6]'
              }`}
            >
              3D
            </button>
            <button
              type="button"
              onClick={() => setViewMode('2d')}
              aria-pressed={viewMode === '2d'}
              className={`rounded px-2.5 py-1 font-medium ${
                viewMode === '2d' ? 'bg-[#00D5FF] text-[#101418]' : 'text-[#9BAAB6]'
              }`}
            >
              2D
            </button>
          </div>

          {viewMode === '3d' && (
            <button
              type="button"
              onClick={() => setCameraResetKey((k) => k + 1)}
              className="flex items-center gap-1 rounded border border-[#34414C] bg-[#202830] px-2.5 py-1 text-xs text-[#F3F6F8] hover:border-[#00D5FF]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Reset View
            </button>
          )}

          <button
            type="button"
            onClick={() => setFullscreen((f) => !f)}
            className="rounded border border-[#34414C] bg-[#202830] p-1.5 text-[#9BAAB6] hover:text-[#F3F6F8]"
            title="Toggle fullscreen"
            aria-label={fullscreen ? 'Exit fullscreen view' : 'Enter fullscreen view'}
            aria-pressed={fullscreen}
          >
            {fullscreen ? <Minimize2 className="h-4 w-4" aria-hidden="true" /> : <Maximize2 className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {/* Main Canvas + Detail Drawer */}
      <div className="relative z-0 isolate flex min-h-0 flex-1 flex-col lg:flex-row overflow-hidden rounded-lg border border-[#34414C] bg-[#101418]">
        <div className="min-h-[340px] sm:min-h-[420px] lg:min-h-0 min-w-0 flex-1">
          {viewMode === '3d' ? (
            <WebGLErrorBoundary
              fallback={
                <FactoryMap2D
                  machines={machines}
                  selectedId={selectedId}
                  zoneFilter={zoneFilter}
                  statusFilter={statusFilter}
                  onSelect={(id) => setSelectedId(id || null)}
                />
              }
            >
              <Suspense fallback={<LoadingState label="Initializing 3D factory scene..." />}>
                <FactoryScene3D
                  machines={machines}
                  selectedId={selectedId}
                  zoneFilter={zoneFilter}
                  statusFilter={statusFilter}
                  cameraResetKey={cameraResetKey}
                  onSelect={(id) => setSelectedId(id || null)}
                />
              </Suspense>
            </WebGLErrorBoundary>
          ) : (
            <FactoryMap2D
              machines={machines}
              selectedId={selectedId}
              zoneFilter={zoneFilter}
              statusFilter={statusFilter}
              onSelect={(id) => setSelectedId(id || null)}
            />
          )}
        </div>

        {/* Slide-Over Machine Information Drawer */}
        {selectedMachine && (
          <aside
            aria-label={`${selectedMachine.machineId} details panel`}
            className="flex w-full max-h-[52dvh] lg:max-h-none lg:w-80 shrink-0 flex-col border-t lg:border-t-0 lg:border-l border-[#34414C] bg-[#171D23] p-4 overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-2 border-b border-[#34414C] pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-bold text-[#00D5FF]">
                    {selectedMachine.machineId}
                  </span>
                  <StatusBadge status={selectedMachine.status} showDot />
                </div>
                <h4 className="mt-1 text-xs font-semibold text-[#F3F6F8]">
                  {selectedMachine.name}
                </h4>
                <p className="text-[11px] text-[#9BAAB6]">{selectedMachine.productionStage}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="rounded p-1 text-[#9BAAB6] hover:text-[#F3F6F8]"
                aria-label={`Close ${selectedMachine.machineId} details`}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 font-mono text-xs">
              <div className="scada-elevated p-2 text-center">
                <div className="text-[9px] text-[#9BAAB6]">HEALTH</div>
                <div className="font-bold text-[#32D583]">
                  {selectedMachine.currentHealth.score.toFixed(1)}
                </div>
              </div>
              <div className="scada-elevated p-2 text-center">
                <div className="text-[9px] text-[#9BAAB6]">RISK</div>
                <div className="font-bold text-[#FF8A32]">
                  {selectedMachine.currentHealth.failureRiskScore}
                </div>
              </div>
              <div className="scada-elevated p-2 text-center">
                <div className="text-[9px] text-[#9BAAB6]">RUL</div>
                <div className="font-bold text-[#00D5FF]">
                  {machineDetailQuery.data?.latestRulRecord?.estimatedHours !== null &&
                  machineDetailQuery.data?.latestRulRecord?.estimatedHours !== undefined
                    ? `${machineDetailQuery.data.latestRulRecord.estimatedHours}h`
                    : 'Insuff.'}
                </div>
              </div>
            </div>

            <div className="mt-4 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9BAAB6]">
                Simulated Operating Telemetry
              </div>
              <div className="space-y-1.5 rounded bg-[#101418] p-2.5 text-xs">
                {selectedMachine.configuration.applicableParameters.map((p) => {
                  const range = selectedMachine.operatingRanges[p];
                  const val = selectedMachine.currentTelemetry?.[p];
                  return (
                    <div key={p} className="flex justify-between font-mono">
                      <span className="text-[#9BAAB6]">{p}</span>
                      <span className="text-[#F3F6F8]">
                        {val !== undefined ? Number(val).toFixed(2) : '--'} {range?.unit}
                      </span>
                    </div>
                  );
                })}
                <div className="flex justify-between font-mono border-t border-[#34414C] pt-1.5">
                  <span className="text-[#9BAAB6]">Capacity</span>
                  <span className="text-[#00D5FF]">
                    {selectedMachine.configuration.capacityPerHour} u/hr
                  </span>
                </div>
                <div className="flex justify-between font-mono">
                  <span className="text-[#9BAAB6]">Operating Hrs</span>
                  <span className="text-[#F3F6F8]">
                    {selectedMachine.configuration.operatingHours.toFixed(1)} h
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-4 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9BAAB6]">
                Recent Anomalies
              </div>
              {(machineDetailQuery.data?.anomalies || []).slice(0, 3).length === 0 ? (
                <p className="text-xs text-[#9BAAB6]">No anomalies recorded.</p>
              ) : (
                (machineDetailQuery.data?.anomalies || []).slice(0, 3).map((a) => (
                  <div key={a.anomalyId} className="rounded border border-[#34414C] bg-[#202830] p-2 text-[11px]">
                    <div className="flex justify-between font-mono">
                      <span>{a.parameter}</span>
                      <StatusBadge status={a.severity} />
                    </div>
                    <p className="mt-1 text-[#9BAAB6]">{a.explanation}</p>
                  </div>
                ))
              )}
            </div>

            <div className="mt-4 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#9BAAB6]">
                <Wrench className="h-3.5 w-3.5" /> Maintenance History
              </div>
              {selectedMachine.maintenanceHistory.slice(0, 2).map((h) => (
                <div key={h.workOrderId} className="rounded bg-[#101418] p-2 text-[11px]">
                  <div className="font-mono text-[#00D5FF]">{h.workOrderId}</div>
                  <div className="text-[#F3F6F8]">{h.notes}</div>
                  <div className="text-[10px] text-[#9BAAB6]">
                    {new Date(h.completedAt).toLocaleDateString()} · {h.performedBy}
                  </div>
                </div>
              ))}
            </div>

            <Link
              to={`/machines/${selectedMachine.machineId}`}
              className="mt-5 flex items-center justify-center gap-2 rounded bg-[#00D5FF] py-2 text-xs font-semibold text-[#101418] hover:bg-[#00A9CC]"
            >
              <Layers className="h-3.5 w-3.5" /> Full Machine Intelligence
            </Link>
          </aside>
        )}
      </div>
    </div>
  );
};
