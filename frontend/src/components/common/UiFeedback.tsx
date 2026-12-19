import React from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';

export const ForgeLogo: React.FC<{ compact?: boolean }> = ({ compact = false }) => (
  <div className="flex items-center gap-2.5 select-none">
    <img
      src="/fs_logo.png"
      alt={compact ? 'ForgeSphere' : ''}
      aria-hidden={!compact}
      width={32}
      height={32}
      className="h-8 w-8 shrink-0 rounded-md object-contain"
    />
    {!compact && (
      <div className="leading-tight">
        <div className="text-sm font-bold tracking-wider text-[#F3F6F8]">
          FORGE<span className="text-[#00D5FF]">SPHERE</span>
        </div>
        <div className="text-[10px] font-medium uppercase tracking-widest text-[#9BAAB6]">
          Industrial Twin
        </div>
      </div>
    )}
  </div>
);

export const LoadingState: React.FC<{ label?: string }> = ({
  label = 'Loading telemetry and factory intelligence...',
}) => (
  <div
    role="status"
    aria-live="polite"
    className="scada-panel flex flex-col items-center justify-center gap-3 p-10 text-center"
  >
    <Loader2 className="h-7 w-7 animate-spin text-[#00D5FF]" aria-hidden="true" />
    <p className="text-sm text-[#9BAAB6]">{label}</p>
  </div>
);

export const ErrorBanner: React.FC<{ message: string; onRetry?: () => void }> = ({
  message,
  onRetry,
}) => (
  <div
    role="alert"
    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#F04438]/40 bg-[#F04438]/10 px-4 py-3 text-sm text-[#F3F6F8]"
  >
    <div className="flex items-center gap-2.5">
      <AlertTriangle className="h-4 w-4 shrink-0 text-[#F04438]" aria-hidden="true" />
      <span>{message}</span>
    </div>
    {onRetry && (
      <button
        type="button"
        onClick={onRetry}
        className="rounded border border-[#F04438]/50 px-3 py-1 text-xs font-medium hover:bg-[#F04438]/20"
      >
        Retry
      </button>
    )}
  </div>
);

export const EmptyState: React.FC<{ title: string; subtitle: string }> = ({ title, subtitle }) => (
  <div className="scada-panel flex flex-col items-center justify-center p-8 text-center">
    <p className="text-sm font-semibold text-[#F3F6F8]">{title}</p>
    <p className="mt-1 max-w-md text-xs text-[#9BAAB6]">{subtitle}</p>
  </div>
);
