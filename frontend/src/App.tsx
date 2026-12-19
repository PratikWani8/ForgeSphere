import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import { useAuthStore } from './stores/useAuthStore';
import { useFactoryStore } from './stores/useFactoryStore';
import { AppShell } from './components/layout/AppShell';
import { LoginPage } from './pages/LoginPage';
import { api, unwrap } from './services/api';
import { LoadingState } from './components/common/UiFeedback';

const CommandCenterPage = lazy(() =>
  import('./pages/CommandCenterPage').then((m) => ({ default: m.CommandCenterPage }))
);
const DigitalTwinPage = lazy(() =>
  import('./pages/DigitalTwinPage').then((m) => ({ default: m.DigitalTwinPage }))
);
const MachineIntelligencePage = lazy(() =>
  import('./pages/MachineIntelligencePage').then((m) => ({ default: m.MachineIntelligencePage }))
);
const ProductionAnalyticsPage = lazy(() =>
  import('./pages/ProductionAnalyticsPage').then((m) => ({ default: m.ProductionAnalyticsPage }))
);
const EnergyIntelligencePage = lazy(() =>
  import('./pages/EnergyIntelligencePage').then((m) => ({ default: m.EnergyIntelligencePage }))
);
const DecisionCenterPage = lazy(() =>
  import('./pages/DecisionCenterPage').then((m) => ({ default: m.DecisionCenterPage }))
);
const WhatIfSimulatorPage = lazy(() =>
  import('./pages/WhatIfSimulatorPage').then((m) => ({ default: m.WhatIfSimulatorPage }))
);
const MaintenanceCenterPage = lazy(() =>
  import('./pages/MaintenanceCenterPage').then((m) => ({ default: m.MaintenanceCenterPage }))
);
const FactoryCopilotPage = lazy(() =>
  import('./pages/FactoryCopilotPage').then((m) => ({ default: m.FactoryCopilotPage }))
);
const ReportsInsightsPage = lazy(() =>
  import('./pages/ReportsInsightsPage').then((m) => ({ default: m.ReportsInsightsPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);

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
    <MotionConfig reducedMotion="user">
      <Suspense
        fallback={
          <div className="flex h-[70dvh] items-center justify-center bg-[#101418]">
            <LoadingState label="Loading industrial intelligence module..." />
          </div>
        }
      >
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
      </Suspense>
    </MotionConfig>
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
