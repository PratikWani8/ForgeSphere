import { MachineStatus } from '../../types';

export const STATUS_COLORS: Record<MachineStatus, string> = {
  running: '#32D583',
  warning: '#F5B942',
  critical: '#F04438',
  maintenance: '#00A9CC',
  offline: '#6B7280',
};
