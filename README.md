# ForgeSphere — The Self-Learning Industrial Factory

> **The Intelligence Behind Every Industrial Operation.**  
> *Monitor. Predict. Optimize. Evolve.*

ForgeSphere is a simulation-first smart factory management and 3D digital twin platform engineered for **automotive components manufacturing**, built with **zero trained machine-learning models**.

## Key Capabilities

- **7-Stage Automotive Manufacturing Simulation**: Raw Material Processing, CNC Machining (`CNC-001`), Hydraulic Pressing (`PRESS-001`), Robotic Assembly (`ROBOT-001`), Component Inspection (`CONV-001`), Surface Finishing (`COMP-001`), and Packaging (`PACK-001`) with deterministic seeded execution and 10 operational/fault scenarios.
- **Interactive 3D Digital Twin + 2D Fallback**: React Three Fiber / Three.js facility floor with real-time Socket.IO status synchronization, orbit controls, zone/status filtering, detail drawer, and automatic WebGL 2D fallback.
- **Training-Free Machine Intelligence (FastAPI)**: Moving average, standard deviation, Z-score, EWMA anomaly detection with alert grouping/cooldowns, weighted explainable Health Score, non-probabilistic Rule-Based Failure-Risk Score, and linear-regression Mathematical RUL with data-sufficiency guards.
- **Production & Energy Intelligence**: Safe OEE calculation, bottleneck detection, Google OR-Tools CP-SAT schedule optimization, energy-per-unit tracking, idle waste identification, and Holt exponential smoothing energy forecasts.
- **Isolated What-If Simulator**: Deterministic 10-scenario snapshot simulation comparing Baseline vs Simulated Scenario vs Mitigated Strategy without altering live factory state.
- **Adaptive Factory Intelligence**: Rolling baseline drift evaluation with human-approved baseline updates and immutable safety thresholds.
- **Groq-Powered Factory Copilot**: Tool-grounded conversational assistant using official Groq SDK (`llama-3.3-70b-versatile` or any `GROQ_MODEL` via `.env`) querying 15 approved Express backend tools.
- **Decision Center, Maintenance & Reports**: Recommendation approval lifecycle, Maintenance Work Order workflow (never resetting health automatically to 100), and PDF/CSV report exports.

---

## Project Structure

```text
ForgeSphere/
├── frontend/     # React 18 + Vite + TypeScript + Tailwind + R3F + Recharts + Zustand
├── backend/      # Node.js + Express + TypeScript + Mongoose + Socket.IO + Simulation Engine
├── ai-service/   # Python + FastAPI + NumPy + Pandas + SciPy + Google OR-Tools + Groq
├── docs/         # Architecture & Mathematical Calculation Specifications
└── docker-compose.yml
```

---

## Quick Start (Local Development)

### Prerequisites
- Node.js >= 20
- Python >= 3.11
- MongoDB running locally on `mongodb://localhost:27017`

### 1. Configure Environment Files
Copy each `.env.example` to `.env` in `ai-service/`, `backend/`, and `frontend/`:
- Set matching `AI_SERVICE_SECRET` in both `backend/.env` and `ai-service/.env`.
- Set `GROQ_API_KEY` and `GROQ_MODEL=llama-3.3-70b-versatile` in `ai-service/.env`.

### 2. Start Python FastAPI Intelligence Service (`:8000`)
```bash
cd ai-service
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

### 3. Start Node.js Express Backend & Seed Factory (`:5000`)
```bash
cd backend
npm install
npm run seed   # optional; server auto-seeds on first boot if empty
npm run dev
```

### 4. Start React Frontend (`:5173`)
```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

---

## Demo Login Credentials (Local Development Only)

| Role | Email | Password |
|---|---|---|
| **Admin** | `admin@forgesphere.local` | `ForgeAdmin!2026` |
| **Factory Manager** | `manager@forgesphere.local` | `ForgeManager!2026` |
| **Maintenance Engineer** | `maintenance@forgesphere.local` | `ForgeMaint!2026` |
| **Production Manager** | `production@forgesphere.local` | `ForgeProd!2026` |
| **Analyst** | `analyst@forgesphere.local` | `ForgeAnalyst!2026` |

---

## Running Tests

```bash
# FastAPI Intelligence Tests
cd ai-service && pytest -v

# Backend API & Socket.IO Tests
cd backend && npm test

# Frontend Typecheck, Component Tests & Build
cd frontend && npm run typecheck && npm test && npm run build
```

## Docker Compose

```bash
GROQ_API_KEY=your_key docker compose up --build
```
