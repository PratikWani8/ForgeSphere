import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Cpu, Settings as SettingsIcon, Shield, X } from 'lucide-react';
import { api, unwrap } from '../services/api';
import { DashboardOverview, MachineItem } from '../types';
import { useAuthStore } from '../stores/useAuthStore';
import { useFactoryStore } from '../stores/useFactoryStore';
import { StatusBadge } from '../components/common/StatusBadge';
import { LoadingState } from '../components/common/UiFeedback';

export const SettingsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const { pushToast } = useFactoryStore();

  const overviewQuery = useQuery({
    queryKey: ['dashboard-overview'],
    queryFn: async () => unwrap<DashboardOverview>(await api.get('/dashboard/overview')),
  });

  const machinesQuery = useQuery({
    queryKey: ['machines-list'],
    queryFn: async () => unwrap<MachineItem[]>(await api.get('/machines')),
  });

  const [tariff, setTariff] = useState<string>('');
  const [targetOee, setTargetOee] = useState<string>('');

  const canModify =
    user?.role && ['Admin', 'Factory Manager', 'Maintenance Engineer'].includes(user.role);

  const reviewBaseline = async (
    machineId: string,
    parameter: string,
    decision: 'approve' | 'reject'
  ) => {
    await api.post(`/machines/${machineId}/baselines/${parameter}/review`, { decision });
    await queryClient.invalidateQueries({ queryKey: ['machines-list'] });
    pushToast({
      title: `Baseline ${decision === 'approve' ? 'Approved' : 'Rejected'}`,
      message: `${machineId} ${parameter} baseline proposal updated.`,
      severity: 'info',
    });
  };

  const saveFactoryConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const factory = overviewQuery.data?.factory;
    if (!factory) return;
    await api.put(`/factories/${factory._id}`, {
      configuration: {
        ...factory.configuration,
        electricityRatePerKwh: tariff ? Number(tariff) : factory.configuration.electricityRatePerKwh,
        targetOeePct: targetOee ? Number(targetOee) : factory.configuration.targetOeePct,
      },
    });
    await queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
    pushToast({
      title: 'Factory Settings Saved',
      message: 'Tariff and OEE targets persisted to MongoDB.',
      severity: 'success',
    });
  };

  if (overviewQuery.isLoading || machinesQuery.isLoading) return <LoadingState />;

  const factory = overviewQuery.data?.factory;
  const machines = machinesQuery.data || [];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Operator Profile & Security */}
        <div className="scada-panel p-5 space-y-3 text-xs">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#F3F6F8]">
            <Shield className="h-4 w-4 text-[#00D5FF]" />
            <span>Operator Access & Security Boundary</span>
          </div>
          <div className="rounded bg-[#101418] p-3 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="text-[#9BAAB6]">Signed-in Operator:</span>
              <span className="font-semibold text-[#F3F6F8]">{user?.name}</span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="text-[#9BAAB6]">Email:</span>
              <span className="break-all font-mono text-[#F3F6F8]">{user?.email}</span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="text-[#9BAAB6]">Assigned RBAC Role:</span>
              <StatusBadge status={user?.role || 'Analyst'} />
            </div>
          </div>
          <p className="text-[#9BAAB6]">
            Hardware Control Policy: No automated physical PLC actuation is enabled. All threshold
            adaptations and maintenance resets require explicit authorized operator sign-off.
          </p>
        </div>

        {/* Factory Configuration */}
        {factory && (
          <form onSubmit={(e) => void saveFactoryConfig(e)} className="scada-panel p-5 space-y-3 text-xs">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#F3F6F8]">
              <SettingsIcon className="h-4 w-4 text-[#FF8A32]" />
              <span>Plant Configuration ({factory.name})</span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="settings-tariff-input" className="text-[#9BAAB6]">
                  Electricity Tariff ($/kWh)
                </label>
                <input
                  id="settings-tariff-input"
                  type="number"
                  step="0.01"
                  defaultValue={factory.configuration.electricityRatePerKwh}
                  onChange={(e) => setTariff(e.target.value)}
                  className="mt-1 w-full rounded border border-[#34414C] bg-[#101418] px-2.5 py-2 font-mono text-[#F3F6F8]"
                />
              </div>
              <div>
                <label htmlFor="settings-oee-input" className="text-[#9BAAB6]">
                  Target OEE (%)
                </label>
                <input
                  id="settings-oee-input"
                  type="number"
                  defaultValue={factory.configuration.targetOeePct}
                  onChange={(e) => setTargetOee(e.target.value)}
                  className="mt-1 w-full rounded border border-[#34414C] bg-[#101418] px-2.5 py-2 font-mono text-[#F3F6F8]"
                />
              </div>
            </div>
            {canModify && (
              <button
                type="submit"
                className="rounded bg-[#00D5FF] px-4 py-2 font-semibold text-[#101418] hover:bg-[#00A9CC]"
              >
                Save Factory Configuration
              </button>
            )}
          </form>
        )}
      </div>

      {/* Adaptive Factory Intelligence (Training-Free Baseline Adaptation) */}
      <div className="scada-panel p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Cpu className="h-5 w-5 text-[#00D5FF]" />
          <div>
            <h3 className="text-sm font-semibold text-[#F3F6F8]">
              Adaptive Factory Intelligence — Rolling Baseline Governance
            </h3>
            <p className="text-xs text-[#9BAAB6]">
              Continuous non-ML statistical adaptation. Safety-critical thresholds never change
              automatically; authorized engineers review and approve baseline proposals.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {machines.map((m) => {
            const pending = (m.baselineConfig?.pendingProposals || []).filter(
              (p) => p.status === 'pending'
            );
            const history = m.baselineConfig?.adaptationHistory || [];
            return (
              <div key={m.machineId} className="rounded-lg border border-[#34414C] bg-[#202830] p-4 text-xs space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[#00D5FF]">
                    {m.machineId} · {m.productionStage}
                  </span>
                  <span className="text-[#9BAAB6]">{pending.length} pending proposal(s)</span>
                </div>

                {pending.length === 0 ? (
                  <p className="text-[11px] text-[#9BAAB6]">
                    Rolling statistical baselines match current safe operating regime.
                  </p>
                ) : (
                  pending.map((prop) => (
                    <div key={prop.parameter} className="rounded border border-[#F5B942]/40 bg-[#101418] p-2.5 space-y-1.5">
                      <div className="flex items-center justify-between font-mono">
                        <span className="font-semibold text-[#F3F6F8]">{prop.parameter}</span>
                        <span className="text-[#F5B942]">{prop.driftSigma}σ shift</span>
                      </div>
                      <p className="text-[11px] text-[#9BAAB6]">{prop.reason}</p>
                      {canModify && (
                        <div className="flex gap-2 pt-1">
                          <button
                            onClick={() => void reviewBaseline(m.machineId, prop.parameter, 'approve')}
                            className="flex items-center gap-1 rounded bg-[#32D583] px-2.5 py-1 text-[11px] font-semibold text-[#101418]"
                          >
                            <Check className="h-3 w-3" /> Approve Baseline
                          </button>
                          <button
                            onClick={() => void reviewBaseline(m.machineId, prop.parameter, 'reject')}
                            className="flex items-center gap-1 rounded border border-[#F04438]/60 px-2.5 py-1 text-[11px] text-[#F04438]"
                          >
                            <X className="h-3 w-3" /> Reject
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}

                {history.length > 0 && (
                  <div className="border-t border-[#34414C] pt-2 text-[11px] text-[#9BAAB6]">
                    Latest approved change: {history[0].parameter} ({history[0].previousMean} →{' '}
                    {history[0].newMean}) by {history[0].approvedBy}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
