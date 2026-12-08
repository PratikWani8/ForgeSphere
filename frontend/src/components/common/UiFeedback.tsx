import React from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';

export const ForgeLogo: React.FC<{ compact?: boolean }> = ({ compact = false }) => (
  <div className="flex items-center gap-2.5 select-none">
    <svg width="32" height="32" viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="32" height="32" rx="7" fill="#171D23" stroke="#00D5FF" strokeWidth="1.75" />
      <path
        d="M18 7L27 12.2V23.8L18 29L9 23.8V12.2L18 7Z"
        stroke="#00D5FF"
        strokeWidth="1.6"
        fill="#202830"
      />
      <circle cx="18" cy="18" r="4.2" fill="#FF8A32" />
      <path d="M18 7V13.8M27 12.2L21.8 15.6M9 12.2L14.2 15.6M18 29V22.2" stroke="#00D5FF" strokeWidth="1.4" />
    </svg>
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
