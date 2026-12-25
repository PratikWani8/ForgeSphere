# Project Overview

## Introduction

**ForgeSphere** (*The Self-Learning Industrial Factory*) is a simulation-first automotive manufacturing intelligence and interactive 3D digital twin platform. It demonstrates how an industrial facility can monitor live machine telemetry, detect anomalies early, score equipment health and failure risk transparently, estimate Remaining Useful Life (RUL), optimize production schedules, run isolated what-if simulations, and query operational data through a tool-grounded AI Factory Copilot.

---

## Problem Statement

Modern manufacturing facilities often face:

- **Opaque black-box predictions** that operators cannot audit or trust during safety-critical decisions.
- **Fragmented visibility** across telemetry, maintenance work orders, energy consumption, and production bottlenecks.
- **High barrier to prototyping** because industrial intelligence platforms typically require live PLC hardware and large historical training datasets before delivering value.
- **Unsafe AI assistants** capable of hallucinating sensor readings or performing unauthorized control actions.

---

## Project Objectives & Core Philosophy

ForgeSphere addresses these challenges with four core design principles:

1. **Zero Trained ML Models**: All anomaly detection, health scoring, failure-risk scoring, RUL estimation, energy forecasting, and schedule optimization rely on transparent, explainable mathematical and statistical methods (moving averages, sample standard deviation, Z-scores, EWMA, Holt double exponential smoothing, rule-based risk scoring, linear degradation regression, and Google OR-Tools CP-SAT).
2. **Deterministic Industrial Simulation**: A seeded simulation engine (`mulberry32`) models interconnected automotive production stages across configurable operating, bottleneck, energy-waste, and fault regimes without requiring physical PLC hardware.
3. **Strict Safety & Governance Boundaries**: The Groq-powered Factory Copilot cannot execute arbitrary code, modify safety thresholds, control physical equipment, or invent sensor readings. Every figure is retrieved through server-enforced backend tools.
4. **Human-in-the-Loop Operations**: Completing maintenance work orders logs service history without forcibly resetting machine health to `100`, and rolling baseline drift proposals under **Adaptive Factory Intelligence** require explicit engineer approval.

---

## Scope & Default Facility

The default seeded facility (**Detroit Plant 01**) models a 7-stage automotive powertrain and chassis workflow across 6 telemetry-emitting assets:

| Machine ID | Equipment Type | Production Stage | Primary Telemetry |
| :--- | :--- | :--- | :--- |
| `CNC-001` | Precision CNC Machining Center | CNC Machining | Temperature, rotational speed, vibration, torque, power, operating hours |
| `PRESS-001` | Hydraulic Stamping Press | Hydraulic Pressing | Hydraulic pressure, temperature, stamping force, vibration, power |
| `ROBOT-001` | 6-Axis Articulated Robot Arm | Robotic Assembly | Joint temperature, motor load, speed/cycles, positioning accuracy, power |
| `CONV-001` | Multi-Zone Belt Conveyor | Component Inspection | Belt speed, motor temperature, material load, vibration, throughput, power |
| `COMP-001` | Rotary Screw Air Compressor | Surface Finishing | Air pressure, temperature, airflow, vibration, power, operating hours |
| `PACK-001` | Automated End-of-Line Cell | Packaging | Packaging speed, cycle time, error count, temperature, unit count, power |

---

## Key Implemented Features

- **Command Center**: Live KPIs, simulation lifecycle controls (`start`, `pause`, `resume`, `stop`, `reset`), and fault scenario injection.
- **Factory Digital Twin**: Interactive React Three Fiber / Three.js 3D facility with real-time Socket.IO status updates and automatic 2D schematic fallback.
- **Machine Intelligence**: Weighted health scoring, rule-based failure-risk scoring, linear RUL estimation with data-sufficiency guards, and anomaly lifecycle management.
- **Production Analytics**: Zero-denominator-safe `Availability × Performance × Quality` OEE breakdown, bottleneck detection, order management, and OR-Tools CP-SAT schedule optimization.
- **Energy Intelligence**: Total vs. idle energy tracking, energy per good unit, peak kW demand, and Holt linear trend forecasting.
- **AI Decision Center**: Evidence-backed recommendations with approval workflow and one-click maintenance work order creation.
- **What-If Simulator**: Isolated deterministic scenario comparisons (**Current Conditions** vs. **Simulated Scenario** vs. **Mitigation Strategy**).
- **Maintenance Center**: Work order lifecycle management, technician assignment, and downtime tracking.
- **Factory Copilot**: Groq-powered conversational assistant with 15 read/compute backend tools and multi-language instructions (`en`, `hi`, `mr`).
- **Reports & Insights**: Persisted operational reports with CSV and client-side PDF export.
- **Settings**: Plant tariff/OEE configuration and engineer review workflow for adaptive baseline proposals.

See [Implemented Features](./features.md) for full details.

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, TypeScript 5.6, Vite, Tailwind CSS 3.4, Framer Motion, React Three Fiber, Three.js, Drei, Recharts, Zustand 5, TanStack Query 5, React Router 6, React Hook Form, Zod, Socket.IO Client, Axios, Lucide React, jsPDF, jsPDF AutoTable |
| **Backend** | Node.js 20+, Express 4.21, TypeScript 5.6, MongoDB, Mongoose 8.8, Socket.IO 4.8, JWT (`jsonwebtoken`), `bcryptjs`, Helmet, Express Rate Limit, Morgan, Compression, Zod, Axios, UUID |
| **AI Service** | Python 3.11+, FastAPI, Uvicorn, Pydantic / Pydantic Settings, NumPy, Pandas, SciPy, Google OR-Tools (`cp_model`), Groq Python SDK, HTTPX, Tenacity, python-dotenv |
| **Infrastructure & Testing** | Docker, Docker Compose, Vitest (`@vitest/coverage-v8`), Supertest, MongoDB Memory Server, React Testing Library, Pytest (`pytest-asyncio`) |

---

## Repository Structure

```text
ForgeSphere/
├── ai-service/              # Python FastAPI statistical intelligence, OR-Tools & Groq Copilot
│   ├── app/
│   │   ├── api/             # FastAPI route definitions
│   │   ├── core/            # Pydantic settings & X-AI-Service-Secret verification
│   │   ├── groq/            # AsyncGroq copilot client & tool-calling loop
│   │   ├── intelligence/    # Anomaly, health, risk, RUL, energy, production, optimizer, baselines
│   │   ├── schemas/         # Pydantic request/response schemas
│   │   ├── simulation/      # Deterministic what-if scenario simulator
│   │   └── tools/           # Copilot tool schemas & backend HTTP executor
│   ├── tests/               # Pytest test suite
│   ├── .env.example
│   ├── Dockerfile
│   └── requirements.txt
├── assets/                  # Project visual assets (fs.png)
├── backend/                 # Node.js Express API gateway, simulation engine & Socket.IO server
│   ├── src/
│   │   ├── config/          # Zod env validation & Mongoose connection
│   │   ├── middleware/      # JWT auth, RBAC, input sanitization, error handler
│   │   ├── models/          # 18 Mongoose models
│   │   ├── routes/          # 6 route modules mounted under /api/v1
│   │   ├── scripts/         # CLI database seed script
│   │   ├── services/        # aiClient, auditService, factorySnapshotService
│   │   ├── simulation/      # Seeded telemetry simulation engine
│   │   ├── sockets/         # Authenticated Socket.IO gateway
│   │   ├── tests/           # Vitest unit & integration tests
│   │   └── utils/           # apiResponse, asyncHandler, dbHelpers, logger, seedData
│   ├── .env.example
│   ├── Dockerfile
│   ├── package.json
│   ├── tsconfig.json
│   └── vitest.config.ts
├── doc/                     # Comprehensive project documentation (this directory)
├── frontend/                # React 18 + Vite + Tailwind + Three.js web application
│   ├── public/              # Static assets (fs_logo.png)
│   ├── src/
│   │   ├── components/      # Common UI, layout shell, 2D/3D digital twin
│   │   ├── pages/           # 12 application pages
│   │   ├── services/        # Axios API client & token refresh interceptors
│   │   ├── stores/          # Zustand auth & factory/socket stores
│   │   ├── test/            # Vitest + React Testing Library tests
│   │   └── types/           # TypeScript domain interfaces
│   ├── .env.example
│   ├── Dockerfile
│   ├── package.json
│   ├── tailwind.config.js
│   ├── tsconfig.json
│   └── vite.config.ts
├── docker-compose.yml       # Multi-container orchestration (MongoDB, AI, Backend, Frontend)
├── start-all.ps1            # Windows PowerShell launcher for local dev servers
└── README.md                # Root repository README
```
