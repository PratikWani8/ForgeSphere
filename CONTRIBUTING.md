# Contributing to ForgeSphere

Thank you for your interest in contributing to **ForgeSphere** — *The Self-Learning Industrial Factory*!

ForgeSphere is a multi-service platform consisting of:
- **`frontend/`** — React 18, TypeScript, Vite, Tailwind CSS, Zustand, React Three Fiber
- **`backend/`** — Node.js 20+, Express, TypeScript, MongoDB (Mongoose), Socket.IO
- **`ai-service/`** — Python 3.11+, FastAPI, NumPy, Pandas, SciPy, Google OR-Tools, Groq SDK

This guide will help you set up your local environment and submit clean, reviewable contributions.

---

## Table of Contents

1. [Code of Conduct](#code-of-conduct)
2. [Prerequisites](#prerequisites)
3. [Local Development Setup](#local-development-setup)
4. [Running Tests & Type Checks](#running-tests--type-checks)
5. [Project Conventions](#project-conventions)
6. [Branch Naming & Commit Messages](#branch-naming--commit-messages)
7. [Pull Request Process](#pull-request-process)

---

## Code of Conduct

All contributors are expected to follow our [Code of Conduct](./CODE_OF_CONDUCT.md). Please keep discussions respectful, constructive, and welcoming.

---

## Prerequisites

- **Node.js** `>= 20.x` (and `npm`)
- **Python** `>= 3.11` (and `pip`)
- **MongoDB** `>= 7.x` running locally on `mongodb://localhost:27017`
- **Git**

---

## Local Development Setup

### 1. Fork & Clone

```bash
git clone https://github.com/PratikWani8/ForgeSphere.git
cd ForgeSphere
```

### 2. Configure Environment Variables

Copy each service's `.env.example` template to `.env`:

```bash
cp ai-service/.env.example ai-service/.env
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

On Windows PowerShell:
```powershell
Copy-Item ai-service\.env.example ai-service\.env
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env
```

Key settings:
- Ensure `AI_SERVICE_SECRET` matches identically in `backend/.env` and `ai-service/.env` (minimum 8 characters).
- Set `JWT_SECRET` (minimum 16 characters) and `JWT_REFRESH_SECRET` in `backend/.env`.
- Optionally set `GROQ_API_KEY` in `ai-service/.env` for live Factory Copilot responses (statistical intelligence and OR-Tools features work without it).

> **Never commit `.env` files, API keys, passwords, or real tokens.**

### 3. Install Dependencies & Start Services

**AI Service (`:8000`)**
```bash
cd ai-service
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

**Backend (`:5000`)**
```bash
cd backend
npm install
npm run seed   # Optional; auto-seeds on boot if DB is empty
npm run dev
```

**Frontend (`:5173`)**
```bash
cd frontend
npm install
npm run dev
```

For full setup and configuration details, see [doc/installation.md](./doc/installation.md) and [doc/configuration.md](./doc/configuration.md).

---

## Running Tests & Type Checks

Run the relevant checks for the service(s) you modify:

```bash
# Backend
cd backend
npm run typecheck
npm test

# Frontend
cd frontend
npm run typecheck
npm run build
npm test

# AI Service
cd ai-service
pytest
```

---

## Project Conventions

- **Strict Service Isolation**: The frontend communicates exclusively with the Express backend (`/api/v1` and Socket.IO). Backend ↔ FastAPI calls must authenticate via `X-AI-Service-Secret`.
- **Transparent Intelligence**: Keep statistical and mathematical calculations explainable; do not introduce undocumented black-box predictions or fabricate telemetry values.
- **Safety Boundaries**: Copilot tools must remain read/compute-only and server-enforced. Do not bypass `authenticate`, `requireRoles`, or input sanitization middleware.
- **Documentation**: Update the relevant guide under `doc/` when adding endpoints, models, environment variables, or user-facing features.

---

## Branch Naming & Commit Messages

### Branch Naming
Use descriptive branch prefixes:
- `feat/<short-description>` — new features
- `fix/<short-description>` — bug fixes
- `docs/<short-description>` — documentation updates
- `refactor/<short-description>` — code restructuring
- `test/<short-description>` — tests and test config
- `chore/<short-description>` — maintenance and tooling

### Commit Messages
ForgeSphere follows [Conventional Commits](https://www.conventionalcommits.org/):

```text
<type>(<scope>): <short imperative description>
```

Allowed types: `feat`, `fix`, `refactor`, `perf`, `docs`, `style`, `test`, `build`, `chore`, `security`.

Examples:
- `feat(anomaly): add EWMA sensitivity threshold parameter`
- `fix(auth): handle expired refresh tokens gracefully`
- `docs(api): document telemetry ingest endpoint`

---

## Pull Request Process

1. Keep PRs focused and scoped to a single logical change.
2. Verify type checks, builds, and tests pass for every service you touched.
3. Fill out the [Pull Request Template](./.github/PULL_REQUEST_TEMPLATE.md) clearly, including testing notes and screenshots for UI changes.
4. Ensure no `.env` files, secrets, or unrelated artifacts are included in your diff.
5. Respond to review feedback promptly and constructively.

Thank you for helping improve ForgeSphere!
