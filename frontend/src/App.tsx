import React, { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore } from './stores/useAuthStore';
import { useFactoryStore } from './stores/useFactoryStore';
import { AppShell } from './components/layout/AppShell';
import { LoginPage } from './pages/LoginPage';
import { CommandCenterPage } from './pages/CommandCenterPage';
import { DigitalTwinPage } from './pages/DigitalTwinPage';
import { MachineIntelligencePage } from './pages/MachineIntelligencePage';
import { ProductionAnalyticsPage } from './pages/ProductionAnalyticsPage';
import { EnergyIntelligencePage } from './pages/EnergyIntelligencePage';
import { DecisionCenterPage } from './pages/DecisionCenterPage';
import { WhatIfSimulatorPage } from './pages/WhatIfSimulatorPage';
import { MaintenanceCenterPage } from './pages/MaintenanceCenterPage';
import { FactoryCopilotPage } from './pages/FactoryCopilotPage';
import { ReportsInsightsPage } from './pages/ReportsInsightsPage';
import { SettingsPage } from './pages/SettingsPage';
import { api, unwrap } from './services/api';
import { LoadingState } from './components/common/UiFeedback';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 3000,
    },
  },
});

const ProtectedShell: React.FC = () => {
  const { user, accessToken, isLoading, isHydrating } = useAuthStore();
  const { connectSocket, disconnectSocket } = useFactoryStore();

  useEffect(() => {
    if (!accessToken || !user) return;
    let cancelled = false;
    api
      .get('/factories')
      .then((res) => {
        if (cancelled) return;
        const factories = unwrap<Array<{ _id: string }>>(res);
        if (factories[0]?._id) {
          connectSocket(accessToken, factories[0]._id);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [accessToken, user, connectSocket]);

  useEffect(() => {
    if (!accessToken) disconnectSocket();
  }, [accessToken, disconnectSocket]);

  if ((isLoading || isHydrating) && accessToken && !user) {
    return (
      <div className="flex h-[100dvh] items-center justify-center bg-[#101418]">
        <LoadingState label="Verifying industrial control session..." />
      </div>
    );
  }

  if (!accessToken || !user) {
    return <Navigate to="/login" replace />;
  }

  return <AppShell />;
};

export const AppRoutes: React.FC = () => {
  const { fetchMe, accessToken, user } = useAuthStore();

  useEffect(() => {
    if (accessToken && !user) {
      void fetchMe();
    }
  }, [accessToken, user, fetchMe]);

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<ProtectedShell />}>
        <Route path="/" element={<CommandCenterPage />} />
        <Route path="/digital-twin" element={<DigitalTwinPage />} />
        <Route path="/machines" element={<MachineIntelligencePage />} />
        <Route path="/machines/:machineId" element={<MachineIntelligencePage />} />
        <Route path="/production" element={<ProductionAnalyticsPage />} />
        <Route path="/energy" element={<EnergyIntelligencePage />} />
        <Route path="/decisions" element={<DecisionCenterPage />} />
        <Route path="/simulator" element={<WhatIfSimulatorPage />} />
        <Route path="/maintenance" element={<MaintenanceCenterPage />} />
        <Route path="/copilot" element={<FactoryCopilotPage />} />
        <Route path="/reports" element={<ReportsInsightsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
