import { create } from 'zustand';
import { api, unwrap } from '../services/api';
import { AuthUser, UserRole } from '../types';

interface AuthState {
  user: AuthUser | null;
  accessToken: string | null;
  isLoading: boolean;
  isHydrating: boolean;
  error: string | null;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string, role?: UserRole) => Promise<void>;
  logout: () => Promise<void>;
  fetchMe: () => Promise<void>;
  clearError: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  accessToken: localStorage.getItem('forgesphere_access_token'),
  isLoading: false,
  isHydrating: Boolean(localStorage.getItem('forgesphere_access_token')),
  error: null,

  login: async (email, password) => {
    set({ isLoading: true, error: null });
    try {
      const data = unwrap<{ user: AuthUser; accessToken: string; refreshToken: string }>(
        await api.post('/auth/login', { email, password })
      );
      localStorage.setItem('forgesphere_access_token', data.accessToken);
      localStorage.setItem('forgesphere_refresh_token', data.refreshToken);
      set({ user: data.user, accessToken: data.accessToken, isLoading: false, isHydrating: false });
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error
          ?.message || 'Login failed';
      set({ error: msg, isLoading: false });
      throw err;
    }
  },

  register: async (name, email, password, role = 'Analyst') => {
    set({ isLoading: true, error: null });
    try {
      const data = unwrap<{ user: AuthUser; accessToken: string; refreshToken: string }>(
        await api.post('/auth/register', { name, email, password, role })
      );
      localStorage.setItem('forgesphere_access_token', data.accessToken);
      localStorage.setItem('forgesphere_refresh_token', data.refreshToken);
      set({ user: data.user, accessToken: data.accessToken, isLoading: false, isHydrating: false });
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error
          ?.message || 'Registration failed';
      set({ error: msg, isLoading: false });
      throw err;
    }
  },

  logout: async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // ignore logout network errors
    }
    localStorage.removeItem('forgesphere_access_token');
    localStorage.removeItem('forgesphere_refresh_token');
    set({ user: null, accessToken: null, isHydrating: false });
  },

  fetchMe: async () => {
    const token = localStorage.getItem('forgesphere_access_token');
    if (!token) {
      set({ user: null, accessToken: null, isHydrating: false });
      return;
    }
    set({ isLoading: true, isHydrating: true });
    try {
      const user = unwrap<AuthUser>(await api.get('/auth/me'));
      set({ user, accessToken: token, isLoading: false, isHydrating: false });
    } catch {
      localStorage.removeItem('forgesphere_access_token');
      localStorage.removeItem('forgesphere_refresh_token');
      set({ user: null, accessToken: null, isLoading: false, isHydrating: false });
    }
  },

  clearError: () => set({ error: null }),
}));
