# ForgeSphere Architecture

## Overview

ForgeSphere is a simulation-first, training-free industrial intelligence platform designed for **automotive components manufacturing**. It separates concerns across three independent services:

```text
React Frontend (Vite + TypeScript + R3F)
        │  REST (/api/v1) + Socket.IO (JWT Auth)
        ▼
Express Backend Gateway (Node.js + TypeScript + Mongoose)
        ├──► MongoDB (Persisted Telemetry, Health, Risk, RUL, Orders, Maintenance, Audit)
        └──► FastAPI Intelligence Service (Python + NumPy/SciPy + OR-Tools + Groq SDK)
                   │  Authenticated Tool Callbacks (/api/v1/internal/copilot-tools)
                   ▼
             Express Tool Gateway ──► Groq API (LLM Reasoning Only)
```

## Communication & Safety Boundaries

1. **Frontend → Backend Only**: The React frontend never communicates directly with the FastAPI intelligence service or MongoDB.
2. **Backend-to-AI-Service Auth**: Every FastAPI analytical and Copilot endpoint verifies `X-AI-Service-Secret`.
3. **Zero Trained ML Models**: All intelligence derives from statistical formulas, weighted scoring, linear degradation modeling, Google OR-Tools CP-SAT optimization, and Groq natural-language explanations over live tool outputs.
4. **No Physical Machine Control**: Simulation telemetry is explicitly tagged `source: 'simulated'`. Future physical PLC/gateway integration requires a separate safety and hardware interlock layer.
5. **Adaptive Factory Intelligence**: Rolling statistical baseline drift proposals require explicit human engineer approval and never automatically adjust critical/safety thresholds.
