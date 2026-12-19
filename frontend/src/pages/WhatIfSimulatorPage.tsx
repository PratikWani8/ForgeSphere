// What-If Simulation Page

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FlaskConical, Play, ShieldCheck, Trash2 } from 'lucide-react';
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
import { MachineItem } from '../types';
import { StatusBadge } from '../components/common/StatusBadge';
import { ErrorBanner, LoadingState } from '../components/common/UiFeedback';

const SCENARIO_TYPES = [
  { value: 'cnc_failure', label: '1. CNC Machine Failure' },
  { value: 'hydraulic_press_degradation', label: '2. Hydraulic Press Degradation' },
  { value: 'increased_demand', label: '3. Increased Production Demand' },
  { value: 'reduced_demand', label: '4. Reduced Production Demand' },
  { value: 'scheduled_maintenance', label: '5. Scheduled Maintenance Window' },
  { value: 'energy_price_increase', label: '6. Energy Tariff Increase' },
  { value: 'conveyor_slowdown', label: '7. Conveyor Slowdown' },
  { value: 'robotic_assembly_delay', label: '8. Robotic Assembly Delay' },
  { value: 'multiple_machine_failures', label: '9. Multiple Machine Failures' },
  { value: 'production_bottleneck', label: '10. Production Bottleneck' },
];

interface ComparisonBucket {
  label: string;
  effectiveAvailabilityPct: number;
  expectedThroughputPerHour: number;
  expectedTotalOutput: number;
  productionDelayHours: number;
  bottleneckMachineId: string;
  bottleneckStage: string;
  estimatedEnergyKwh: number;
  estimatedEnergyCost: number;
  maintenanceRequired: boolean;
}

interface ScenarioItem {
  _id: string;
  scenarioId: string;
  scenarioName: string;
  scenarioType: string;
  seed: number;
  status: string;
  assumptions: string[];
  results: {
    currentCondition?: ComparisonBucket;
    simulatedScenario?: ComparisonBucket;
    mitigationStrategy?: ComparisonBucket;
    downstreamImpacts?: string[];
    mitigationDescription?: string;
  };
  createdAt: string;
}

export const WhatIfSimulatorPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [scenarioName, setScenarioName] = useState('CNC-001 Unplanned Outage Test');
  const [scenarioType, setScenarioType] = useState('cnc_failure');
  const [affectedMachineId, setAffectedMachineId] = useState('CNC-001');
  const [durationHours, setDurationHours] = useState(8);
  const [severity, setSeverity] = useState(0.85);
  const [demandMultiplier, setDemandMultiplier] = useState(1.0);
  const [seed, setSeed] = useState(42);
  const [running, setRunning] = useState(false);
  const [activeScenario, setActiveScenario] = useState<ScenarioItem | null>(null);

  const machinesQuery = useQuery({
    queryKey: ['machines-list'],
    queryFn: async () => unwrap<MachineItem[]>(await api.get('/machines')),
  });

  const scenariosQuery = useQuery({
    queryKey: ['what-if-scenarios'],
    queryFn: async () => unwrap<ScenarioItem[]>(await api.get('/scenarios')),
  });

  const runScenario = async (e: React.FormEvent) => {
    e.preventDefault();
    setRunning(true);
    try {
      const created = unwrap<ScenarioItem>(
        await api.post('/scenarios', {
          scenarioName,
          scenarioType,
          affectedMachineId,
          durationHours: Number(durationHours),
          severity: Number(severity),
          demandMultiplier: Number(demandMultiplier),
          seed: Number(seed),
          autoRun: true,
        })
      );
      setActiveScenario(created);
      await queryClient.invalidateQueries({ queryKey: ['what-if-scenarios'] });
    } finally {
      setRunning(false);
    }
  };

  const deleteScenario = async (id: string) => {
    await api.delete(`/scenarios/${id}`);
    if (activeScenario?.scenarioId === id) setActiveScenario(null);
    await queryClient.invalidateQueries({ queryKey: ['what-if-scenarios'] });
  };

  if (scenariosQuery.isLoading) return <LoadingState />;
  if (scenariosQuery.error) {
    return <ErrorBanner message="Unable to load What-If scenarios." />;
  }

  const shown = activeScenario || scenariosQuery.data?.[0] || null;
  const chartData =
    shown?.results?.currentCondition &&
    shown?.results?.simulatedScenario &&
    shown?.results?.mitigationStrategy
      ? [
          {
            name: 'Current',
            output: shown.results.currentCondition.expectedTotalOutput,
            energyCost: shown.results.currentCondition.estimatedEnergyCost,
          },
          {
            name: 'Simulated',
            output: shown.results.simulatedScenario.expectedTotalOutput,
            energyCost: shown.results.simulatedScenario.estimatedEnergyCost,
          },
          {
            name: 'Mitigated',
            output: shown.results.mitigationStrategy.expectedTotalOutput,
            energyCost: shown.results.mitigationStrategy.estimatedEnergyCost,
          },
        ]
      : [];

  return (
    <div className="space-y-6">
      <div className="scada-elevated flex items-center gap-2.5 px-4 py-3 text-xs text-[#00D5FF]">
        <ShieldCheck className="h-4 w-4 shrink-0" />
        <span>
          <strong>Isolated Snapshot Execution:</strong> What-If scenarios execute deterministically on
          a cloned factory snapshot and never alter live machine state or running simulation telemetry.
        </span>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Configuration Form */}
        <form onSubmit={(e) => void runScenario(e)} className="scada-panel p-5 space-y-4 xl:col-span-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#F3F6F8]">
            <FlaskConical className="h-4 w-4 text-[#FF8A32]" />
            <span>Configure What-If Scenario</span>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label htmlFor="sim-scenario-name" className="text-[#9BAAB6]">
                Scenario Name
              </label>
              <input
                id="sim-scenario-name"
                type="text"
                value={scenarioName}
                onChange={(e) => setScenarioName(e.target.value)}
                required
                className="mt-1 w-full rounded border border-[#34414C] bg-[#101418] px-3 py-2 text-[#F3F6F8]"
              />
            </div>

            <div>
              <label htmlFor="sim-scenario-type" className="text-[#9BAAB6]">
                Scenario Type
              </label>
              <select
                id="sim-scenario-type"
                value={scenarioType}
                onChange={(e) => setScenarioType(e.target.value)}
                className="mt-1 w-full rounded border border-[#34414C] bg-[#101418] px-3 py-2 text-[#F3F6F8]"
              >
                {SCENARIO_TYPES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="sim-machine-select" className="text-[#9BAAB6]">
                  Primary Machine
                </label>
                <select
                  id="sim-machine-select"
                  value={affectedMachineId}
                  onChange={(e) => setAffectedMachineId(e.target.value)}
                  className="mt-1 w-full rounded border border-[#34414C] bg-[#101418] px-2.5 py-2 text-[#F3F6F8]"
                >
                  {(machinesQuery.data || []).map((m) => (
                    <option key={m.machineId} value={m.machineId}>
                      {m.machineId}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="sim-duration-hours" className="text-[#9BAAB6]">
                  Duration (hours)
                </label>
                <input
                  id="sim-duration-hours"
                  type="number"
                  min={1}
                  max={168}
                  value={durationHours}
                  onChange={(e) => setDurationHours(Number(e.target.value))}
                  className="mt-1 w-full rounded border border-[#34414C] bg-[#101418] px-2.5 py-2 font-mono text-[#F3F6F8]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div>
                <label htmlFor="sim-severity" className="text-[#9BAAB6]">
                  Severity (0.1–1)
                </label>
                <input
                  id="sim-severity"
                  type="number"
                  step={0.05}
                  min={0.1}
                  max={1.0}
                  value={severity}
                  onChange={(e) => setSeverity(Number(e.target.value))}
                  className="mt-1 w-full rounded border border-[#34414C] bg-[#101418] px-2 py-2 font-mono text-[#F3F6F8]"
                />
              </div>
              <div>
                <label htmlFor="sim-demand-mult" className="text-[#9BAAB6]">
                  Demand Mult
                </label>
                <input
                  id="sim-demand-mult"
                  type="number"
                  step={0.1}
                  min={0.2}
                  max={3.0}
                  value={demandMultiplier}
                  onChange={(e) => setDemandMultiplier(Number(e.target.value))}
                  className="mt-1 w-full rounded border border-[#34414C] bg-[#101418] px-2 py-2 font-mono text-[#F3F6F8]"
                />
              </div>
              <div>
                <label htmlFor="sim-seed" className="text-[#9BAAB6]">
                  Seed
                </label>
                <input
                  id="sim-seed"
                  type="number"
                  value={seed}
                  onChange={(e) => setSeed(Number(e.target.value))}
                  className="mt-1 w-full rounded border border-[#34414C] bg-[#101418] px-2 py-2 font-mono text-[#F3F6F8]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={running}
              className="flex w-full items-center justify-center gap-2 rounded bg-[#00D5FF] py-2.5 font-semibold text-[#101418] hover:bg-[#00A9CC] disabled:opacity-50"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              {running ? 'Running Snapshot Simulation...' : 'Simulate Scenario'}
            </button>
          </div>

          <div className="border-t border-[#34414C] pt-4">
            <h4 className="mb-2 text-xs font-semibold uppercase text-[#9BAAB6]">
              Saved Scenarios ({scenariosQuery.data?.length ?? 0})
            </h4>
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {(scenariosQuery.data || []).map((sc) => (
                <div
                  key={sc.scenarioId}
                  className={`flex items-center justify-between rounded border px-2.5 py-2 text-xs ${
                    shown?.scenarioId === sc.scenarioId
                      ? 'border-[#00D5FF] bg-[#202830]'
                      : 'border-[#34414C] bg-[#101418]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveScenario(sc)}
                    className="truncate text-left font-medium text-[#F3F6F8]"
                  >
                    {sc.scenarioName}
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteScenario(sc.scenarioId)}
                    className="ml-2 text-[#9BAAB6] hover:text-[#F04438]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </form>

        {/* 3-Way Comparison Output */}
        <div className="space-y-6 xl:col-span-8">
          {!shown?.results?.simulatedScenario ? (
            <div className="scada-panel p-10 text-center text-sm text-[#9BAAB6]">
              Configure and run a What-If scenario on the left to compare baseline factory conditions,
              simulated scenario impact, and mitigation strategies.
            </div>
          ) : (
            <>
              <div className="scada-panel p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-[#F3F6F8]">{shown.scenarioName}</h3>
                    <p className="text-xs text-[#9BAAB6]">
                      ID: {shown.scenarioId} · Seed: {shown.seed}
                    </p>
                  </div>
                  <StatusBadge status={shown.status} />
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-3 text-xs">
                  {[
                    shown.results.currentCondition!,
                    shown.results.simulatedScenario!,
                    shown.results.mitigationStrategy!,
                  ].map((bucket, idx) => (
                    <div
                      key={bucket.label}
                      className={`rounded-lg border p-4 space-y-2 ${
                        idx === 1
                          ? 'border-[#FF8A32]/60 bg-[#FF8A32]/5'
                          : idx === 2
                          ? 'border-[#32D583]/60 bg-[#32D583]/5'
                          : 'border-[#34414C] bg-[#202830]'
                      }`}
                    >
                      <div className="font-semibold text-[#F3F6F8]">{bucket.label}</div>
                      <div className="space-y-1 font-mono text-[11px]">
                        <div className="flex justify-between">
                          <span className="text-[#9BAAB6]">Availability:</span>
                          <span>{bucket.effectiveAvailabilityPct}%</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#9BAAB6]">Throughput:</span>
                          <span>{bucket.expectedThroughputPerHour} u/hr</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#9BAAB6]">Expected Output:</span>
                          <span className="font-bold text-[#00D5FF]">{bucket.expectedTotalOutput} u</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#9BAAB6]">Schedule Delay:</span>
                          <span className="text-[#FF8A32]">{bucket.productionDelayHours} h</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#9BAAB6]">Bottleneck:</span>
                          <span>{bucket.bottleneckMachineId}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#9BAAB6]">Energy / Cost:</span>
                          <span>
                            {bucket.estimatedEnergyKwh} kWh (${bucket.estimatedEnergyCost})
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="h-56 w-full pt-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#34414C" vertical={false} />
                      <XAxis dataKey="name" stroke="#9BAAB6" fontSize={11} />
                      <YAxis stroke="#9BAAB6" fontSize={11} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#202830',
                          borderColor: '#34414C',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="output" name="Expected Output (units)" fill="#00D5FF" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="energyCost" name="Energy Cost ($)" fill="#FF8A32" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
                <div className="scada-panel p-4 space-y-2">
                  <div className="font-semibold text-[#FF8A32]">Downstream Production Impact</div>
                  <ul className="list-disc pl-4 space-y-1 text-[#F3F6F8]">
                    {(shown.results.downstreamImpacts || []).map((imp, i) => (
                      <li key={i}>{imp}</li>
                    ))}
                  </ul>
                  <div className="pt-2 font-semibold text-[#32D583]">Mitigation Strategy</div>
                  <p className="text-[#9BAAB6]">{shown.results.mitigationDescription}</p>
                </div>

                <div className="scada-panel p-4 space-y-2">
                  <div className="font-semibold text-[#F3F6F8]">Simulation Assumptions</div>
                  <ul className="list-disc pl-4 space-y-1 text-[#9BAAB6]">
                    {(shown.assumptions || []).map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
