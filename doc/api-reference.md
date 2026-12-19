# API Reference

ForgeSphere exposes two HTTP APIs:
1. **Backend REST API** (`http://localhost:5000/api/v1`) — consumed by the React frontend.
2. **AI Intelligence Service API** (`http://localhost:8000`) — internal microservice consumed by the backend only.

---

## Response Envelope & Error Format (Backend)

Success responses use `sendSuccess()`:
```json
{
  "success": true,
  "data": { ... }
}
```

Error responses use `errorHandler`:
```json
{
  "success": false,
  "error": {
    "code": "UNAUTHORIZED",
    "message": "Authentication required"
  }
}
```

Common status codes: `200`, `201`, `400` (validation error), `401` (unauthorized), `403` (forbidden), `404` (not found), `429` (rate limit), `500` (internal error).

---

## 1. Health (`backend/src/app.ts`)

| Method | Route | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Public | Returns backend status, environment, and downstream AI service health. |

---

## 2. Authentication (`/api/v1/auth`)

Defined in `backend/src/routes/authRoutes.ts`. Rate limited (`25` req / 15m on `/login` and `/register`).

| Method | Route | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/register` | Public | Register a new user account (default role: `Analyst`). |
| `POST` | `/api/v1/auth/login` | Public | Authenticate with email/password; returns access & refresh tokens + user. |
| `POST` | `/api/v1/auth/refresh` | Public | Exchange a valid refresh token for a new token pair. |
| `POST` | `/api/v1/auth/logout` | JWT | Invalidate the user's stored refresh token. |
| `GET` | `/api/v1/auth/me` | JWT | Return the currently authenticated user profile. |

---

## 3. Factories, Machines & Telemetry (`factoryAndMachineRoutes.ts`)

All routes require JWT authentication.

### Factories (`/api/v1/factories`)
| Method | Route | Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/factories` | Any auth | List factories. |
| `GET` | `/api/v1/factories/:id` | Any auth | Retrieve factory details and configuration. |
| `POST` | `/api/v1/factories` | `Admin`, `Factory Manager` | Create a new factory. |
| `PUT` | `/api/v1/factories/:id` | `Admin`, `Factory Manager` | Update factory metadata/settings (tariffs, OEE targets, shift hours). |

### Machines (`/api/v1/machines`)
| Method | Route | Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/machines` | Any auth | List machines with optional filters. |
| `GET` | `/api/v1/machines/:id` | Any auth | Get machine details, thresholds, ranges, and latest state. |
| `POST` | `/api/v1/machines` | `Admin`, `Factory Manager` | Register a new machine. |
| `PUT` | `/api/v1/machines/:id` | `Admin`, `Factory Manager`, `Maintenance Engineer` | Update machine configuration or thresholds. |
| `GET` | `/api/v1/machines/:id/telemetry` | Any auth | Retrieve recent telemetry for a machine. |
| `GET` | `/api/v1/machines/:id/health` | Any auth | Retrieve health score history for a machine. |
| `GET` | `/api/v1/machines/:id/anomalies` | Any auth | List anomalies recorded for a machine. |
| `GET` | `/api/v1/machines/:id/maintenance` | Any auth | List maintenance work orders for a machine. |
| `POST` | `/api/v1/machines/:id/baselines/:parameter/review` | `Admin`, `Factory Manager`, `Maintenance Engineer` | Approve or reject an Adaptive Factory Intelligence baseline shift proposal. |

### Telemetry (`/api/v1/telemetry`)
| Method | Route | Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/telemetry/latest` | Any auth | Latest telemetry readings across machines. |
| `GET` | `/api/v1/telemetry/history` | Any auth | Historical time-series telemetry records. |
| `POST` | `/api/v1/telemetry/ingest` | `Admin`, `Factory Manager`, `Maintenance Engineer` | Ingest an external gateway telemetry reading. |

---

## 4. Simulation & Intelligence (`simulationAndIntelligenceRoutes.ts`)

### Simulation (`/api/v1/simulation`)
| Method | Route | Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/simulation/status` | Any auth | Retrieve current simulation engine status, speed, and active regime. |
| `POST` | `/api/v1/simulation/start` | `Admin`, `Factory Manager`, `Production Manager`, `Maintenance Engineer` | Start the simulation engine. |
| `POST` | `/api/v1/simulation/pause` | `Admin`, `Factory Manager`, `Production Manager`, `Maintenance Engineer` | Pause telemetry emission. |
| `POST` | `/api/v1/simulation/resume` | `Admin`, `Factory Manager`, `Production Manager`, `Maintenance Engineer` | Resume a paused simulation. |
| `POST` | `/api/v1/simulation/stop` | `Admin`, `Factory Manager`, `Production Manager`, `Maintenance Engineer` | Stop the simulation loop. |
| `POST` | `/api/v1/simulation/reset` | `Admin`, `Factory Manager`, `Maintenance Engineer` | Reset simulation state to baseline. |
| `PUT` | `/api/v1/simulation/config` | `Admin`, `Factory Manager`, `Production Manager`, `Maintenance Engineer` | Update simulation speed/interval configuration. |
| `POST` | `/api/v1/simulation/scenarios` | `Admin`, `Factory Manager`, `Production Manager`, `Maintenance Engineer` | Inject a fault/operating scenario into the live simulation. |

### Intelligence (`/api/v1/intelligence`)
| Method | Route | Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/intelligence/overview` | Any auth | Aggregated health, risk, RUL, and anomaly overview. |
| `GET` | `/api/v1/intelligence/anomalies` | Any auth | List anomalies with filtering. |
| `PATCH` | `/api/v1/intelligence/anomalies/:id/status` | `Admin`, `Factory Manager`, `Maintenance Engineer` | Acknowledge or resolve an anomaly. |
| `GET` | `/api/v1/intelligence/health` | Any auth | Retrieve latest machine health records. |
| `GET` | `/api/v1/intelligence/failure-risk` | Any auth | Retrieve latest rule-based failure-risk records. |
| `GET` | `/api/v1/intelligence/rul` | Any auth | Retrieve latest RUL estimates and data sufficiency flags. |
| `POST` | `/api/v1/intelligence/analyze/:machineId` | `Admin`, `Factory Manager`, `Maintenance Engineer`, `Analyst` | Trigger on-demand statistical analysis for a machine. |

---

## 5. Production & Energy (`productionAndEnergyRoutes.ts`)

### Production (`/api/v1/production`)
| Method | Route | Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/production/overview` | Any auth | High-level production KPIs and OEE summary. |
| `GET` | `/api/v1/production/metrics` | Any auth | Detailed time-series production metrics. |
| `GET` | `/api/v1/production/orders` | Any auth | List production orders. |
| `POST` | `/api/v1/production/orders` | `Admin`, `Factory Manager`, `Production Manager` | Create a new production order. |
| `GET` | `/api/v1/production/bottlenecks` | Any auth | Identify production line bottlenecks via AI service. |
| `POST` | `/api/v1/production/optimize` | `Admin`, `Factory Manager`, `Production Manager`, `Analyst` | Run Google OR-Tools CP-SAT schedule optimization. |

### Energy (`/api/v1/energy`)
| Method | Route | Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/energy/overview` | Any auth | Total vs. idle energy, peak demand, and cost summary. |
| `GET` | `/api/v1/energy/consumption` | Any auth | Historical energy consumption records. |
| `GET` | `/api/v1/energy/machine/:machineId` | Any auth | Energy metrics scoped to a specific machine. |
| `GET` | `/api/v1/energy/forecast` | Any auth | Holt linear trend energy forecast. |
| `GET` | `/api/v1/energy/recommendations` | Any auth | Energy efficiency opportunities and suggestions. |

---

## 6. Operations (`operationsRoutes.ts`)

### Recommendations (`/api/v1/recommendations`)
| Method | Route | Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/recommendations` | Any auth | List recommendations. |
| `GET` | `/api/v1/recommendations/:id` | Any auth | Get recommendation detail. |
| `POST` | `/api/v1/recommendations` | `Admin`, `Factory Manager`, `Maintenance Engineer`, `Production Manager` | Create a recommendation. |
| `PATCH` | `/api/v1/recommendations/:id/status` | `Admin`, `Factory Manager`, `Maintenance Engineer`, `Production Manager` | Transition recommendation status (e.g., approve/reject/complete). |

### What-If Scenarios (`/api/v1/scenarios`)
| Method | Route | Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/scenarios` | Any auth | List saved what-if scenarios. |
| `GET` | `/api/v1/scenarios/:id` | Any auth | Get scenario detail. |
| `POST` | `/api/v1/scenarios` | `Admin`, `Factory Manager`, `Production Manager`, `Maintenance Engineer`, `Analyst` | Save a new what-if scenario. |
| `POST` | `/api/v1/scenarios/:id/run` | `Admin`, `Factory Manager`, `Production Manager`, `Maintenance Engineer`, `Analyst` | Execute scenario via AI service without mutating live state. |
| `GET` | `/api/v1/scenarios/:id/results` | Any auth | Retrieve comparison results for a scenario. |
| `DELETE` | `/api/v1/scenarios/:id` | `Admin`, `Factory Manager`, `Production Manager`, `Analyst` | Delete a saved scenario. |

### Maintenance (`/api/v1/maintenance`)
| Method | Route | Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/maintenance` | Any auth | List maintenance work orders. |
| `GET` | `/api/v1/maintenance/:id` | Any auth | Get work order details. |
| `POST` | `/api/v1/maintenance` | `Admin`, `Factory Manager`, `Maintenance Engineer`, `Production Manager` | Create a maintenance work order. |
| `PUT` | `/api/v1/maintenance/:id` | `Admin`, `Factory Manager`, `Maintenance Engineer` | Update a maintenance work order. |
| `PATCH` | `/api/v1/maintenance/:id/status` | `Admin`, `Factory Manager`, `Maintenance Engineer` | Transition work order status. |

---

## 7. Copilot, Reports, Notifications & Dashboard (`copilotAndReportsRoutes.ts`)

### Copilot (`/api/v1/copilot`, rate limited `30` req / 60s)
| Method | Route | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/copilot/chat` | JWT | Send a message to the tool-grounded Factory Copilot. |
| `GET` | `/api/v1/copilot/conversations` | JWT | List user's Copilot conversations. |
| `GET` | `/api/v1/copilot/conversations/:id` | JWT | Retrieve messages for a conversation. |
| `DELETE` | `/api/v1/copilot/conversations/:id` | JWT | Delete a conversation. |

### Reports (`/api/v1/reports`)
| Method | Route | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/reports` | JWT | List generated reports. |
| `POST` | `/api/v1/reports/generate` | JWT | Generate and persist a new operational report. |
| `GET` | `/api/v1/reports/:id` | JWT | Retrieve report details. |
| `GET` | `/api/v1/reports/:id/export` | JWT | Export a report (e.g., formula-safe CSV). |

### Notifications (`/api/v1/notifications`)
| Method | Route | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/notifications` | JWT | List user/factory notifications. |
| `PATCH` | `/api/v1/notifications/read-all` | JWT | Mark all notifications as read. |
| `PATCH` | `/api/v1/notifications/:id/read` | JWT | Mark a single notification as read. |

### Dashboard (`/api/v1/dashboard`)
| Method | Route | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/dashboard/overview` | JWT | Aggregated Command Center KPI snapshot. |
| `GET` | `/api/v1/dashboard/analytics` | JWT | Dashboard analytics series. |
| `GET` | `/api/v1/dashboard/activity` | JWT | Recent operational and audit activity feed. |

### Internal Copilot Tool Callback (`/api/v1/internal/copilot-tools`)
| Method | Route | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/internal/copilot-tools/:toolName` | `X-AI-Service-Secret` | Executed exclusively by the FastAPI AI service during Copilot tool calls. |

---

## 8. AI Intelligence Service API (`ai-service/app/api/routes.py`)

All endpoints except `GET /health` require header `X-AI-Service-Secret: <AI_SERVICE_SECRET>`.

| Method | Route | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | Service status, `environment`, `groqModel`, `groqConfigured`, `mlTrainingUsed: false`. |
| `GET` | `/intelligence/methods` | Metadata describing every training-free statistical/mathematical technique. |
| `POST` | `/analyze/anomalies` | Moving average, Z-score, EWMA, and threshold-based anomaly detection. |
| `POST` | `/analyze/machine-health` | Weighted multi-factor statistical health score calculation. |
| `POST` | `/analyze/failure-risk` | Rule-based operational failure-risk scoring (non-probabilistic). |
| `POST` | `/analyze/rul` | Linear degradation slope regression with data-sufficiency guards. |
| `POST` | `/analyze/adaptive-baselines` | Evaluates rolling windows for safe baseline drift proposals. |
| `POST` | `/analyze/energy` | Energy summaries, efficiency metrics, and Holt linear trend forecast. |
| `POST` | `/analyze/bottlenecks` | Zero-denominator-safe OEE breakdown and bottleneck analysis. |
| `POST` | `/optimize/production` | Google OR-Tools CP-SAT production schedule optimization. |
| `POST` | `/simulate/scenario` | Deterministic isolated what-if scenario comparison. |
| `POST` | `/copilot/chat` | Groq-powered conversational assistant with 15 backend tool schemas. |
