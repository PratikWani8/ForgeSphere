# Frontend Guide

The ForgeSphere frontend (`frontend/`) is a single-page application built with **React 18**, **TypeScript**, **Vite**, **Tailwind CSS**, **Zustand**, **TanStack Query**, **React Three Fiber**, and **Socket.IO Client**.

---

## Technology Stack

| Category | Packages |
| :--- | :--- |
| **Core & Routing** | `react` 18.3, `react-dom` 18.3, `react-router-dom` 6.28, `typescript` 5.6, `vite` |
| **State & Data** | `zustand` 5.0, `@tanstack/react-query` 5.60, `axios` 1.7, `socket.io-client` 4.8 |
| **Forms & Validation** | `react-hook-form` 7.53, `@hookform/resolvers` 3.9, `zod` 3.23 |
| **UI, Icons & Animation** | `tailwindcss` 3.4, `clsx`, `lucide-react` 0.460, `framer-motion` 11.11 |
| **3D & Charts** | `three` 0.169, `@react-three/fiber` 8.17, `@react-three/drei` 9.117, `recharts` 2.13 |
| **Export** | `jspdf` 2.5, `jspdf-autotable` 3.8 |

---

## Directory Structure

```text
frontend/src/
├── main.tsx                           # React root mount
├── App.tsx                            # QueryClient, BrowserRouter, lazy routes, ProtectedShell
├── index.css                          # Tailwind directives & global dark-theme styles
├── vite-env.d.ts                      # Vite client types
├── types/
│   └── index.ts                       # Shared domain TypeScript interfaces
├── services/
│   └── api.ts                         # Axios instance, interceptors, token refresh & unwrap()
├── stores/
│   ├── useAuthStore.ts                # Auth state, login/register/logout, fetchMe
│   └── useFactoryStore.ts             # Factory state, machines, telemetry, Socket.IO lifecycle
├── components/
│   ├── common/
│   │   ├── KpiCard.tsx                # Metric display card
│   │   ├── StatusBadge.tsx            # Machine/severity/status badge
│   │   └── UiFeedback.tsx             # LoadingState, EmptyState, ErrorBanner
│   ├── digital-twin/
│   │   ├── statusColors.ts            # Canonical machine status color palette
│   │   ├── FactoryMap2D.tsx           # 2D schematic fallback map
│   │   └── FactoryScene3D.tsx         # Interactive Three.js / R3F 3D plant scene
│   └── layout/
│       └── AppShell.tsx               # Navigation sidebar, top bar, notifications & outlet
├── pages/
│   ├── LoginPage.tsx
│   ├── CommandCenterPage.tsx
│   ├── DigitalTwinPage.tsx
│   ├── MachineIntelligencePage.tsx
│   ├── ProductionAnalyticsPage.tsx
│   ├── EnergyIntelligencePage.tsx
│   ├── DecisionCenterPage.tsx
│   ├── WhatIfSimulatorPage.tsx
│   ├── MaintenanceCenterPage.tsx
│   ├── FactoryCopilotPage.tsx
│   ├── ReportsInsightsPage.tsx
│   └── SettingsPage.tsx
└── test/                              # Vitest + React Testing Library suite
    ├── setup.ts
    ├── storesAndApi.test.ts
    └── app.test.tsx
```

---

## Application Entry Point & Routing

`frontend/src/main.tsx` mounts `<App />`, which wraps `<AppRoutes />` with `<QueryClientProvider>` and `<BrowserRouter>` (`frontend/src/App.tsx`).

- `QueryClient` defaults: `retry: 1`, `staleTime: 3000`.
- `MotionConfig` respects `reducedMotion="user"`.
- All operational pages are **code-split** with `React.lazy()` and rendered inside `<Suspense>` with `<LoadingState />`.
- Unauthenticated users attempting to access protected routes are redirected to `/login` by `ProtectedShell`.
- Once authenticated, `ProtectedShell` fetches `/factories` and initializes the Socket.IO connection for the active factory.

### Route Table

| Path | Component | Auth |
| :--- | :--- | :--- |
| `/login` | `LoginPage` | Public |
| `/` | `CommandCenterPage` | Protected |
| `/digital-twin` | `DigitalTwinPage` | Protected |
| `/machines` | `MachineIntelligencePage` | Protected |
| `/machines/:machineId` | `MachineIntelligencePage` | Protected |
| `/production` | `ProductionAnalyticsPage` | Protected |
| `/energy` | `EnergyIntelligencePage` | Protected |
| `/decisions` | `DecisionCenterPage` | Protected |
| `/simulator` | `WhatIfSimulatorPage` | Protected |
| `/maintenance` | `MaintenanceCenterPage` | Protected |
| `/copilot` | `FactoryCopilotPage` | Protected |
| `/reports` | `ReportsInsightsPage` | Protected |
| `/settings` | `SettingsPage` | Protected |
| `*` | Redirect to `/` | Protected |

---

## State Management & API Communication

### Zustand Stores
- **`useAuthStore`** (`src/stores/useAuthStore.ts`): Manages `user`, `accessToken`, `isLoading`, and `isHydrating`. Calls `/auth/me` on boot when a token is present.
- **`useFactoryStore`** (`src/stores/useFactoryStore.ts`): Manages Socket.IO connection (`connectSocket`, `disconnectSocket`), live telemetry updates, machine states, and real-time events.

### Axios API Client
- **`src/services/api.ts`**: Configures an Axios instance pointed at `VITE_API_BASE_URL`, attaches the Bearer token on requests, handles `401` token refresh, and exports `unwrap<T>(res)` to extract `res.data.data` from the backend's standardized envelope.

---

## Digital Twin Components

- **`FactoryScene3D.tsx`**: React Three Fiber / Three.js scene representing the facility layout with interactive machine selection, status-driven coloring from `statusColors.ts`, camera controls, and live updates.
- **`FactoryMap2D.tsx`**: Clean 2D floor schematic used automatically as a fallback when WebGL is unavailable or toggled by the user.

---

## Reusable UI & Feedback States

- `KpiCard.tsx` — standardized metric cards with values, labels, and trends.
- `StatusBadge.tsx` — consistent semantic badges for machine states (`running`, `warning`, `critical`, `maintenance`, `offline`) and anomaly/risk severities.
- `UiFeedback.tsx` — shared `LoadingState`, `EmptyState`, and `ErrorBanner` components used across pages and Suspense fallbacks.

---

## Development & Build Commands

```bash
cd frontend
npm install          # Install dependencies
npm run dev          # Start Vite dev server on http://localhost:5173
npm run typecheck    # Run TypeScript check (tsc --noEmit)
npm run build        # Type-check and build production bundle to dist/
npm run preview      # Preview production build on port 5173
npm test             # Run Vitest unit & integration tests
```
