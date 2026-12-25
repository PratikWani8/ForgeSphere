# System Architecture

ForgeSphere uses a **strictly isolated three-tier microservice architecture** backed by MongoDB and an optional external LLM provider (Groq API).

- The **Frontend** communicates exclusively with the **Express Backend** over REST (`/api/v1`) and WebSocket (Socket.IO).
- The **Express Backend** owns authentication, RBAC, MongoDB persistence, the deterministic simulation loop, and Socket.IO broadcasts.
- The **FastAPI AI Service** is stateless and performs mathematical/statistical computations, OR-Tools optimization, deterministic what-if simulation, and Groq Copilot orchestration.
- Internal Backend ↔ FastAPI calls (including Copilot tool callbacks) are authenticated with constant-time comparison of the `X-AI-Service-Secret` header.

---

## High-Level System Architecture

```mermaid
flowchart LR
    User["Browser User"] --> FE["React Frontend (:5173)\nVite / Nginx · R3F 3D · Zustand"]
    FE -->|"REST /api/v1 + JWT"| BE["Express Backend (:5000)\nRBAC · Simulation · Audit"]
    FE <-->|"Socket.IO + JWT"| BE
    BE -->|"Mongoose 8"| DB[("MongoDB (:27017)\nforgesphere")]
    BE -->|"HTTP + X-AI-Service-Secret"| AI["FastAPI AI Service (:8000)\nStats · OR-Tools · What-If"]
    AI -->|"Tool Callbacks\nPOST /api/v1/internal/copilot-tools/:toolName"| BE
    AI -->|"AsyncGroq SDK"| GROQ["Groq API\n(llama-3.3-70b-versatile)"]
```

---

## Component Architecture

```mermaid
flowchart TD
    subgraph Frontend["frontend/ (React 18 + TypeScript)"]
        Pages["12 Lazy-Loaded Pages\n(CommandCenter, DigitalTwin, etc.)"]
        Stores["Zustand Stores\n(useAuthStore, useFactoryStore)"]
        ApiSvc["Axios API Client\n(services/api.ts)"]
        Twin["Digital Twin\n(FactoryScene3D / FactoryMap2D)"]
        Pages --> Stores
        Pages --> ApiSvc
        Pages --> Twin
    end

    subgraph Backend["backend/ (Express + TypeScript)"]
        MW["Security & Middleware\n(Helmet, CORS, RateLimit, Sanitize, JWT, RBAC)"]
        Routes["6 Route Modules\n(14 mounted /api/v1 routers)"]
        Sim["Simulation Engine\n(simulationEngine.ts)"]
        Socket["Socket.IO Gateway\n(socketGateway.ts)"]
        Services["Services\n(aiClient, factorySnapshotService, auditService)"]
        Models["18 Mongoose Models"]
        MW --> Routes
        Routes --> Services
        Routes --> Models
        Sim --> Models
        Sim --> Socket
        Sim --> Services
    end

    subgraph AIService["ai-service/ (FastAPI + Python 3.11+)"]
        AIRoutes["FastAPI Router\n(app/api/routes.py)"]
        Intel["Intelligence Modules\n(Anomaly, Health, Risk, RUL, Energy, Production, Optimizer, Baselines)"]
        WhatIf["What-If Simulator\n(app/simulation/what_if.py)"]
        Copilot["GroqCopilotService\n(app/groq/client.py)"]
        Tools["Tool Registry\n(app/tools/registry.py)"]
        AIRoutes --> Intel
        AIRoutes --> WhatIf
        AIRoutes --> Copilot
        Copilot --> Tools
    end

    ApiSvc --> MW
    Stores <--> Socket
    Services --> AIRoutes
    Tools -->|"internal callbacks"| Routes
```

---

## Frontend-Backend Communication

| Channel | Protocol | Auth Mechanism | Purpose |
| :--- | :--- | :--- | :--- |
| REST API | HTTP/JSON (`/api/v1/*`) | `Authorization: Bearer <accessToken>` | CRUD operations, analytics queries, simulation controls, reports, Copilot chat |
| Real-time Stream | Socket.IO (`websocket`, `polling`) | `socket.handshake.auth.token` or `Authorization` header | Live telemetry, anomaly alerts, status updates, simulation ticks |

### Socket.IO Room Model

Upon authenticated connection in `backend/src/sockets/socketGateway.ts`, sockets join:
- `user:{userId}` — user-scoped notifications.
- `role:{role}` — role-targeted broadcasts (via `emitRoleEvent`).
- `factory:{factoryId}` — joined/left via `subscribe:factory` and `unsubscribe:factory`.
- `machine:{MACHINE_ID}` — joined/left via `subscribe:machine` and `unsubscribe:machine` (uppercased).

---

## Database Interaction

```mermaid
sequenceDiagram
    participant Sim as SimulationEngine
    participant DB as MongoDB
    participant AI as FastAPI AI Service
    participant WS as Socket.IO Gateway
    participant FE as React Frontend

    Sim->>DB: Insert Telemetry tick
    Sim->>AI: POST /analyze/anomalies, /machine-health, /failure-risk, /rul
    AI-->>Sim: Statistical scores & detected anomalies
    Sim->>DB: Persist MachineHealthRecord, FailureRiskRecord, RULRecord, MachineAnomaly
    Sim->>WS: emitFactoryEvent / emitMachineEvent
    WS-->>FE: Push real-time update to factory:{id} / machine:{id} rooms
```

---

## Backend Request Lifecycle

1. **Transport & Security Headers**: `x-powered-by` disabled, `helmet` applied, `cors` restricted to `FRONTEND_URL` origins with `credentials: true`.
2. **Compression & Parsing**: `compression()` and `express.json({ limit: '1mb' })`.
3. **Input Sanitization**: `sanitizeRequestInputs` strips unsafe MongoDB operators, dotted keys, and prototype pollution keys (`__proto__`, `constructor`, `prototype`).
4. **Logging**: `morgan('short')` (disabled when `NODE_ENV === 'test'`).
5. **Rate Limiting**:
   - Global `/api/v1`: `300` requests / 60s.
   - `/api/v1/auth/login` & `/api/v1/auth/register`: `25` requests / 15m (`60` in `test`).
   - `/api/v1/copilot`: `30` requests / 60s.
6. **Authentication & RBAC**: `authenticate` verifies JWT and active DB user; `requireRoles(...)` enforces role permissions; internal Copilot callback routes use `verifyAiServiceSecret`.
7. **Route Handler & Validation**: Wrapped with `asyncHandler`, validated via `zod`.
8. **Error Handling**: Unmatched paths pass through `notFoundHandler`; all errors serialize uniformly via `errorHandler`.

---

## Copilot Tool-Grounded Data Flow

```mermaid
sequenceDiagram
    participant FE as FactoryCopilotPage
    participant BE as Express Backend
    participant AI as FastAPI (GroqCopilotService)
    participant LLM as Groq API

    FE->>BE: POST /api/v1/copilot/chat (JWT)
    BE->>AI: POST /copilot/chat (X-AI-Service-Secret)
    AI->>LLM: Chat completion with 15 tool schemas
    LLM-->>AI: tool_calls requested
    AI->>BE: POST /api/v1/internal/copilot-tools/{toolName} (X-AI-Service-Secret)
    BE-->>AI: Grounded MongoDB / compute JSON result
    AI->>LLM: Follow-up completion with tool results
    LLM-->>AI: Structured operational answer
    AI-->>BE: CopilotChatResponse
    BE-->>FE: Persist conversation & return response
```
