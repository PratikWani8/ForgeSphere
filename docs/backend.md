# Backend Guide

The ForgeSphere backend (`backend/`) is a **Node.js / Express / TypeScript** API gateway that owns authentication, RBAC, MongoDB persistence, the deterministic telemetry simulation engine, Socket.IO real-time streaming, and orchestration of the FastAPI AI Intelligence Service.

---

## Technology Stack

| Category | Packages |
| :--- | :--- |
| **Runtime & Server** | Node.js 20+, `express` 4.21, `typescript` 5.6, `tsx` (dev runner) |
| **Database** | `mongoose` 8.8 (MongoDB) |
| **Realtime** | `socket.io` 4.8 |
| **Security & Validation** | `jsonwebtoken` 9.0, `bcryptjs` 2.4, `helmet` 8.0, `cors` 2.8, `express-rate-limit` 7.4, `zod` 3.23 |
| **Utilities & HTTP** | `axios` 1.7, `compression` 1.7, `morgan` 1.10, `dotenv` 16.4, `uuid` 11.0 |

---

## Directory Structure

```text
backend/src/
├── server.ts                                 # Bootstraps DB, seed, HTTP server, Socket.IO & sim loop
├── app.ts                                    # Express app, middleware pipeline & route mounting
├── config/
│   ├── env.ts                                # Zod-validated environment configuration
│   └── database.ts                           # Mongoose connect / disconnect helpers
├── middleware/
│   ├── auth.ts                               # JWT signing/verification, authenticate, requireRoles, verifyAiServiceSecret
│   ├── errorHandler.ts                       # Centralized error & 404 handlers
│   └── sanitize.ts                           # Strips Mongo operators, dotted keys & prototype pollution
├── models/                                   # 18 Mongoose models across 9 files
│   ├── User.ts
│   ├── Factory.ts
│   ├── ProductionLine.ts
│   ├── Machine.ts
│   ├── Telemetry.ts
│   ├── MachineAnomaly.ts
│   ├── ProductionRecords.ts
│   ├── OperationsRecords.ts
│   └── IntelligenceRecords.ts
├── routes/                                   # 6 route modules exporting 14 routers
│   ├── authRoutes.ts                         # /api/v1/auth
│   ├── factoryAndMachineRoutes.ts            # /api/v1/factories, /machines, /telemetry
│   ├── productionAndEnergyRoutes.ts          # /api/v1/production, /energy
│   ├── operationsRoutes.ts                   # /api/v1/recommendations, /scenarios, /maintenance
│   ├── simulationAndIntelligenceRoutes.ts    # /api/v1/simulation, /intelligence
│   └── copilotAndReportsRoutes.ts            # /api/v1/copilot, /reports, /notifications, /dashboard, /internal/copilot-tools
├── services/
│   ├── aiClient.ts                           # Axios wrapper for FastAPI AI Service
│   ├── auditService.ts                       # Records user/system audit logs
│   └── factorySnapshotService.ts             # Aggregates live factory state snapshots
├── simulation/
│   └── simulationEngine.ts                   # Seeded industrial telemetry & fault simulation loop
├── sockets/
│   └── socketGateway.ts                      # Authenticated Socket.IO server & room helpers
├── scripts/
│   └── seed.ts                               # CLI script to seed MongoDB
├── utils/
│   ├── apiResponse.ts                        # sendSuccess() and AppError class
│   ├── asyncHandler.ts                       # Async Express error-forwarding wrapper
│   ├── dbHelpers.ts                          # ObjectId checks, CSV cell escaping, pagination parsing
│   ├── logger.ts                             # Structured logger
│   └── seedData.ts                           # Default factory, line, machines & demo users
└── tests/
    ├── unit.test.ts
    └── backend.test.ts
```

---

## Server Initialization (`src/server.ts`)

1. Connects to MongoDB via `connectDatabase()`.
2. Calls `ensureSeededFactory(false)` to seed **Detroit Plant 01**, machines, production line, and demo accounts if the database is empty.
3. Creates the Express app (`createApp()`) and wraps it in a Node `http.Server`.
4. Attaches the Socket.IO gateway (`initSocketGateway(server)`).
5. Bootstraps the simulation engine (`simulationEngine.bootstrap()`).
6. Listens on `env.PORT` (default `5000`).
7. Registers graceful shutdown handlers for `SIGINT` and `SIGTERM` that stop the simulation loop, close the HTTP server, and disconnect MongoDB.

---

## Middleware Pipeline (`src/app.ts`)

Applied in order:
1. `app.disable('x-powered-by')`
2. `helmet` (with `crossOriginResourcePolicy: 'cross-origin'`, `referrerPolicy: 'strict-origin-when-cross-origin'`)
3. `cors` (origins parsed from comma-separated `env.FRONTEND_URL`, `credentials: true`)
4. `compression()`
5. `express.json({ limit: '1mb' })`
6. `sanitizeRequestInputs` — recursively strips MongoDB `$` operators, dotted keys, and prototype pollution keys (`__proto__`, `constructor`, `prototype`)
7. `morgan('short')` (skipped when `NODE_ENV === 'test'`)
8. Rate limiters:
   - `/api/v1`: `300` req / 60s
   - `/api/v1/auth/login` & `/api/v1/auth/register`: `25` req / 15m (`60` in `test`)
   - `/api/v1/copilot`: `30` req / 60s
9. Route handlers
10. `notFoundHandler` and `errorHandler`

---

## Mounted Route Groups

| Base Path | Module | Purpose |
| :--- | :--- | :--- |
| `/health` | `app.ts` | Health check including downstream AI service status |
| `/api/v1/auth` | `authRoutes.ts` | Register, login, refresh, logout, current user |
| `/api/v1/factories` | `factoryAndMachineRoutes.ts` | Factory listing, details, creation, configuration updates |
| `/api/v1/machines` | `factoryAndMachineRoutes.ts` | Machine CRUD, telemetry/health/anomalies/maintenance, baseline review |
| `/api/v1/telemetry` | `factoryAndMachineRoutes.ts` | Latest readings, historical series, gateway telemetry ingest |
| `/api/v1/simulation` | `simulationAndIntelligenceRoutes.ts` | Status, start/pause/resume/stop/reset, config, scenario injection |
| `/api/v1/intelligence` | `simulationAndIntelligenceRoutes.ts` | Overview, anomalies, health, failure risk, RUL, manual analyze |
| `/api/v1/production` | `productionAndEnergyRoutes.ts` | Overview, metrics, orders, bottlenecks, OR-Tools optimization |
| `/api/v1/energy` | `productionAndEnergyRoutes.ts` | Overview, consumption, per-machine energy, forecast, recommendations |
| `/api/v1/recommendations` | `operationsRoutes.ts` | List, detail, create, status approval workflow |
| `/api/v1/scenarios` | `operationsRoutes.ts` | What-if scenario CRUD, execute, retrieve results |
| `/api/v1/maintenance` | `operationsRoutes.ts` | Work order CRUD and status transitions |
| `/api/v1/copilot` | `copilotAndReportsRoutes.ts` | Chat completions and conversation history |
| `/api/v1/reports` | `copilotAndReportsRoutes.ts` | Report listing, generation, detail, CSV/JSON export |
| `/api/v1/notifications` | `copilotAndReportsRoutes.ts` | List notifications, mark one or all read |
| `/api/v1/dashboard` | `copilotAndReportsRoutes.ts` | Overview, analytics, and recent activity feed |
| `/api/v1/internal/copilot-tools` | `copilotAndReportsRoutes.ts` | Internal tool callbacks from FastAPI (`X-AI-Service-Secret`) |

---

## Core Services & Subsystems

- **`aiClient.ts`**: Axios client configured with `env.AI_SERVICE_URL` and `X-AI-Service-Secret`. Exposes typed methods for health checks, intelligence methods, anomaly/health/risk/RUL/baseline analysis, bottleneck/energy analysis, production optimization, what-if simulation, and Copilot chat.
- **`factorySnapshotService.ts`**: Builds consistent factory snapshots (machines, telemetry, orders, production/energy records, maintenance windows) for AI optimization, what-if scenarios, and reports.
- **`auditService.ts`**: Writes structured entries to the `AuditLog` collection for sensitive actions.
- **`simulationEngine.ts`**: Deterministic seeded simulation engine emitting telemetry ticks at `SIMULATION_INTERVAL_MS`, calling the AI service, persisting results, and broadcasting updates via Socket.IO.
- **`socketGateway.ts`**: Authenticated Socket.IO server managing `user:{id}`, `role:{role}`, `factory:{id}`, and `machine:{id}` rooms.

---

## AI Microservice Integration (`ai-service/`)

The FastAPI microservice (`ai-service/app/main.py`) runs on port `8000` and exposes stateless compute endpoints authenticated with `X-AI-Service-Secret`:

- `/health` — service status, model name, `groqConfigured` flag, `mlTrainingUsed: false`.
- `/intelligence/methods` — lists all training-free mathematical techniques.
- `/analyze/anomalies`, `/analyze/machine-health`, `/analyze/failure-risk`, `/analyze/rul`, `/analyze/adaptive-baselines`, `/analyze/energy`, `/analyze/bottlenecks`.
- `/optimize/production` — Google OR-Tools CP-SAT scheduler.
- `/simulate/scenario` — deterministic what-if simulator.
- `/copilot/chat` — `GroqCopilotService` with 15 tool schemas and `tenacity` retry logic.

---

## Server Execution Commands

```bash
cd backend
npm install          # Install dependencies
npm run seed         # Optional manual database seeding
npm run dev          # Development mode with hot reload
npm run typecheck    # TypeScript check without emitting files
npm run build        # Compile TypeScript to dist/
npm start            # Run production build (node dist/server.js)
npm test             # Run Vitest unit & integration tests
```
