import React from 'react';
import { LucideIcon } from 'lucide-react';

interface KpiCardProps {
  label: string;
  value: string | number;
  sublabel?: string;
  icon: LucideIcon;
  accent?: 'cyan' | 'green' | 'yellow' | 'orange' | 'red';
}

const ACCENTS = {
  cyan: 'text-[#00D5FF] border-[#00D5FF]/30 bg-[#00D5FF]/10',
  green: 'text-[#32D583] border-[#32D583]/30 bg-[#32D583]/10',
  yellow: 'text-[#F5B942] border-[#F5B942]/30 bg-[#F5B942]/10',
  orange: 'text-[#FF8A32] border-[#FF8A32]/30 bg-[#FF8A32]/10',
  red: 'text-[#F04438] border-[#F04438]/30 bg-[#F04438]/10',
};

export const KpiCard: React.FC<KpiCardProps> = ({
  label,
  value,
  sublabel,
  icon: Icon,
  accent = 'cyan',
}) => (
  <div className="scada-card flex items-start justify-between gap-3 p-3.5 sm:p-4 transition-colors hover:border-[#4A5B69] min-w-0">
    <div className="min-w-0 flex-1">
      <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-[#9BAAB6]">
        {label}
      </p>
      <p className="mt-1.5 truncate font-mono text-xl sm:text-2xl font-bold text-[#F3F6F8]">
        {value}
      </p>
      {sublabel && <p className="mt-1 truncate text-xs text-[#9BAAB6]">{sublabel}</p>}
    </div>
    <div className={`shrink-0 rounded-lg border p-2 sm:p-2.5 ${ACCENTS[accent]}`}>
      <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
    </div>
  </div>
);
