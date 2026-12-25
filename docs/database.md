# Database Guide

ForgeSphere uses **MongoDB** accessed through **Mongoose 8** (`backend/src/config/database.ts`).

- `mongoose.set('strictQuery', true)` is enabled globally.
- `serverSelectionTimeoutMS` is set to `8000` ms.
- Connection URI is read from `env.MONGODB_URI` (default: `mongodb://localhost:27017/forgesphere`).
- The database is automatically seeded on server boot if empty via `ensureSeededFactory(false)` (or manually with `npm run seed` in `backend/`).

---

## Entity-Relationship Overview

```mermaid
erDiagram
    FACTORY ||--o{ PRODUCTION_LINE : contains
    FACTORY ||--o{ MACHINE : houses
    FACTORY ||--o{ TELEMETRY : records
    FACTORY ||--o{ MACHINE_ANOMALY : tracks
    FACTORY ||--o{ PRODUCTION_ORDER : schedules
    FACTORY ||--o{ PRODUCTION_RECORD : logs
    FACTORY ||--o{ ENERGY_RECORD : logs
    FACTORY ||--o{ MAINTENANCE_WORK_ORDER : tracks
    FACTORY ||--o{ RECOMMENDATION : generates
    FACTORY ||--o{ SIMULATION_SCENARIO : stores
    FACTORY ||--o{ SIMULATION_STATE : tracks
    FACTORY ||--o{ GENERATED_REPORT : saves

    MACHINE ||--o{ TELEMETRY : emits
    MACHINE ||--o{ MACHINE_ANOMALY : triggers
    MACHINE ||--o{ MACHINE_HEALTH_RECORD : scores
    MACHINE ||--o{ FAILURE_RISK_RECORD : scores
    MACHINE ||--o{ RUL_RECORD : estimates
    MACHINE ||--o{ MAINTENANCE_WORK_ORDER : requires

    USER ||--o{ COPILOT_CONVERSATION : owns
    USER ||--o{ NOTIFICATION : receives
    USER ||--o{ AUDIT_LOG : performs
```

---

## Mongoose Models Reference (18 Models)

All models live under `backend/src/models/`.

### 1. Core Users & Facility

| Model | File | Key Fields | Indexes & Notes |
| :--- | :--- | :--- | :--- |
| **`User`** | `User.ts` | `name`, `email` (unique, lowercase), `password` (`select: false`), `role` (enum: `Admin`, `Factory Manager`, `Maintenance Engineer`, `Production Manager`, `Analyst`), `profileImage`, `isActive`, `refreshTokenHash` (`select: false`) | Indexed on `email`, `role`, `isActive`. `timestamps: true`. |
| **`Factory`** | `Factory.ts` | `name`, `location`, `description`, `status` (`operational`, `degraded`, `maintenance`, `offline`), `productionCapacity`, `configuration` (`shiftHoursPerDay`, `targetOeePct`, `electricityRatePerKwh`, `currency`, `plannedDailyOutput`, `stages[]`) | Indexed on `status`. `timestamps: true`. |
| **`ProductionLine`** | `ProductionLine.ts` | `name`, `factoryId` (ref `Factory`), `stages[]` (`order`, `name`, `description`, `machineIds[]`, `targetCycleTimeSec`, `capacityPerHour`), `machineIds[]`, `capacity`, `status` (`active`, `degraded`, `paused`, `maintenance`) | Indexed on `factoryId`, `status`. `timestamps: true`. |
| **`Machine`** | `Machine.ts` | Machine identity (`machineId`, `factoryId`, `productionLineId`), type, stage, operating ranges, warning/critical thresholds, rolling baselines, status, power ratings, maintenance interval, 3D coordinates | Links to `Factory` and `ProductionLine`. |

### 2. Telemetry & Anomalies

| Model | File | Key Fields | Indexes & Notes |
| :--- | :--- | :--- | :--- |
| **`Telemetry`** | `Telemetry.ts` | `machineId` (uppercase), `factoryId` (ref `Factory`), optional metrics (`temperature`, `vibration`, `pressure`, `speed`, `torque`, `force`, `load`, `airflow`, `positioningAccuracy`, `throughput`, `cycleTime`, `errorCount`), required (`powerConsumption`, `operatingHours`, `productionCount`, `operatingState`), `goodCount`, `rejectedCount`, `timestamp`, `source` (`simulated` \| `gateway`), `simulationId` | Compound indexes `{ machineId: 1, timestamp: -1 }` and `{ factoryId: 1, timestamp: -1 }`. **TTL index** on `timestamp` expiring after `TELEMETRY_RETENTION_DAYS * 86400` seconds. `versionKey: false`. |
| **`MachineAnomaly`** | `MachineAnomaly.ts` | `anomalyId` (unique), `machineId` (uppercase), `factoryId`, `parameter`, `observedValue`, `expectedValue`, `baselineMean`, `zScore`, `ewmaValue`, `severity` (`low`, `medium`, `high`, `critical`), `detectionMethod`, `explanation`, `status` (`active`, `acknowledged`, `resolved`), `occurrenceCount`, `lastSeenAt`, `resolvedAt`, `timestamp` | Compound indexes `{ machineId: 1, parameter: 1, status: 1 }` and `{ factoryId: 1, status: 1, timestamp: -1 }`. `versionKey: false`. |

### 3. Intelligence Records (`IntelligenceRecords.ts`)

| Model | Purpose |
| :--- | :--- |
| **`MachineHealthRecord`** | Persisted multi-factor weighted health scores, categories, contributing factors, and calculation explanations over time. |
| **`FailureRiskRecord`** | Persisted rule-based operational failure-risk scores (non-probabilistic), categories, factors, and recommended actions. |
| **`RULRecord`** | Persisted Remaining Useful Life linear regression estimates, degradation rates, trends, assumptions, and `dataSufficiency` flags. |

### 4. Production & Energy Records (`ProductionRecords.ts`)

| Model | Purpose |
| :--- | :--- |
| **`ProductionOrder`** | Manufacturing orders used in production tracking and OR-Tools CP-SAT schedule optimization. |
| **`ProductionRecord`** | Shift/interval production counts (`plannedTime`, `operatingTime`, `actualCount`, `goodCount`, `idealCycleTime`) for OEE and bottleneck calculations. |
| **`EnergyRecord`** | Interval energy consumption records (active kWh, idle kWh, demand kW, good units) powering energy analytics and Holt forecasting. |

### 5. Operations, Simulation, Copilot & Governance (`OperationsRecords.ts`)

| Model | Purpose |
| :--- | :--- |
| **`MaintenanceWorkOrder`** | Work orders linked to machines and recommendations, tracking status, technician assignment, scheduling, and downtime. |
| **`Recommendation`** | Evidence-backed operational/AI recommendations with approval lifecycle (`Pending` → `Approved` / `Rejected` → `In Progress` → `Completed`). |
| **`SimulationScenario`** | Saved what-if scenarios, parameters, seed, and comparison outputs. |
| **`SimulationState`** | Active live simulation engine state (running/paused/stopped, speed multiplier, active fault regime, tick count). |
| **`CopilotConversation`** | Persisted Factory Copilot chat threads and tool-grounded assistant messages per user. |
| **`GeneratedReport`** | Saved operational reports generated from MongoDB aggregations for viewing and export. |
| **`Notification`** | User/factory alert and event notifications with read/unread state. |
| **`AuditLog`** | Immutable audit trail for security-relevant and operational mutations. |

---

## Data Persistence & Retention

- **Automatic Telemetry Expiration**: MongoDB automatically purges `Telemetry` documents older than `TELEMETRY_RETENTION_DAYS` (default `30` days, configurable between `1` and `365`).
- **Password & Token Protection**: In `UserSchema`, both `password` and `refreshTokenHash` have `select: false`, preventing accidental exposure in API queries.
- **No Unintended Data Loss on Maintenance**: Completing a maintenance work order persists service history without artificially resetting machine health to `100`.
