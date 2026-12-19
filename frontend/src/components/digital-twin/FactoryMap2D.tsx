import React from 'react';
import { MachineItem } from '../../types';
import { STATUS_COLORS } from './statusColors';
import { StatusBadge } from '../common/StatusBadge';

export const FactoryMap2D: React.FC<{
  machines: MachineItem[];
  selectedId: string | null;
  zoneFilter: string;
  statusFilter: string;
  onSelect: (machineId: string) => void;
}> = ({ machines, selectedId, zoneFilter, statusFilter, onSelect }) => {
  return (
    <div className="flex h-full w-full flex-col justify-start bg-[#101418] p-3 sm:p-5 overflow-auto">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[#F3F6F8]">
            2D Interactive Schematic Digital Twin
          </h3>
          <p className="text-xs text-[#9BAAB6]">
            7-Stage Automotive Powertrain & Chassis Production Line (Real-time Socket.IO Sync)
          </p>
        </div>
      </div>

      {/* 7-Stage Pipeline Schematic */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
        {machines.map((m) => {
          const matchesZone = zoneFilter === 'all' || m.productionStage === zoneFilter;
          const matchesStatus = statusFilter === 'all' || m.status === statusFilter;
          const dimmed = !matchesZone || !matchesStatus;
          const color = STATUS_COLORS[m.status];

          return (
            <button
              type="button"
              key={m.machineId}
              onClick={() => onSelect(m.machineId)}
              aria-pressed={selectedId === m.machineId}
              aria-label={`${m.machineId} ${m.name}, stage ${m.productionStage}, status ${m.status}, health ${m.currentHealth.score.toFixed(1)}%, risk ${m.currentHealth.failureRiskScore}`}
              className={`rounded-lg border p-4 text-left transition ${
                selectedId === m.machineId
                  ? 'border-[#00D5FF] bg-[#202830]'
                  : 'border-[#34414C] bg-[#171D23] hover:border-[#00D5FF]/60'
              } ${dimmed ? 'opacity-35' : ''}`}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-sm font-bold text-[#00D5FF]">{m.machineId}</span>
                <StatusBadge status={m.status} showDot />
              </div>
              <div className="mt-1 text-xs font-medium text-[#F3F6F8]">{m.name}</div>
              <div className="text-[11px] text-[#9BAAB6]">Stage: {m.productionStage}</div>

              <div className="mt-3 grid grid-cols-3 gap-2 rounded bg-[#101418] p-2 font-mono text-[11px]">
                <div>
                  <span className="block text-[9px] text-[#9BAAB6]">HEALTH</span>
                  <span style={{ color }}>{m.currentHealth.score.toFixed(1)}%</span>
                </div>
                <div>
                  <span className="block text-[9px] text-[#9BAAB6]">RISK</span>
                  <span className="text-[#FF8A32]">{m.currentHealth.failureRiskScore}</span>
                </div>
                <div>
                  <span className="block text-[9px] text-[#9BAAB6]">POWER</span>
                  <span className="text-[#F3F6F8]">
                    {Number(m.currentTelemetry?.powerConsumption || 0).toFixed(1)}kW
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
