import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ShieldAlert, Wrench, X } from 'lucide-react';
import { api, unwrap } from '../services/api';
import { RecommendationItem } from '../types';
import { StatusBadge } from '../components/common/StatusBadge';
import { EmptyState, ErrorBanner, LoadingState } from '../components/common/UiFeedback';
import { useAuthStore } from '../stores/useAuthStore';
import { useFactoryStore } from '../stores/useFactoryStore';

export const DecisionCenterPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const { pushToast } = useFactoryStore();
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');

  const query = useQuery({
    queryKey: ['recommendations', statusFilter, categoryFilter],
    queryFn: async () =>
      unwrap<RecommendationItem[]>(
        await api.get(`/recommendations?status=${statusFilter}&category=${encodeURIComponent(categoryFilter)}`)
      ),
    refetchInterval: 8000,
  });

  const canAct =
    user?.role &&
    ['Admin', 'Factory Manager', 'Maintenance Engineer', 'Production Manager'].includes(user.role);

  const updateStatus = async (
    rec: RecommendationItem,
    status: RecommendationItem['status'],
    createWorkOrder = false
  ) => {
    try {
      await api.patch(`/recommendations/${rec.recommendationId}/status`, {
        status,
        createWorkOrder,
        assignedTo: 'Vikram Patel (Maintenance Engineer)',
      });
      await queryClient.invalidateQueries({ queryKey: ['recommendations'] });
      await queryClient.invalidateQueries({ queryKey: ['maintenance-work-orders'] });
      pushToast({
        title: `Recommendation ${status}`,
        message: createWorkOrder
          ? `${rec.recommendationId} approved and linked maintenance work order created.`
          : `${rec.recommendationId} marked ${status}.`,
        severity: status === 'Rejected' ? 'info' : 'success',
      });
    } catch {
      pushToast({
        title: 'Action failed',
        message: 'Check authorization permissions.',
        severity: 'critical',
      });
    }
  };

  if (query.isLoading) return <LoadingState />;
  if (query.error || !query.data) {
    return <ErrorBanner message="Failed to load AI Decision Center recommendations." />;
  }

  return (
    <div className="space-y-6">
      <div className="scada-panel flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-[#00D5FF]" />
          <div>
            <h2 className="text-sm font-semibold text-[#F3F6F8]">
              Evidence-Backed AI Decision Center
            </h2>
            <p className="text-xs text-[#9BAAB6]">
              All recommendations require authorized human approval and cite supporting telemetry & calculations.
            </p>
          </div>
        </div>
        <div className="flex w-full sm:w-auto flex-col sm:flex-row flex-wrap gap-2 text-xs">
          <select
            aria-label="Filter recommendations by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full sm:w-auto rounded border border-[#34414C] bg-[#101418] px-3 py-1.5 text-[#F3F6F8]"
          >
            <option value="all">All Statuses</option>
            <option value="Pending">Pending</option>
            <option value="Approved">Approved</option>
            <option value="In Progress">In Progress</option>
            <option value="Completed">Completed</option>
            <option value="Rejected">Rejected</option>
          </select>
          <select
            aria-label="Filter recommendations by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full sm:w-auto rounded border border-[#34414C] bg-[#101418] px-3 py-1.5 text-[#F3F6F8]"
          >
            <option value="all">All Categories</option>
            <option value="Predictive maintenance">Predictive maintenance</option>
            <option value="Machine safety">Machine safety</option>
            <option value="Production optimization">Production optimization</option>
            <option value="Energy optimization">Energy optimization</option>
            <option value="Operational efficiency">Operational efficiency</option>
          </select>
        </div>
      </div>

      {query.data.length === 0 ? (
        <EmptyState
          title="No matching recommendations"
          subtitle="Recommendations are automatically generated when machine intelligence detects elevated risk, anomalies, or production bottlenecks."
        />
      ) : (
        <div className="space-y-4">
          {query.data.map((rec) => (
            <div key={rec.recommendationId} className="scada-panel p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-[#00D5FF]">{rec.recommendationId}</span>
                    <StatusBadge status={rec.priority} />
                    <StatusBadge status={rec.status} />
                    {rec.machineId && (
                      <span className="rounded bg-[#202830] px-2 py-0.5 font-mono text-[11px] text-[#F3F6F8]">
                        {rec.machineId}
                      </span>
                    )}
                    <span className="text-xs text-[#9BAAB6]">{rec.category}</span>
                  </div>
                  <h3 className="mt-1.5 text-sm font-semibold text-[#F3F6F8]">{rec.title}</h3>
                </div>

                {canAct && rec.status === 'Pending' && (
                  <div className="flex flex-wrap gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => void updateStatus(rec, 'Approved', Boolean(rec.machineId))}
                      className="flex items-center gap-1 rounded bg-[#32D583] px-3 py-1.5 font-semibold text-[#101418] hover:opacity-90"
                    >
                      <Wrench className="h-3.5 w-3.5" aria-hidden="true" /> Approve & Schedule WO
                    </button>
                    <button
                      type="button"
                      onClick={() => void updateStatus(rec, 'Approved', false)}
                      className="flex items-center gap-1 rounded border border-[#00D5FF] px-3 py-1.5 font-semibold text-[#00D5FF]"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" /> Approve Only
                    </button>
                    <button
                      type="button"
                      onClick={() => void updateStatus(rec, 'Rejected', false)}
                      className="flex items-center gap-1 rounded border border-[#F04438]/60 px-3 py-1.5 text-[#F04438]"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" /> Reject
                    </button>
                  </div>
                )}

                {canAct && rec.status === 'Approved' && (
                  <div className="flex gap-2 text-xs">
                    <button
                      onClick={() => void updateStatus(rec, 'In Progress')}
                      className="rounded bg-[#00D5FF] px-3 py-1.5 font-semibold text-[#101418]"
                    >
                      Mark In Progress
                    </button>
                    <button
                      onClick={() => void updateStatus(rec, 'Completed')}
                      className="rounded border border-[#32D583] px-3 py-1.5 text-[#32D583]"
                    >
                      Complete
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-3 text-xs">
                <div className="min-w-0 rounded bg-[#101418] p-3">
                  <div className="font-semibold text-[#9BAAB6]">Calculated Evidence</div>
                  <pre className="mt-1 max-w-full overflow-x-auto whitespace-pre-wrap break-words font-mono text-[11px] text-[#00D5FF]">
                    {JSON.stringify(
                      {
                        healthScore: rec.evidence.healthScore,
                        failureRiskScore: rec.evidence.failureRiskScore,
                        anomalies: rec.evidence.recentAnomalyCount,
                      },
                      null,
                      2
                    )}
                  </pre>
                </div>
                <div className="rounded bg-[#101418] p-3">
                  <div className="font-semibold text-[#9BAAB6]">Explanation</div>
                  <p className="mt-1 text-[#F3F6F8]">{rec.explanation}</p>
                </div>
                <div className="rounded bg-[#101418] p-3">
                  <div className="font-semibold text-[#9BAAB6]">Suggested Action & Impact</div>
                  <p className="mt-1 text-[#F3F6F8]">{rec.suggestedAction}</p>
                  <p className="mt-1 text-[#32D583]">{rec.expectedImpact}</p>
                  {rec.linkedWorkOrderId && (
                    <p className="mt-1 font-mono text-[#00D5FF]">Linked WO: {rec.linkedWorkOrderId}</p>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
