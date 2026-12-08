import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BarChart3, Cpu, Gauge, Plus, Sparkles } from 'lucide-react';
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
import { DashboardOverview } from '../types';
import { StatusBadge } from '../components/common/StatusBadge';
import { ErrorBanner, LoadingState } from '../components/common/UiFeedback';
import { KpiCard } from '../components/common/KpiCard';
import { useAuthStore } from '../stores/useAuthStore';

interface OptimizedScheduleResult {
  solverStatus: string;
  existingSchedule: Array<{
    orderId: string;
    productType: string;
    quantity: number;
    assignedSequence: number;
    startHour: number;
    endHour: number;
    allocatedLineRatePerHour: number;
  }>;
  optimizedSchedule: Array<{
    orderId: string;
    productType: string;
    quantity: number;
    assignedSequence: number;
    startHour: number;
    endHour: number;
    allocatedLineRatePerHour: number;
  }>;
  expectedThroughputDeltaPct: number;
  resourceUtilizationDeltaPct: number;
  constraints: string[];
  explanation: string;
}

export const ProductionAnalyticsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const [optResult, setOptResult] = useState<OptimizedScheduleResult | null>(null);
  const [optLoading, setOptLoading] = useState(false);
  const [newProduct, setNewProduct] = useState('Precision Camshaft Housing (CSH-90)');
  const [newQty, setNewQty] = useState(320);
  const [newPriority, setNewPriority] = useState<'low' | 'medium' | 'high' | 'urgent'>('high');

  const query = useQuery({
    queryKey: ['production-overview'],
    queryFn: async () => unwrap<DashboardOverview['production']>(await api.get('/production/overview')),
    refetchInterval: 8000,
  });

  const canManage =
    user?.role && ['Admin', 'Factory Manager', 'Production Manager'].includes(user.role);

  const runOptimizer = async () => {
    setOptLoading(true);
    try {
      const res = unwrap<OptimizedScheduleResult>(await api.post('/production/optimize', {}));
      setOptResult(res);
    } finally {
      setOptLoading(false);
    }
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.post('/production/orders', {
      productType: newProduct,
      quantity: Number(newQty),
      priority: newPriority,
      dueHoursFromNow: 12,
    });
    await queryClient.invalidateQueries({ queryKey: ['production-overview'] });
  };

  if (query.isLoading) return <LoadingState />;
  if (query.error || !query.data) {
    return <ErrorBanner message="Failed to load Production Analytics." onRetry={() => void query.refetch()} />;
  }

  const prod = query.data;

  return (
    <div className="space-y-6">
      {/* OEE & Throughput KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Overall Equipment Effectiveness"
          value={`${prod.oee.oee}%`}
          sublabel="Availability × Performance × Quality"
          icon={Gauge}
          accent="cyan"
        />
        <KpiCard
          label="Availability / Performance / Quality"
          value={`${prod.oee.availability}% · ${prod.oee.performance}%`}
          sublabel={`Quality Yield: ${prod.oee.quality}%`}
          icon={BarChart3}
          accent="green"
        />
        <KpiCard
          label="Line Throughput"
          value={`${prod.throughputPerHour} u/hr`}
          sublabel={`Good: ${prod.goodComponents} · Rejected: ${prod.rejectedComponents}`}
          icon={Cpu}
          accent="cyan"
        />
        <KpiCard
          label="Primary Bottleneck"
          value={prod.primaryBottleneck ? String(prod.primaryBottleneck.machineId) : 'Balanced'}
          sublabel={
            prod.primaryBottleneck
              ? `${String(prod.primaryBottleneck.productionStage)} (Score ${String(
                  prod.primaryBottleneck.bottleneckScore
                )})`
              : 'No stage bottleneck detected'
          }
          icon={Sparkles}
          accent={prod.primaryBottleneck ? 'orange' : 'green'}
        />
      </div>

      {/* OEE Formula Note */}
      <div className="scada-elevated px-4 py-3 text-xs text-[#9BAAB6]">
        <strong className="text-[#F3F6F8]">OEE Calculation Basis: </strong>
        {prod.oee.explanation}
      </div>

      {/* Bottleneck & Stage Analysis */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="scada-panel p-4">
          <h3 className="mb-3 text-sm font-semibold text-[#F3F6F8]">
            Stage Bottleneck & Cycle Time Analysis
          </h3>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={prod.bottlenecks}>
                <CartesianGrid strokeDasharray="3 3" stroke="#34414C" vertical={false} />
                <XAxis dataKey="machineId" stroke="#9BAAB6" fontSize={11} />
                <YAxis stroke="#9BAAB6" fontSize={11} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#202830', borderColor: '#34414C', fontSize: '12px' }}
                />
                <Bar dataKey="bottleneckScore" name="Bottleneck Score" fill="#FF8A32" radius={[3, 3, 0, 0]} />
                <Bar dataKey="utilization" name="Utilization %" fill="#00D5FF" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="scada-panel overflow-hidden">
          <div className="border-b border-[#34414C] px-4 py-3">
            <h3 className="text-sm font-semibold text-[#F3F6F8]">Stage Impact Breakdown</h3>
          </div>
          <div className="divide-y divide-[#34414C]/60 max-h-64 overflow-y-auto">
            {prod.bottlenecks.map((b) => (
              <div key={String(b.machineId)} className="p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold text-[#00D5FF]">
                    {String(b.machineId)} · {String(b.productionStage)}
                  </span>
                  <StatusBadge status={String(b.severity)} />
                </div>
                <p className="mt-1 text-[#9BAAB6]">{String(b.expectedProductionImpact)}</p>
                <div className="mt-1 font-mono text-[10px] text-[#9BAAB6]">
                  Cycle Ratio: {String(b.cycleTimeRatio)}x · Queue: {String(b.queueLength)} WIP · Action:{' '}
                  {String(b.suggestedCorrectiveAction)}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Google OR-Tools Optimization Panel */}
      <div className="scada-panel p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#F3F6F8]">
              Production Scheduling Optimization (Google OR-Tools CP-SAT)
            </h3>
            <p className="text-xs text-[#9BAAB6]">
              Optimizes order sequence against bottleneck capacity, priority weights, due dates, and maintenance conflicts.
            </p>
          </div>
          <button
            onClick={() => void runOptimizer()}
            disabled={optLoading}
            className="rounded bg-[#00D5FF] px-4 py-2 text-xs font-semibold text-[#101418] hover:bg-[#00A9CC] disabled:opacity-50"
          >
            {optLoading ? 'Solving CP-SAT...' : 'Optimize Schedule with OR-Tools'}
          </button>
        </div>

        {optResult && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
              <div className="scada-elevated p-3">
                <span className="text-[#9BAAB6]">Solver Status</span>
                <div className="mt-1 font-mono text-base font-bold text-[#32D583]">
                  {optResult.solverStatus}
                </div>
              </div>
              <div className="scada-elevated p-3">
                <span className="text-[#9BAAB6]">Expected Throughput Gain</span>
                <div className="mt-1 font-mono text-base font-bold text-[#00D5FF]">
                  +{optResult.expectedThroughputDeltaPct}%
                </div>
              </div>
              <div className="scada-elevated p-3">
                <span className="text-[#9BAAB6]">Resource Utilization Gain</span>
                <div className="mt-1 font-mono text-base font-bold text-[#FF8A32]">
                  +{optResult.resourceUtilizationDeltaPct}%
                </div>
              </div>
            </div>
            <p className="text-xs text-[#F3F6F8]">{optResult.explanation}</p>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 text-xs">
              <div className="rounded border border-[#34414C] bg-[#101418] p-3">
                <div className="mb-2 font-semibold text-[#9BAAB6]">Existing FIFO Sequence</div>
                {optResult.existingSchedule.map((s) => (
                  <div key={s.orderId} className="flex flex-wrap justify-between gap-1 py-1 border-b border-[#34414C]/40 font-mono">
                    <span>#{s.assignedSequence} {s.orderId}</span>
                    <span>{s.startHour}h → {s.endHour}h ({s.quantity}u)</span>
                  </div>
                ))}
              </div>
              <div className="rounded border border-[#00D5FF]/40 bg-[#101418] p-3">
                <div className="mb-2 font-semibold text-[#00D5FF]">OR-Tools Optimized Sequence</div>
                {optResult.optimizedSchedule.map((s) => (
                  <div key={s.orderId} className="flex flex-wrap justify-between gap-1 py-1 border-b border-[#34414C]/40 font-mono">
                    <span>#{s.assignedSequence} {s.orderId}</span>
                    <span>{s.startHour}h → {s.endHour}h ({s.allocatedLineRatePerHour} u/hr)</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Production Orders */}
      <div className="scada-panel p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h3 className="text-sm font-semibold text-[#F3F6F8]">Production Orders</h3>
          {canManage && (
            <form onSubmit={(e) => void handleCreateOrder(e)} className="grid w-full grid-cols-1 gap-2 text-xs sm:flex sm:w-auto sm:flex-wrap sm:items-center">
              <label htmlFor="prod-component-input" className="sr-only">
                Automotive Component Name
              </label>
              <input
                id="prod-component-input"
                type="text"
                value={newProduct}
                onChange={(e) => setNewProduct(e.target.value)}
                className="w-full sm:w-64 rounded border border-[#34414C] bg-[#101418] px-2.5 py-1.5 text-[#F3F6F8]"
                placeholder="Automotive Component"
              />
              <label htmlFor="prod-qty-input" className="sr-only">
                Order Quantity
              </label>
              <input
                id="prod-qty-input"
                type="number"
                min={1}
                value={newQty}
                onChange={(e) => setNewQty(Number(e.target.value))}
                className="w-full sm:w-20 rounded border border-[#34414C] bg-[#101418] px-2 py-1.5 font-mono text-[#F3F6F8]"
              />
              <label htmlFor="prod-priority-select" className="sr-only">
                Order Priority
              </label>
              <select
                id="prod-priority-select"
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value as 'low' | 'medium' | 'high' | 'urgent')}
                className="w-full sm:w-auto rounded border border-[#34414C] bg-[#101418] px-2 py-1.5 text-[#F3F6F8]"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
              <button
                type="submit"
                className="flex items-center gap-1 rounded bg-[#00D5FF] px-3 py-1.5 font-semibold text-[#101418]"
              >
                <Plus className="h-3.5 w-3.5" /> Add Order
              </button>
            </form>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-[640px] w-full text-left text-xs">
            <caption className="sr-only">Production orders schedule and progress</caption>
            <thead className="border-b border-[#34414C] bg-[#202830] text-[11px] uppercase text-[#9BAAB6]">
              <tr>
                <th scope="col" className="px-3 py-2.5">Order ID</th>
                <th scope="col" className="px-3 py-2.5">Automotive Component</th>
                <th scope="col" className="px-3 py-2.5">Priority</th>
                <th scope="col" className="px-3 py-2.5">Progress</th>
                <th scope="col" className="px-3 py-2.5">Due Date</th>
                <th scope="col" className="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#34414C]/60">
              {prod.orders.map((o) => (
                <tr key={o.orderId}>
                  <td className="px-3 py-2.5 font-mono text-[#00D5FF]">{o.orderId}</td>
                  <td className="px-3 py-2.5 text-[#F3F6F8]">{o.productType}</td>
                  <td className="px-3 py-2.5">
                    <StatusBadge status={o.priority} />
                  </td>
                  <td className="px-3 py-2.5 font-mono">
                    {o.completedQuantity} / {o.quantity}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[#9BAAB6]">
                    {new Date(o.dueDate).toLocaleString()}
                  </td>
                  <td className="px-3 py-2.5">
                    <StatusBadge status={o.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
