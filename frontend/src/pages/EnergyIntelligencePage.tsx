import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { BatteryCharging, DollarSign, Flame, Lightbulb, Zap } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, unwrap } from '../services/api';
import { DashboardOverview } from '../types';
import { KpiCard } from '../components/common/KpiCard';
import { StatusBadge } from '../components/common/StatusBadge';
import { ErrorBanner, LoadingState } from '../components/common/UiFeedback';

export const EnergyIntelligencePage: React.FC = () => {
  const query = useQuery({
    queryKey: ['energy-overview'],
    queryFn: async () => unwrap<DashboardOverview['energy']>(await api.get('/energy/overview')),
    refetchInterval: 8000,
  });

  if (query.isLoading) return <LoadingState />;
  if (query.error || !query.data) {
    return <ErrorBanner message="Unable to load Energy Intelligence." onRetry={() => void query.refetch()} />;
  }

  const e = query.data;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Total Consumption"
          value={`${e.totalEnergyKwh.toFixed(2)} kWh`}
          sublabel={`${e.totalGoodUnits} good components`}
          icon={Zap}
          accent="cyan"
        />
        <KpiCard
          label="Energy Per Unit"
          value={
            e.factoryEnergyPerUnitKwh !== null ? `${e.factoryEnergyPerUnitKwh.toFixed(4)} kWh` : 'N/A'
          }
          sublabel="Total Energy / Good Units"
          icon={BatteryCharging}
          accent="green"
        />
        <KpiCard
          label="Idle Energy Waste"
          value={`${e.totalIdleEnergyKwh.toFixed(2)} kWh`}
          sublabel={`Peak Demand: ${e.peakDemandKw.toFixed(1)} kW`}
          icon={Flame}
          accent="orange"
        />
        <KpiCard
          label="Estimated Utility Cost"
          value={`$${e.estimatedEnergyCost.toFixed(2)}`}
          sublabel="Configured industrial tariff"
          icon={DollarSign}
          accent="yellow"
        />
      </div>

      {/* Machine Energy Chart + Mathematical Forecast */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="scada-panel p-4">
          <h3 className="mb-3 text-sm font-semibold text-[#F3F6F8]">
            Machine-Wise Active vs Idle Energy (kWh)
          </h3>
          <div
            className="h-64 w-full"
            role="region"
            aria-label="Machine-wise active vs idle energy bar chart"
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={e.machineBreakdown}>
                <CartesianGrid strokeDasharray="3 3" stroke="#34414C" vertical={false} />
                <XAxis dataKey="machineId" stroke="#9BAAB6" fontSize={11} />
                <YAxis stroke="#9BAAB6" fontSize={11} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#202830', borderColor: '#34414C', fontSize: '12px' }}
                />
                <Bar dataKey="totalEnergyKwh" name="Total kWh" fill="#00D5FF" radius={[3, 3, 0, 0]} />
                <Bar dataKey="idleEnergyKwh" name="Idle kWh" fill="#FF8A32" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="scada-panel p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#F3F6F8]">
              Mathematical Energy Consumption Forecast
            </h3>
            <span className="rounded bg-[#202830] px-2 py-0.5 text-[10px] text-[#00D5FF]">
              Holt Exponential Smoothing
            </span>
          </div>
          <div
            className="h-64 w-full"
            role="region"
            aria-label="Mathematical energy consumption forecast line chart"
          >
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={e.forecast}>
                <CartesianGrid strokeDasharray="3 3" stroke="#34414C" />
                <XAxis dataKey="step" stroke="#9BAAB6" fontSize={11} />
                <YAxis stroke="#9BAAB6" fontSize={11} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#202830', borderColor: '#34414C', fontSize: '12px' }}
                />
                <Line
                  type="monotone"
                  dataKey="projectedEnergyKwh"
                  name="Projected kWh"
                  stroke="#00D5FF"
                  strokeWidth={2}
                />
                <Line
                  type="monotone"
                  dataKey="baselineMovingAvgKwh"
                  name="Moving Avg Baseline"
                  stroke="#9BAAB6"
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Machine Efficiency Table + Opportunities */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="scada-panel overflow-x-auto lg:col-span-2">
          <table className="min-w-[580px] w-full text-left text-xs">
            <caption className="sr-only">Per-machine energy efficiency metrics</caption>
            <thead className="border-b border-[#34414C] bg-[#202830] text-[11px] uppercase text-[#9BAAB6]">
              <tr>
                <th scope="col" className="px-3 py-2.5">Machine</th>
                <th scope="col" className="px-3 py-2.5">Total kWh</th>
                <th scope="col" className="px-3 py-2.5">Idle Share</th>
                <th scope="col" className="px-3 py-2.5">kWh / Unit</th>
                <th scope="col" className="px-3 py-2.5">Peak kW</th>
                <th scope="col" className="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#34414C]/60">
              {e.machineBreakdown.map((m) => (
                <tr key={m.machineId}>
                  <td className="px-3 py-2.5 font-mono font-semibold text-[#00D5FF]">{m.machineId}</td>
                  <td className="px-3 py-2.5 font-mono">{m.totalEnergyKwh.toFixed(3)}</td>
                  <td className="px-3 py-2.5 font-mono text-[#FF8A32]">{m.idleSharePct}%</td>
                  <td className="px-3 py-2.5 font-mono">
                    {m.energyPerUnitKwh !== null ? m.energyPerUnitKwh.toFixed(4) : 'N/A'}
                  </td>
                  <td className="px-3 py-2.5 font-mono">{m.peakPowerKw.toFixed(1)} kW</td>
                  <td className="px-3 py-2.5">
                    <StatusBadge status={m.inefficiencyFlag ? 'warning' : 'healthy'} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="scada-panel p-4 space-y-3 text-xs">
          <div className="flex items-center gap-2 font-semibold text-[#F3F6F8]">
            <Lightbulb className="h-4 w-4 text-[#FF8A32]" />
            <span>Optimization Opportunities & Assumptions</span>
          </div>
          <ul className="space-y-2">
            {e.opportunities.map((opp, idx) => (
              <li key={idx} className="rounded border border-[#34414C] bg-[#202830] p-2.5 text-[#F3F6F8]">
                {opp}
              </li>
            ))}
          </ul>
          <div className="border-t border-[#34414C] pt-2 text-[11px] text-[#9BAAB6]">
            <p className="font-semibold text-[#F3F6F8]">Forecast Assumptions:</p>
            <ul className="mt-1 list-disc pl-4 space-y-0.5">
              {e.forecastAssumptions.map((a, i) => (
                <li key={i}>{a}</li>
              ))}
            </ul>
            <p className="mt-2 italic">{e.forecastLimitations}</p>
          </div>
        </div>
      </div>
    </div>
  );
};
