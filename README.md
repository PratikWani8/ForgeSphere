<div align="center">

<img src="assets/fs.png" alt="ForgeSphere - Smart Factory & 3D Digital Twin" width="380" />

# ForgeSphere - The Self-Learning Industrial Factory

**The Intelligence Behind Every Industrial Operation.**  
*Monitor · Predict · Optimize · Evolve*

A simulation-first automotive manufacturing intelligence and interactive 3D digital twin platform combining real-time telemetry simulation, statistical anomaly detection, explainable mathematical scoring, Google OR-Tools CP-SAT scheduling, and a tool-grounded Factory Copilot.

[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6?style=flat-square&logo=typescript&logoColor=white)](#technology-stack)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=101418)](#technology-stack)
[![Node.js](https://img.shields.io/badge/Express-4.21-32D583?style=flat-square&logo=node.js&logoColor=white)](#technology-stack)
[![Python FastAPI](https://img.shields.io/badge/FastAPI-Python%203.11+-009688?style=flat-square&logo=fastapi&logoColor=white)](#technology-stack)
[![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose%208-47A248?style=flat-square&logo=mongodb&logoColor=white)](#technology-stack)

</div>

---

## Overview & Core Philosophy

ForgeSphere demonstrates how an industrial facility can detect faults early, estimate equipment degradation, balance bottlenecks, and support operator decisions **transparently** without training black-box ML models or requiring physical PLC hardware to run:

- **Zero Trained ML Models**: Telemetry analysis relies strictly on moving averages, sample standard deviation, Z-scores, Exponentially Weighted Moving Averages (EWMA), Holt double exponential smoothing, rule-based failure-risk scoring (explicitly non-probabilistic), and linear degradation regression for Remaining Useful Life (RUL) with strict data-sufficiency guards.
- **Deterministic Industrial Simulation**: A seeded simulation engine (`mulberry32`) models 7 interconnected automotive production stages across 10 configurable normal, bottleneck, energy-waste, and fault regimes.
- **Safety & Governance Boundaries**: The Groq-powered Copilot cannot execute arbitrary code, mutate operational safety thresholds, control physical machines, or fabricate sensor readings — every operational figure is fetched through 15 server-enforced read/compute tools.
- **Human-in-the-Loop Maintenance & Adaptation**: Completing a maintenance work order logs service history without forcing machine health to `100`, and rolling baseline drift proposals under **Adaptive Factory Intelligence** always require explicit engineer approval.

---

## System Architecture

```text
┌───────────────────────────┐       REST (/api/v1) + Socket.IO       ┌──────────────────────────────┐
│   React Frontend (:5173)  │ ◄────────────────────────────────────► │   Express Backend (:5000)    │
│  R3F 3D Twin · Recharts   │                                        │  RBAC · Simulation · Audit   │
└───────────────────────────┘                                        └──────────────┬───────────────┘
                                                                                    │
                                          ┌─────────────────────────────────────────┴─────────────────┐
                                          ▼                                                           ▼
                            ┌──────────────────────────┐                              ┌───────────────────────────────┐
                            │   MongoDB (:27017)       │                              │ FastAPI Intelligence (:8000)  │
                            │  Time-Series Telemetry   │                              │ Statistical Engine · OR-Tools │
                            │  Anomalies · WOs · Logs  │                              │ What-If Sim · Groq Client     │
                            └──────────────────────────┘                              └──────────────┬────────────────┘
                                                                                                     │ Tool-Grounded
                                                                                                     ▼
                                                                                      ┌───────────────────────────────┐
                                                                                      │           Groq API            │
                                                                                      │  Natural-Language Copilot     │
                                                                                      └───────────────────────────────┘
```

- **Strict Service Isolation**: The frontend communicates exclusively with the Express gateway and Socket.IO server (`factory:{id}`, `machine:{id}`, `user:{id}`, `role:{role}` rooms).
- **Authenticated Service-to-Service Calls**: Backend-to-FastAPI traffic and Copilot internal tool callbacks are authenticated using timing-safe comparison of `X-AI-Service-Secret`.

---

## Automotive Facility & Machine Line

The default seeded facility (**Detroit Plant 01**) models a 7-stage powertrain & chassis workflow across 6 telemetry-emitting industrial assets with individualized operating ranges, warning limits, and critical limits:

| Machine ID | Equipment Type | Production Stage | Monitored Telemetry |
| :--- | :--- | :--- | :--- |
| `CNC-001` | Precision CNC Machining Center | CNC Machining | Temperature, rotational speed, vibration, torque, power, operating hours |
| `PRESS-001` | Hydraulic Stamping Press | Hydraulic Pressing | Hydraulic pressure, temperature, stamping force, vibration, power |
| `ROBOT-001` | 6-Axis Articulated Robot Arm | Robotic Assembly | Joint temperature, motor load, movement speed/cycles, positioning accuracy, power |
| `CONV-001` | Multi-Zone Belt Conveyor | Component Inspection | Belt speed, motor temperature, material load, vibration, throughput, power |
| `COMP-001` | Rotary Screw Air Compressor | Surface Finishing | Air pressure, temperature, airflow, vibration, power, operating hours |
| `PACK-001` | Automated End-of-Line Cell | Packaging | Packaging speed, cycle time, error count, temperature, unit count, power |

---

## Application Modules

1. **Command Center** — Live factory KPIs (machine health, OEE, throughput, energy, anomalies, work orders), simulation lifecycle controls (`start`, `pause`, `resume`, `stop`, `reset`, speed multiplier), and machine fault injection.
2. **Factory Digital Twin** — Interactive React Three Fiber / Three.js 3D facility with real-time Socket.IO status coloring, orbit/zoom/reset camera, zone & status filters, slide-over machine drawer, fullscreen toggle, and automatic 2D schematic fallback when WebGL is unavailable.
3. **Machine Intelligence** — Health leaderboard, weighted health score breakdowns, rule-based failure-risk indicators, RUL estimation with insufficiency states, parameter trends, and anomaly lifecycle actions.
4. **Production Analytics** — Real-time `Availability × Performance × Quality` OEE breakdown (zero-denominator safe), bottleneck detection, order management, and Google OR-Tools CP-SAT schedule optimization.
5. **Energy Intelligence** — Total vs. idle energy tracking, energy per good unit, peak kW demand, inefficiency flags, and Holt exponential smoothing mathematical forecasts.
6. **AI Decision Center** — Evidence-backed recommendations with Pending → Approved / Rejected → In Progress → Completed tracking and one-click Maintenance Work Order creation.
7. **What-If Simulator** — Isolated, deterministic 10-scenario snapshot comparisons (**Current Conditions** vs. **Simulated Scenario** vs. **Mitigation Strategy**) without mutating live production state.
8. **Maintenance Center** — Full work order scheduling, technician assignment, downtime tracking, and optional documented maintenance-reset execution.
9. **Factory Copilot** — Groq-powered conversational assistant invoking 15 backend tools across English, Hindi (`hi`), and Marathi (`mr`) response structures.
10. **Reports & Insights** — 8 queryable operational report types persisted from MongoDB with formula-safe CSV export and client-side PDF export.
11. **Settings** — Plant electricity tariff / OEE targets and engineer review workflows for Adaptive Factory Intelligence baseline shift proposals.

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, TypeScript, Vite, Tailwind CSS, Framer Motion, React Three Fiber, Three.js, Drei, Recharts, Zustand, TanStack Query, React Router, React Hook Form, Zod, Socket.IO Client, Lucide React, jsPDF |
| **Backend** | Node.js 20+, Express, TypeScript, MongoDB, Mongoose, Socket.IO, JWT, bcryptjs, Helmet, Express Rate Limit, Morgan, Compression, Zod, Axios |
| **AI & Intelligence** | Python 3.11+, FastAPI, Uvicorn, NumPy, Pandas, SciPy, Pydantic, Google OR-Tools (`cp_model`), Groq Python SDK, HTTPX, Tenacity |
| **Infrastructure** | Docker, Docker Compose, Vitest (`@vitest/coverage-v8`), Pytest (`pytest-cov`) |

---

## Quick Start (Local Development)

### Prerequisites

- **Node.js** `>= 20`
- **Python** `>= 3.11`
- **MongoDB** running locally on `mongodb://localhost:27017`

### 1. Configure Environment Variables

Copy `.env.example` to `.env` inside `ai-service/`, `backend/`, and `frontend/`:

- Ensure `AI_SERVICE_SECRET` is identical in both `backend/.env` and `ai-service/.env`.
- Set `JWT_SECRET` and `JWT_REFRESH_SECRET` in `backend/.env`.
- Add your `GROQ_API_KEY` and desired `GROQ_MODEL` (default: `llama-3.3-70b-versatile`) in `ai-service/.env` to enable live Copilot completions.

### 2. Run Each Service

**FastAPI Intelligence Service (`:8000`)**

```bash
cd ai-service
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

**Node.js Express Backend (`:5000`)**

```bash
cd backend
npm install
npm run seed   # optional; auto-seeds factory & demo users on boot if empty
npm run dev
```

**React Frontend (`:5173`)**

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

> **Windows Launcher**: You can also start all three development servers together with [`start-all.ps1`](start-all.ps1) once `.env` files and dependencies are installed.

---

## Docker Compose Deployment

Build and orchestrate MongoDB, FastAPI AI Service, Express Backend, and Nginx-served Frontend in one command:

```bash
GROQ_API_KEY=your_groq_api_key docker compose up --build
```

Services expose `:5173` (Frontend), `:5000` (Backend API & Socket.IO), `:8000` (FastAPI Intelligence), and `:27017` (MongoDB).

---

## Environment Configuration

| Service | Key Variables | Default / Example |
| :--- | :--- | :--- |
| **Frontend** ([`frontend/.env.example`](frontend/.env.example)) | `VITE_API_BASE_URL`, `VITE_SOCKET_URL` | `http://localhost:5000/api/v1`, `http://localhost:5000` |
| **Backend** ([`backend/.env.example`](backend/.env.example)) | `PORT`, `MONGODB_URI`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `JWT_EXPIRES_IN`, `AI_SERVICE_URL`, `AI_SERVICE_SECRET`, `FRONTEND_URL`, `SIMULATION_ENABLED`, `SIMULATION_INTERVAL_MS`, `TELEMETRY_RETENTION_DAYS` | `5000`, `mongodb://localhost:27017/forgesphere`, `http://localhost:8000` |
| **AI Service** ([`ai-service/.env.example`](ai-service/.env.example)) | `PORT`, `GROQ_API_KEY`, `GROQ_MODEL`, `AI_SERVICE_SECRET`, `ENVIRONMENT`, `GROQ_TIMEOUT_SECONDS`, `GROQ_MAX_RETRIES` | `8000`, `llama-3.3-70b-versatile`, `30s`, `2` |

---

## Testing & Verification

```bash
# 1. Python Intelligence Service tests + coverage
cd ai-service
python -m pytest --cov=app --cov-report=term-missing

# 2. Backend TypeScript check + API/Socket.IO/Unit tests + coverage
cd backend
npx tsc --noEmit && npx vitest run --coverage

# 3. Frontend production build + component/store tests + coverage
cd frontend
npm run build && npx vitest run --coverage
```

---

## Project Structure & Documentation

```text
ForgeSphere/
├── assets/         # Project branding artwork (fs.png)
├── frontend/       # React 18 + Vite + R3F Digital Twin + Recharts UI
├── backend/        # Express API + Simulation Engine + Socket.IO + Mongoose Models
├── ai-service/     # FastAPI Statistical Intelligence + OR-Tools + Groq Copilot
├── docs/           # Architecture & mathematical formula documentation
├── docker-compose.yml
└── start-all.ps1
```

Additional technical references:
- [System Architecture Specification](docs/architecture.md)
- [Mathematical Formulas & Risk Scoring Reference](docs/calculations.md)
