# Implemented Features

This document describes the features actually implemented across the ForgeSphere frontend, backend, database, and AI service.

---

## 1. Command Center
- **Purpose**: Provide a single operational view of factory health, simulation controls, and alerts.
- **How It Works**: Queries `/api/v1/dashboard/overview` and subscribes to live Socket.IO factory events via `useFactoryStore`. Authorized roles can start, pause, resume, stop, reset, configure speed, and inject fault scenarios.
- **Frontend**: `frontend/src/pages/CommandCenterPage.tsx`
- **Backend**: `dashboardRouter` (`copilotAndReportsRoutes.ts`), `simulationRouter` (`simulationAndIntelligenceRoutes.ts`), `simulationEngine.ts`
- **Models**: `SimulationState`, `Telemetry`, `Machine`, `MachineAnomaly`, `MaintenanceWorkOrder`

---

## 2. Factory Digital Twin (3D + 2D Fallback)
- **Purpose**: Visualize machine placement, operating zones, and live health/status on the shop floor.
- **How It Works**: Renders an interactive Three.js / React Three Fiber scene (`FactoryScene3D.tsx`) with live status coloring (`statusColors.ts`). Automatically falls back to a 2D schematic (`FactoryMap2D.tsx`) when WebGL is unavailable. Selecting a machine opens inspection details.
- **Frontend**: `DigitalTwinPage.tsx`, `FactoryScene3D.tsx`, `FactoryMap2D.tsx`, `statusColors.ts`
- **Backend**: `machineRouter`, `socketGateway.ts`
- **Models**: `Machine`, `Factory`, `ProductionLine`

---

## 3. Machine Intelligence & Anomaly Detection
- **Purpose**: Detect telemetry anomalies early and provide explainable health, failure-risk, and RUL insights.
- **How It Works**: On each simulation tick or manual `POST /api/v1/intelligence/analyze/:machineId`, the backend sends telemetry history and machine thresholds to FastAPI:
  - **Anomaly Detection** (`detector.py`): Moving average, Z-score, EWMA, and warning/critical thresholds.
  - **Health Scoring** (`calculator.py`): Weighted multi-factor penalty model.
  - **Failure Risk** (`scorer.py`): Non-probabilistic rule-based operational risk score.
  - **RUL Estimation** (`estimator.py`): Linear regression over operating hours with `min_rul_samples` sufficiency guard (`6` samples minimum).
- **Frontend**: `MachineIntelligencePage.tsx`
- **Backend**: `intelligenceRouter`, `machineRouter`, `aiClient.ts`
- **Models**: `MachineAnomaly`, `MachineHealthRecord`, `FailureRiskRecord`, `RULRecord`, `Telemetry`

---

## 4. Production Analytics & OR-Tools Optimization
- **Purpose**: Track OEE, detect line bottlenecks, manage orders, and optimize schedules.
- **How It Works**: FastAPI `production_analysis/analyzer.py` computes zero-denominator-safe Availability, Performance, Quality, and OEE. `optimization/scheduler.py` uses Google OR-Tools `cp_model` to schedule production orders against effective bottleneck rates and maintenance windows.
- **Frontend**: `ProductionAnalyticsPage.tsx`
- **Backend**: `productionRouter` (`productionAndEnergyRoutes.ts`)
- **Models**: `ProductionOrder`, `ProductionRecord`, `Machine`

---

## 5. Energy Intelligence
- **Purpose**: Monitor total vs. idle energy consumption, energy intensity per good unit, peak demand, and near-term forecasts.
- **How It Works**: FastAPI `energy_analysis/analyzer.py` aggregates `EnergyRecord` entries and applies damped Holt double exponential smoothing for multi-step energy forecasting.
- **Frontend**: `EnergyIntelligencePage.tsx`
- **Backend**: `energyRouter` (`productionAndEnergyRoutes.ts`)
- **Models**: `EnergyRecord`

---

## 6. AI Decision Center
- **Purpose**: Track evidence-backed operational recommendations with human-in-the-loop approval.
- **How It Works**: Users review, approve, reject, or progress recommendations via `PATCH /api/v1/recommendations/:id/status` and can initiate maintenance work orders.
- **Frontend**: `DecisionCenterPage.tsx`
- **Backend**: `recommendationRouter` (`operationsRoutes.ts`)
- **Models**: `Recommendation`, `MaintenanceWorkOrder`, `AuditLog`

---

## 7. What-If Scenario Simulator
- **Purpose**: Compare disruptions and mitigation strategies in isolation without altering live production data.
- **How It Works**: Uses `factorySnapshotService.ts` to capture a read-only plant snapshot and submits it to FastAPI `POST /simulate/scenario` (`app/simulation/what_if.py`). Returns deterministic seeded comparisons for **Current Conditions**, **Simulated Scenario**, and **Mitigation Strategy**.
- **Frontend**: `WhatIfSimulatorPage.tsx`
- **Backend**: `scenarioRouter` (`operationsRoutes.ts`), `factorySnapshotService.ts`
- **Models**: `SimulationScenario`

---

## 8. Maintenance Center
- **Purpose**: Manage maintenance work order lifecycles, technician assignments, and downtime tracking.
- **How It Works**: Full CRUD and status transitions via `/api/v1/maintenance`. Service completion records maintenance history without forcing machine health to `100`.
- **Frontend**: `MaintenanceCenterPage.tsx`
- **Backend**: `maintenanceRouter` (`operationsRoutes.ts`)
- **Models**: `MaintenanceWorkOrder`, `Machine`, `AuditLog`

---

## 9. Factory Copilot (Groq Tool-Grounded Assistant)
- **Purpose**: Let operators ask natural-language questions backed strictly by live operational data.
- **How It Works**: `GroqCopilotService` (`ai-service/app/groq/client.py`) calls the Groq API with 15 tool schemas defined in `ai-service/app/tools/registry.py`. Tool calls are executed back against `POST /api/v1/internal/copilot-tools/:toolName` authenticated with `X-AI-Service-Secret`. Supports English (`en`), Hindi (`hi`), and Marathi (`mr`) response directives.
- **Frontend**: `FactoryCopilotPage.tsx`
- **Backend**: `copilotRouter`, `internalToolsRouter` (`copilotAndReportsRoutes.ts`)
- **Models**: `CopilotConversation`

---

## 10. Reports & Insights
- **Purpose**: Generate, persist, inspect, and export operational reports from MongoDB.
- **How It Works**: Backend builds persisted `GeneratedReport` documents and supports formula-safe CSV export (`escapeCsvCell` in `dbHelpers.ts`). Frontend uses `jsPDF` + `jspdf-autotable` for client-side PDF export.
- **Frontend**: `ReportsInsightsPage.tsx`
- **Backend**: `reportsRouter` (`copilotAndReportsRoutes.ts`)
- **Models**: `GeneratedReport`

---

## 11. Settings & Adaptive Baselines
- **Purpose**: Manage factory targets/tariffs and approve or reject adaptive baseline drift proposals.
- **How It Works**: FastAPI `adaptive_baselines.py` proposes bounded baseline updates only when rolling drift is within `0.8`–`3.0` sigma and never crosses warning/critical safety limits. Engineers approve or reject proposals via `POST /api/v1/machines/:id/baselines/:parameter/review`.
- **Frontend**: `SettingsPage.tsx`
- **Backend**: `factoryRouter`, `machineRouter`
- **Models**: `Factory`, `Machine`, `AuditLog`
