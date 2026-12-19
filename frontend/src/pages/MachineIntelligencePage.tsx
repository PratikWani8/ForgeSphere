import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cpu,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, unwrap } from '../services/api';
import { AnomalyItem, MachineItem } from '../types';
import { StatusBadge } from '../components/common/StatusBadge';
import { EmptyState, ErrorBanner, LoadingState } from '../components/common/UiFeedback';

interface IntelligenceOverview {
  leaderboard: MachineItem[];
  activeAnomalies: AnomalyItem[];
  methods: {
    mlModelsTrained: boolean;
    methods: Array<{ module: string; technique: string; trainingRequired: boolean }>;
  };
}

interface MachineFullDetails {
  machine: MachineItem;
  telemetry: Array<Record<string, number | string>>;
  latestHealthRecord: {
    healthScore: number;
    healthCategory: string;
    contributingFactors: Array<{
      parameter: string;
      impact: string;
      deduction: number;
      detail?: string;
    }>;
    calculationExplanation: string;
    calculationVersion: string;
  } | null;
  healthHistory: Array<{ healthScore: number; timestamp: string }>;
  latestRiskRecord: {
    riskScore: number;
    riskCategory: string;
    riskType: string;
    contributingFactors: string[];
    recommendedAction: string;
  } | null;
  riskHistory: Array<{ riskScore: number; timestamp: string }>;
  latestRulRecord: {
    estimatedHours: number | null;
    degradationRatePerHour: number;
    degradationTrend: string;
    assumptions: string[];
    dataSufficiency: string;
    uncertaintyDescription: string;
  } | null;
  anomalies: AnomalyItem[];
}

export const MachineIntelligencePage: React.FC = () => {
  const { machineId } = useParams<{ machineId?: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [selectedId, setSelectedId] = useState(machineId || 'CNC-001');
  const [analyzing, setAnalyzing] = useState(false);

  useEffect(() => {
    if (machineId) setSelectedId(machineId.toUpperCase());
  }, [machineId]);

  const overviewQuery = useQuery({
    queryKey: ['intelligence-overview'],
    queryFn: async () => unwrap<IntelligenceOverview>(await api.get('/intelligence/overview')),
    refetchInterval: 8000,
  });

  const detailQuery = useQuery({
    queryKey: ['machine-details', selectedId],
    queryFn: async () => unwrap<MachineFullDetails>(await api.get(`/machines/${selectedId}`)),
    enabled: Boolean(selectedId),
    refetchInterval: 6000,
  });

  const triggerManualAnalysis = async () => {
    setAnalyzing(true);
    try {
      await api.post(`/intelligence/analyze/${selectedId}`);
      await queryClient.invalidateQueries({ queryKey: ['machine-details', selectedId] });
      await queryClient.invalidateQueries({ queryKey: ['intelligence-overview'] });
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAnomalyAction = async (anomalyId: string, status: 'acknowledged' | 'resolved') => {
    await api.patch(`/intelligence/anomalies/${anomalyId}/status`, { status });
    await queryClient.invalidateQueries({ queryKey: ['intelligence-overview'] });
    await queryClient.invalidateQueries({ queryKey: ['machine-details', selectedId] });
  };

  if (overviewQuery.isLoading) return <LoadingState />;
  if (overviewQuery.error || !overviewQuery.data) {
    return (
      <ErrorBanner
        message="Unable to load Machine Intelligence overview."
        onRetry={() => void overviewQuery.refetch()}
      />
    );
  }

  const overview = overviewQuery.data;
  const details = detailQuery.data;

  const combinedTrend = (details?.healthHistory || []).map((h, idx) => ({
    time: new Date(h.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    health: h.healthScore,
    risk: details?.riskHistory?.[idx]?.riskScore ?? null,
  }));

  const telemetrySeries = (details?.telemetry || []).map((t) => ({
    time: t.timestamp
      ? new Date(String(t.timestamp)).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      : '',
    temperature: typeof t.temperature === 'number' ? t.temperature : null,
    vibration: typeof t.vibration === 'number' ? t.vibration : null,
    pressure: typeof t.pressure === 'number' ? t.pressure : null,
    powerConsumption: typeof t.powerConsumption === 'number' ? t.powerConsumption : null,
  }));

  return (
    <div className="space-y-6">
      {/* Training-Free Intelligence Methodology Banner */}
      <div className="scada-elevated flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
        <div className="flex items-center gap-2">
          <Cpu className="h-4 w-4 text-[#00D5FF]" />
          <span className="font-semibold text-[#F3F6F8]">Training-Free Statistical Intelligence</span>
          <span className="text-[#9BAAB6]">
            · Z-Score, EWMA, Weighted Health Scoring, Rule-Based Risk & Linear RUL Estimation (Zero ML Training)
          </span>
        </div>
        <button
          type="button"
          onClick={() => void triggerManualAnalysis()}
          disabled={analyzing}
          className="flex w-full sm:w-auto items-center justify-center gap-1.5 rounded bg-[#00D5FF] px-3 py-1.5 font-semibold text-[#101418] hover:bg-[#00A9CC] disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${analyzing ? 'animate-spin' : ''}`} aria-hidden="true" />
          Re-Analyze {selectedId}
        </button>
      </div>

      {/* Machine Leaderboard + Selected Detail */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left: Health Leaderboard & High-Risk List */}
        <div className="space-y-4 xl:col-span-4">
          <div className="scada-panel p-4">
            <h3 className="text-sm font-semibold text-[#F3F6F8]">Machine Health Leaderboard</h3>
            <p className="mt-0.5 text-xs text-[#9BAAB6]">
              Sorted by lowest health score first to spotlight priority equipment.
            </p>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-1">
              {overview.leaderboard.map((m) => (
                <button
                  type="button"
                  key={m.machineId}
                  aria-pressed={selectedId === m.machineId}
                  onClick={() => {
                    setSelectedId(m.machineId);
                    navigate(`/machines/${m.machineId}`);
                  }}
                  className={`w-full rounded-md border p-3 text-left transition ${
                    selectedId === m.machineId
                      ? 'border-[#00D5FF] bg-[#202830]'
                      : 'border-[#34414C] bg-[#101418]/60 hover:bg-[#202830]/60'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-[#00D5FF]">{m.machineId}</span>
                    <StatusBadge status={m.status} showDot />
                  </div>
                  <div className="mt-1 text-xs font-medium text-[#F3F6F8]">{m.name}</div>
                  <div className="mt-2 flex items-center justify-between font-mono text-[11px]">
                    <span className="text-[#9BAAB6]">
                      Health:{' '}
                      <strong className="text-[#F3F6F8]">{m.currentHealth.score.toFixed(1)}</strong>
                    </span>
                    <span className="text-[#9BAAB6]">
                      Risk:{' '}
                      <strong className="text-[#FF8A32]">
                        {m.currentHealth.failureRiskScore}/100
                      </strong>
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Active Anomaly Timeline */}
          <div className="scada-panel p-4">
            <h3 className="text-sm font-semibold text-[#F3F6F8]">Active Anomaly Timeline</h3>
            <div className="mt-3 space-y-2.5 max-h-96 overflow-y-auto pr-1">
              {overview.activeAnomalies.length === 0 ? (
                <EmptyState
                  title="No active anomalies"
                  subtitle="Statistical monitors report normal behavior across all 6 machines."
                />
              ) : (
                overview.activeAnomalies.map((a) => (
                  <div
                    key={a.anomalyId}
                    className="rounded border border-[#34414C] bg-[#202830] p-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-[#F3F6F8]">
                        {a.machineId} · {a.parameter}
                      </span>
                      <StatusBadge status={a.severity} />
                    </div>
                    <p className="mt-1 text-[11px] text-[#9BAAB6]">{a.explanation}</p>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-[#9BAAB6]">
                      <span>
                        Obs: {a.observedValue} | Z: {a.zScore ?? '--'}
                      </span>
                      <div className="flex gap-1.5">
                        {a.status === 'active' && (
                          <button
                            onClick={() => void handleAnomalyAction(a.anomalyId, 'acknowledged')}
                            className="rounded border border-[#00D5FF]/50 px-2 py-0.5 text-[#00D5FF] hover:bg-[#00D5FF]/10"
                          >
                            Ack
                          </button>
                        )}
                        <button
                          onClick={() => void handleAnomalyAction(a.anomalyId, 'resolved')}
                          className="rounded border border-[#32D583]/50 px-2 py-0.5 text-[#32D583] hover:bg-[#32D583]/10"
                        >
                          Resolve
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Right: Deep Explainable Machine Intelligence */}
        <div className="space-y-6 xl:col-span-8">
          {detailQuery.isLoading || !details ? (
            <LoadingState label={`Loading intelligence breakdown for ${selectedId}...`} />
          ) : (
            <>
              {/* Machine Intelligence Summary Header */}
              <div className="scada-panel p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-lg font-bold text-[#00D5FF]">
                        {details.machine.machineId}
                      </span>
                      <StatusBadge status={details.machine.status} showDot />
                      <span className="rounded bg-[#202830] px-2 py-0.5 text-xs text-[#9BAAB6]">
                        {details.machine.productionStage}
                      </span>
                    </div>
                    <h2 className="mt-1 text-base font-semibold text-[#F3F6F8]">
                      {details.machine.name}
                    </h2>
                    <p className="mt-0.5 text-xs text-[#9BAAB6]">
                      {details.machine.configuration.description}
                    </p>
                  </div>
                  <div className="grid w-full grid-cols-3 gap-2 sm:flex sm:w-auto sm:gap-3 font-mono text-xs">
                    <div className="scada-elevated px-2.5 py-2 sm:px-4 sm:py-2.5 text-center">
                      <div className="text-[10px] uppercase text-[#9BAAB6]">Health Score</div>
                      <div className="mt-0.5 text-lg sm:text-xl font-bold text-[#32D583]">
                        {details.machine.currentHealth.score.toFixed(1)}
                      </div>
                    </div>
                    <div className="scada-elevated px-2.5 py-2 sm:px-4 sm:py-2.5 text-center">
                      <div className="text-[10px] uppercase text-[#9BAAB6]">Rule Risk</div>
                      <div className="mt-0.5 text-lg sm:text-xl font-bold text-[#FF8A32]">
                        {details.machine.currentHealth.failureRiskScore}
                      </div>
                    </div>
                    <div className="scada-elevated px-2.5 py-2 sm:px-4 sm:py-2.5 text-center">
                      <div className="text-[10px] uppercase text-[#9BAAB6]">Est. RUL</div>
                      <div className="mt-0.5 text-lg sm:text-xl font-bold text-[#00D5FF]">
                        {details.latestRulRecord?.estimatedHours !== null &&
                        details.latestRulRecord?.estimatedHours !== undefined
                          ? `${details.latestRulRecord.estimatedHours}h`
                          : 'Insuff.'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Live Parameters vs Thresholds */}
                <div className="mt-5 grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
                  {details.machine.configuration.applicableParameters.map((param) => {
                    const range = details.machine.operatingRanges[param];
                    const warn = details.machine.warningThresholds[param];
                    const crit = details.machine.criticalThresholds[param];
                    const val = details.machine.currentTelemetry?.[param];
                    return (
                      <div key={param} className="scada-elevated p-3 text-xs">
                        <div className="text-[10px] font-semibold uppercase text-[#9BAAB6]">
                          {param}
                        </div>
                        <div className="mt-1 font-mono text-base font-bold text-[#F3F6F8]">
                          {val !== undefined ? Number(val).toFixed(2) : '--'}{' '}
                          <span className="text-[10px] font-normal text-[#9BAAB6]">
                            {range?.unit}
                          </span>
                        </div>
                        <div className="mt-1 text-[10px] text-[#9BAAB6]">
                          Nominal: {range?.nominal} · Warn: {warn?.max ?? warn?.min ?? '--'} · Crit:{' '}
                          {crit?.max ?? crit?.min ?? '--'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Explainability Cards: Health, Failure Risk, RUL */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <div className="scada-panel p-4 text-xs space-y-2.5">
                  <div className="flex items-center gap-2 font-semibold text-[#F3F6F8]">
                    <Activity className="h-4 w-4 text-[#32D583]" />
                    <span>Health Calculation Breakdown</span>
                  </div>
                  <p className="text-[11px] text-[#9BAAB6]">
                    {details.latestHealthRecord?.calculationExplanation ||
                      'Awaiting health calculation sample.'}
                  </p>
                  <div className="space-y-1.5">
                    {(details.latestHealthRecord?.contributingFactors || []).map((f, i) => (
                      <div key={i} className="rounded bg-[#101418] p-2">
                        <div className="flex justify-between font-mono">
                          <span className="text-[#F3F6F8]">{f.parameter}</span>
                          <span className="text-[#F5B942]">-{f.deduction} pts</span>
                        </div>
                        {f.detail && <div className="mt-0.5 text-[10px] text-[#9BAAB6]">{f.detail}</div>}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="scada-panel p-4 text-xs space-y-2.5">
                  <div className="flex items-center gap-2 font-semibold text-[#F3F6F8]">
                    <ShieldAlert className="h-4 w-4 text-[#FF8A32]" />
                    <span>Rule-Based Failure Risk</span>
                  </div>
                  <p className="text-[10px] italic text-[#9BAAB6]">
                    Non-probabilistic operational rule score (0–100); not a statistical failure probability.
                  </p>
                  <ul className="space-y-1.5">
                    {(details.latestRiskRecord?.contributingFactors || []).map((factor, i) => (
                      <li key={i} className="flex items-start gap-1.5 text-[11px] text-[#F3F6F8]">
                        <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-[#FF8A32]" />
                        <span>{factor}</span>
                      </li>
                    ))}
                  </ul>
                  {details.latestRiskRecord?.recommendedAction && (
                    <div className="rounded border border-[#00D5FF]/30 bg-[#00D5FF]/10 p-2 text-[11px] text-[#00D5FF]">
                      Action: {details.latestRiskRecord.recommendedAction}
                    </div>
                  )}
                </div>

                <div className="scada-panel p-4 text-xs space-y-2.5">
                  <div className="flex items-center gap-2 font-semibold text-[#F3F6F8]">
                    <Clock className="h-4 w-4 text-[#00D5FF]" />
                    <span>Mathematical RUL Estimate</span>
                  </div>
                  {details.latestRulRecord ? (
                    <>
                      <div className="flex items-center justify-between font-mono">
                        <span>Sufficiency:</span>
                        <StatusBadge status={details.latestRulRecord.dataSufficiency} />
                      </div>
                      <div className="font-mono text-[#F3F6F8]">
                        Trend: {details.latestRulRecord.degradationTrend} (
                        {details.latestRulRecord.degradationRatePerHour} pts/hr)
                      </div>
                      <p className="text-[11px] text-[#9BAAB6]">
                        {details.latestRulRecord.uncertaintyDescription}
                      </p>
                      <ul className="space-y-1 text-[10px] text-[#9BAAB6]">
                        {details.latestRulRecord.assumptions.map((a, idx) => (
                          <li key={idx} className="flex items-start gap-1">
                            <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-[#32D583]" />
                            <span>{a}</span>
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : (
                    <p className="text-[#9BAAB6]">Insufficient data for RUL estimation.</p>
                  )}
                </div>
              </div>

              {/* Charts: Health & Risk Trend + Parameter History */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="scada-panel p-4">
                  <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#9BAAB6]">
                    Health Score & Rule-Based Risk Trend
                  </h4>
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={combinedTrend}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#34414C" />
                        <XAxis dataKey="time" stroke="#9BAAB6" fontSize={10} />
                        <YAxis domain={[0, 100]} stroke="#9BAAB6" fontSize={10} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#202830',
                            borderColor: '#34414C',
                            fontSize: '12px',
                          }}
                        />
                        <Line
                          type="monotone"
                          dataKey="health"
                          name="Health Score"
                          stroke="#32D583"
                          strokeWidth={2}
                          dot={false}
                        />
                        <Line
                          type="monotone"
                          dataKey="risk"
                          name="Rule Risk Score"
                          stroke="#FF8A32"
                          strokeWidth={2}
                          dot={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="scada-panel p-4">
                  <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#9BAAB6]">
                    Simulated Telemetry History
                  </h4>
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={telemetrySeries}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#34414C" />
                        <XAxis dataKey="time" stroke="#9BAAB6" fontSize={10} />
                        <YAxis stroke="#9BAAB6" fontSize={10} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#202830',
                            borderColor: '#34414C',
                            fontSize: '12px',
                          }}
                        />
                        <Line
                          type="monotone"
                          dataKey="temperature"
                          name="Temp (°C)"
                          stroke="#FF8A32"
                          strokeWidth={2}
                          dot={false}
                        />
                        <Line
                          type="monotone"
                          dataKey="powerConsumption"
                          name="Power (kW)"
                          stroke="#00D5FF"
                          strokeWidth={2}
                          dot={false}
                        />
                        <Line
                          type="monotone"
                          dataKey="vibration"
                          name="Vibration (mm/s)"
                          stroke="#F5B942"
                          strokeWidth={2}
                          dot={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
