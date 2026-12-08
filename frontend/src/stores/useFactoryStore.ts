import { create } from 'zustand';
import { io, Socket } from 'socket.io-client';
import {
  AnomalyItem,
  MachineItem,
  MachineStatus,
  NotificationItem,
  SimulationStateItem,
} from '../types';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000';

export interface ToastMessage {
  id: string;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical' | 'success';
}

interface FactoryRealtimeState {
  socket: Socket | null;
  connected: boolean;
  activeFactoryId: string | null;
  machinesById: Record<string, MachineItem>;
  simulation: SimulationStateItem | null;
  notifications: NotificationItem[];
  unreadCount: number;
  toasts: ToastMessage[];
  lastTelemetryUpdateAt: string | null;
  connectSocket: (token: string, factoryId: string) => void;
  disconnectSocket: () => void;
  hydrateMachines: (machines: MachineItem[]) => void;
  hydrateSimulation: (sim: SimulationStateItem | null) => void;
  hydrateNotifications: (items: NotificationItem[]) => void;
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
}

export const useFactoryStore = create<FactoryRealtimeState>((set, get) => ({
  socket: null,
  connected: false,
  activeFactoryId: null,
  machinesById: {},
  simulation: null,
  notifications: [],
  unreadCount: 0,
  toasts: [],
  lastTelemetryUpdateAt: null,

  hydrateMachines: (machines) => {
    const map: Record<string, MachineItem> = {};
    for (const m of machines) {
      map[m.machineId] = m;
    }
    set({ machinesById: map });
  },

  hydrateSimulation: (sim) => set({ simulation: sim }),

  hydrateNotifications: (items) =>
    set({
      notifications: items,
      unreadCount: items.filter((n) => !n.isRead).length,
    }),

  pushToast: (toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((s) => ({ toasts: [{ ...toast, id }, ...s.toasts].slice(0, 4) }));
    setTimeout(() => {
      get().dismissToast(id);
    }, 5000);
  },

  dismissToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  connectSocket: (token, factoryId) => {
    const existing = get().socket;
    if (existing && get().activeFactoryId === factoryId) {
      return;
    }
    if (existing) {
      existing.disconnect();
    }

    const socket = io(SOCKET_URL, {
      auth: { token },
      transports: ['websocket', 'polling'],
    });

    socket.on('connect', () => {
      set({ connected: true, activeFactoryId: factoryId });
      socket.emit('subscribe:factory', factoryId);
    });

    socket.on('disconnect', () => {
      set({ connected: false });
    });

    socket.on(
      'telemetry:updated',
      (payload: {
        machineId: string;
        status: MachineStatus;
        telemetry: Record<string, number | string>;
        health: MachineItem['currentHealth'];
      }) => {
        set((s) => {
          const target = s.machinesById[payload.machineId];
          if (!target) return s;
          return {
            lastTelemetryUpdateAt: new Date().toISOString(),
            machinesById: {
              ...s.machinesById,
              [payload.machineId]: {
                ...target,
                status: payload.status,
                currentTelemetry: payload.telemetry,
                currentHealth: payload.health ?? target.currentHealth,
              },
            },
          };
        });
      }
    );

    socket.on(
      'machine:status-changed',
      (payload: { machineId: string; previousStatus: MachineStatus; status: MachineStatus }) => {
        set((s) => {
          const target = s.machinesById[payload.machineId];
          if (!target) return s;
          return {
            machinesById: {
              ...s.machinesById,
              [payload.machineId]: { ...target, status: payload.status },
            },
          };
        });
        if (payload.status === 'warning' || payload.status === 'critical' || payload.status === 'offline') {
          get().pushToast({
            title: `${payload.machineId} Status: ${payload.status.toUpperCase()}`,
            message: `Transitioned from ${payload.previousStatus} to ${payload.status}.`,
            severity: payload.status === 'warning' ? 'warning' : 'critical',
          });
        }
      }
    );

    socket.on(
      'machine:health-updated',
      (payload: { machineId: string; health: MachineItem['currentHealth'] }) => {
        set((s) => {
          const target = s.machinesById[payload.machineId];
          if (!target) return s;
          return {
            machinesById: {
              ...s.machinesById,
              [payload.machineId]: { ...target, currentHealth: payload.health },
            },
          };
        });
      }
    );

    socket.on('anomaly:detected', (anom: AnomalyItem) => {
      set((s) => {
        const target = s.machinesById[anom.machineId];
        if (!target) return s;
        return {
          machinesById: {
            ...s.machinesById,
            [anom.machineId]: { ...target, latestAnomaly: anom },
          },
        };
      });
    });

    socket.on('simulation:status-changed', (payload: Partial<SimulationStateItem>) => {
      set((s) => ({
        simulation: s.simulation
          ? { ...s.simulation, ...payload }
          : (payload as SimulationStateItem),
      }));
    });

    socket.on('notification:created', (notif: NotificationItem) => {
      set((s) => ({
        notifications: [notif, ...s.notifications].slice(0, 50),
        unreadCount: s.unreadCount + 1,
      }));
      get().pushToast({
        title: notif.title,
        message: notif.message,
        severity: notif.severity,
      });
    });

    set({ socket, activeFactoryId: factoryId });
  },

  disconnectSocket: () => {
    const s = get().socket;
    if (s) s.disconnect();
    set({ socket: null, connected: false, activeFactoryId: null });
  },
}));
