import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Plus, Wrench } from 'lucide-react';
import { api, unwrap } from '../services/api';
import { MachineItem, WorkOrderItem } from '../types';
import { StatusBadge } from '../components/common/StatusBadge';
import { EmptyState, ErrorBanner, LoadingState } from '../components/common/UiFeedback';
import { useAuthStore } from '../stores/useAuthStore';
import { useFactoryStore } from '../stores/useFactoryStore';

export const MaintenanceCenterPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const { pushToast } = useFactoryStore();

  const [statusFilter, setStatusFilter] = useState('all');
  const [machineId, setMachineId] = useState('CNC-001');
  const [maintenanceType, setMaintenanceType] = useState<'preventive' | 'predictive' | 'corrective' | 'inspection'>('predictive');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high' | 'critical'>('high');
  const [technician, setTechnician] = useState('Vikram Patel (Maintenance Engineer)');
  const [description, setDescription] = useState('');
  const [completionModalWo, setCompletionModalWo] = useState<WorkOrderItem | null>(null);
  const [completionNotes, setCompletionNotes] = useState(
    'Spindle bearings inspected, calibrated, and verified for restart.'
  );
  const [applyMaintReset, setApplyMaintReset] = useState(true);

  useEffect(() => {
    if (!completionModalWo) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCompletionModalWo(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [completionModalWo]);

  const woQuery = useQuery({
    queryKey: ['maintenance-work-orders', statusFilter],
    queryFn: async () =>
      unwrap<WorkOrderItem[]>(await api.get(`/maintenance?status=${statusFilter}`)),
    refetchInterval: 8000,
  });

  const machinesQuery = useQuery({
    queryKey: ['machines-list'],
    queryFn: async () => unwrap<MachineItem[]>(await api.get('/machines')),
  });

  const canModify =
    user?.role && ['Admin', 'Factory Manager', 'Maintenance Engineer'].includes(user.role);

  const createWorkOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) return;
    await api.post('/maintenance', {
      machineId,
      maintenanceType,
      priority,
      assignedTechnician: technician,
      description,
      scheduledDate: new Date(Date.now() + 2 * 3600 * 1000).toISOString(),
      estimatedDurationMinutes: 90,
    });
    setDescription('');
    await queryClient.invalidateQueries({ queryKey: ['maintenance-work-orders'] });
    pushToast({
      title: 'Work Order Created',
      message: `Scheduled ${maintenanceType} maintenance for ${machineId}.`,
      severity: 'success',
    });
  };

  const transitionStatus = async (
    wo: WorkOrderItem,
    nextStatus: WorkOrderItem['status'],
    notes?: string,
    resetApplied = false
  ) => {
    await api.patch(`/maintenance/${wo.workOrderId}/status`, {
      status: nextStatus,
      completionNotes: notes,
      maintenanceResetApplied: resetApplied,
    });
    setCompletionModalWo(null);
    await queryClient.invalidateQueries({ queryKey: ['maintenance-work-orders'] });
    await queryClient.invalidateQueries({ queryKey: ['dashboard-overview'] });
    pushToast({
      title: `${wo.workOrderId} → ${nextStatus}`,
      message:
        nextStatus === 'Completed'
          ? 'Maintenance logged. Health will update organically from new telemetry.'
          : `Work order moved to ${nextStatus}.`,
      severity: 'info',
    });
  };

  if (woQuery.isLoading) return <LoadingState />;
  if (woQuery.error || !woQuery.data) {
    return <ErrorBanner message="Failed to load Maintenance Center." />;
  }

  return (
    <div className="space-y-6">
      {/* Create Work Order Form */}
      {canModify && (
        <form onSubmit={(e) => void createWorkOrder(e)} className="scada-panel p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#F3F6F8]">
            <Wrench className="h-4 w-4 text-[#00D5FF]" />
            <span>Create Maintenance Work Order</span>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 text-xs">
            <select
              aria-label="Target machine"
              value={machineId}
              onChange={(e) => setMachineId(e.target.value)}
              className="rounded border border-[#34414C] bg-[#101418] px-2.5 py-2 text-[#F3F6F8]"
            >
              {(machinesQuery.data || []).map((m) => (
                <option key={m.machineId} value={m.machineId}>
                  {m.machineId} — {m.productionStage}
                </option>
              ))}
            </select>
            <select
              aria-label="Maintenance type"
              value={maintenanceType}
              onChange={(e) => setMaintenanceType(e.target.value as typeof maintenanceType)}
              className="rounded border border-[#34414C] bg-[#101418] px-2.5 py-2 text-[#F3F6F8]"
            >
              <option value="predictive">Predictive</option>
              <option value="preventive">Preventive</option>
              <option value="corrective">Corrective</option>
              <option value="inspection">Inspection</option>
            </select>
            <select
              aria-label="Work order priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as typeof priority)}
              className="rounded border border-[#34414C] bg-[#101418] px-2.5 py-2 text-[#F3F6F8]"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
            <input
              aria-label="Assigned technician"
              type="text"
              value={technician}
              onChange={(e) => setTechnician(e.target.value)}
              placeholder="Assigned Technician"
              className="rounded border border-[#34414C] bg-[#101418] px-2.5 py-2 text-[#F3F6F8]"
            />
            <button
              type="submit"
              className="flex items-center justify-center gap-1.5 rounded bg-[#00D5FF] px-3 py-2 font-semibold text-[#101418] hover:bg-[#00A9CC]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" /> Create Work Order
            </button>
          </div>
          <label htmlFor="wo-description-input" className="sr-only">
            Work order description
          </label>
          <input
            id="wo-description-input"
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
            placeholder="Describe fault symptoms, inspection checklist, or service scope..."
            className="w-full rounded border border-[#34414C] bg-[#101418] px-3 py-2 text-xs text-[#F3F6F8]"
          />
        </form>
      )}

      {/* Filter & Work Order List */}
      <div className="scada-panel p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#F3F6F8]">
            Maintenance Work Orders ({woQuery.data.length})
          </h3>
          <select
            aria-label="Filter work orders by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded border border-[#34414C] bg-[#101418] px-3 py-1.5 text-xs text-[#F3F6F8]"
          >
            <option value="all">All Statuses</option>
            <option value="Pending">Pending</option>
            <option value="Approved">Approved</option>
            <option value="Scheduled">Scheduled</option>
            <option value="In Progress">In Progress</option>
            <option value="Completed">Completed</option>
          </select>
        </div>

        {woQuery.data.length === 0 ? (
          <EmptyState title="No work orders found" subtitle="Adjust filter or create a work order above." />
        ) : (
          <div className="space-y-3">
            {woQuery.data.map((wo) => (
              <div key={wo.workOrderId} className="rounded-lg border border-[#34414C] bg-[#202830] p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-[#00D5FF]">{wo.workOrderId}</span>
                    <span className="font-mono font-semibold text-[#F3F6F8]">{wo.machineId}</span>
                    <StatusBadge status={wo.priority} />
                    <StatusBadge status={wo.status} />
                    <span className="text-[#9BAAB6] uppercase">{wo.maintenanceType}</span>
                  </div>

                  {canModify && (
                    <div className="flex flex-wrap gap-2">
                      {wo.status === 'Pending' && (
                        <button
                          onClick={() => void transitionStatus(wo, 'Approved')}
                          className="rounded bg-[#00D5FF] px-2.5 py-1 font-semibold text-[#101418]"
                        >
                          Approve
                        </button>
                      )}
                      {wo.status === 'Approved' && (
                        <button
                          onClick={() => void transitionStatus(wo, 'Scheduled')}
                          className="rounded bg-[#00D5FF] px-2.5 py-1 font-semibold text-[#101418]"
                        >
                          Schedule
                        </button>
                      )}
                      {wo.status === 'Scheduled' && (
                        <button
                          onClick={() => void transitionStatus(wo, 'In Progress')}
                          className="rounded bg-[#FF8A32] px-2.5 py-1 font-semibold text-[#101418]"
                        >
                          Start Work
                        </button>
                      )}
                      {wo.status === 'In Progress' && (
                        <button
                          onClick={() => setCompletionModalWo(wo)}
                          className="flex items-center gap-1 rounded bg-[#32D583] px-2.5 py-1 font-semibold text-[#101418]"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Complete Work Order
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <p className="mt-2 font-medium text-[#F3F6F8]">{wo.description}</p>
                <div className="mt-2 flex flex-wrap gap-4 text-[11px] text-[#9BAAB6]">
                  <span>Technician: {wo.assignedTechnician}</span>
                  <span>Scheduled: {new Date(wo.scheduledDate).toLocaleString()}</span>
                  <span>Est. Downtime: {wo.estimatedDurationMinutes} min</span>
                </div>
                {wo.completionNotes && (
                  <p className="mt-2 rounded bg-[#101418] p-2 text-[11px] text-[#32D583]">
                    Completion Notes: {wo.completionNotes}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Completion Dialog */}
      {completionModalWo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="wo-complete-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
        >
          <div className="w-full max-w-md rounded-lg border border-[#34414C] bg-[#171D23] p-5 space-y-4 text-xs">
            <h4 id="wo-complete-title" className="text-sm font-semibold text-[#F3F6F8]">
              Complete Work Order {completionModalWo.workOrderId} ({completionModalWo.machineId})
            </h4>
            <p className="text-[#9BAAB6]">
              Completing maintenance logs service history without artificially resetting health to 100.
              Post-maintenance telemetry cycles will evaluate recovery.
            </p>
            <label htmlFor="wo-completion-notes" className="block text-[11px] font-medium text-[#9BAAB6]">
              Completion & Inspection Notes
            </label>
            <textarea
              id="wo-completion-notes"
              rows={3}
              value={completionNotes}
              onChange={(e) => setCompletionNotes(e.target.value)}
              className="w-full rounded border border-[#34414C] bg-[#101418] p-2.5 text-[#F3F6F8]"
            />
            <label className="flex items-center gap-2 text-[#F3F6F8]">
              <input
                type="checkbox"
                checked={applyMaintReset}
                onChange={(e) => setApplyMaintReset(e.target.checked)}
              />
              <span>Apply documented maintenance-reset (clears injected simulation fault)</span>
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCompletionModalWo(null)}
                className="rounded border border-[#34414C] px-3 py-1.5 text-[#9BAAB6]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() =>
                  void transitionStatus(
                    completionModalWo,
                    'Completed',
                    completionNotes,
                    applyMaintReset
                  )
                }
                className="rounded bg-[#32D583] px-3 py-1.5 font-semibold text-[#101418]"
              >
                Confirm Completion
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
