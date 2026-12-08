import React from 'react';
import { MachineStatus } from '../../types';

const STATUS_STYLES: Record<string, string> = {
  running: 'bg-[#32D583]/15 text-[#32D583] border-[#32D583]/40',
  healthy: 'bg-[#32D583]/15 text-[#32D583] border-[#32D583]/40',
  low: 'bg-[#32D583]/15 text-[#32D583] border-[#32D583]/40',
  operational: 'bg-[#32D583]/15 text-[#32D583] border-[#32D583]/40',
  completed: 'bg-[#32D583]/15 text-[#32D583] border-[#32D583]/40',
  approved: 'bg-[#00D5FF]/15 text-[#00D5FF] border-[#00D5FF]/40',
  scheduled: 'bg-[#00D5FF]/15 text-[#00D5FF] border-[#00D5FF]/40',
  maintenance: 'bg-[#00A9CC]/15 text-[#00D5FF] border-[#00A9CC]/40',
  'in progress': 'bg-[#00D5FF]/15 text-[#00D5FF] border-[#00D5FF]/40',
  in_progress: 'bg-[#00D5FF]/15 text-[#00D5FF] border-[#00D5FF]/40',
  warning: 'bg-[#F5B942]/15 text-[#F5B942] border-[#F5B942]/40',
  moderate: 'bg-[#F5B942]/15 text-[#F5B942] border-[#F5B942]/40',
  medium: 'bg-[#F5B942]/15 text-[#F5B942] border-[#F5B942]/40',
  pending: 'bg-[#F5B942]/15 text-[#F5B942] border-[#F5B942]/40',
  high: 'bg-[#FF8A32]/15 text-[#FF8A32] border-[#FF8A32]/40',
  degraded: 'bg-[#FF8A32]/15 text-[#FF8A32] border-[#FF8A32]/40',
  critical: 'bg-[#F04438]/15 text-[#F04438] border-[#F04438]/40',
  rejected: 'bg-[#F04438]/15 text-[#F04438] border-[#F04438]/40',
  offline: 'bg-[#9BAAB6]/15 text-[#9BAAB6] border-[#9BAAB6]/40',
  cancelled: 'bg-[#9BAAB6]/15 text-[#9BAAB6] border-[#9BAAB6]/40',
};

const DOT_COLOR: Record<MachineStatus, string> = {
  running: 'bg-[#32D583]',
  warning: 'bg-[#F5B942]',
  critical: 'bg-[#F04438]',
  maintenance: 'bg-[#00D5FF]',
  offline: 'bg-[#9BAAB6]',
};

export const StatusBadge: React.FC<{
  status: string;
  showDot?: boolean;
  className?: string;
}> = ({ status, showDot = false, className = '' }) => {
  const key = status.toLowerCase();
  const style = STATUS_STYLES[key] || 'bg-[#202830] text-[#9BAAB6] border-[#34414C]';
  const dot = DOT_COLOR[key as MachineStatus] || 'bg-current';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${style} ${className}`}
    >
      {showDot && <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />}
      {status.replace(/_/g, ' ')}
    </span>
  );
};
