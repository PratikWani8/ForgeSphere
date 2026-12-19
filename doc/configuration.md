# Configuration Guide

ForgeSphere configures each service through dedicated `.env` files validated at startup. Template files (`.env.example`) are committed in each service directory.

> **Security Warning:** Never commit real `.env` files, API keys, passwords, or production JWT/service secrets. All real `.env` files are excluded via `.gitignore`.

---

## 1. AI Service Configuration (`ai-service/.env`)

Defined in `ai-service/app/core/config.py` using `pydantic-settings` and templated in `ai-service/.env.example`.

| Variable | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `PORT` | No | `8000` | Port for the FastAPI service. |
| `ENVIRONMENT` | No | `development` | Runtime environment (`development`, `production`, etc.). |
| `AI_SERVICE_SECRET` | **Yes** | *(none, min 8 chars)* | Shared secret authenticating Backend ↔ AI Service HTTP calls via `X-AI-Service-Secret`. Must match `backend/.env`. |
| `GROQ_API_KEY` | No* | `""` | Groq API key for Factory Copilot completions. Placeholder `your_groq_api_key` is treated as unconfigured by `/health`. |
| `GROQ_MODEL` | No | `llama-3.3-70b-versatile` | Groq model identifier used by `GroqCopilotService`. |
| `GROQ_TIMEOUT_SECONDS` | No | `30.0` | Request timeout for Groq API calls. |
| `GROQ_MAX_RETRIES` | No | `2` | Maximum retry attempts for transient Groq errors (via `tenacity`). |

\* Statistical intelligence, optimization, and what-if simulation endpoints work without `GROQ_API_KEY`. Only live Factory Copilot LLM completions require it.

Example template (`ai-service/.env.example`):
```env
PORT=8000

GROQ_API_KEY=your_groq_api_key
GROQ_MODEL=llama-3.3-70b-versatile

AI_SERVICE_SECRET=replace_with_shared_internal_service_secret

ENVIRONMENT=development
GROQ_TIMEOUT_SECONDS=30
GROQ_MAX_RETRIES=2
```

---

## 2. Backend Configuration (`backend/.env`)

Validated at boot in `backend/src/config/env.ts` using **Zod**. Invalid or missing required variables cause the process to exit immediately with status `1`.

| Variable | Required | Default | Constraints / Description |
| :--- | :--- | :--- | :--- |
| `PORT` | No | `5000` | HTTP and Socket.IO server port (positive int). |
| `NODE_ENV` | No | `development` | One of `development`, `production`, `test`. Disables `morgan` logging in `test`. |
| `MONGODB_URI` | No | `mongodb://localhost:27017/forgesphere` | MongoDB connection string. |
| `JWT_SECRET` | **Yes** | *(none)* | Secret for signing access tokens. Minimum **16 characters**. |
| `JWT_REFRESH_SECRET` | No | `forgesphere_dev_refresh_secret_fallback_2026` | Secret for signing refresh tokens. Minimum **16 characters**. Always override in production. |
| `JWT_EXPIRES_IN` | No | `7d` | Access token lifetime passed to `jsonwebtoken`. |
| `AI_SERVICE_URL` | No | `http://localhost:8000` | Base URL for the FastAPI AI service (must be a valid URL). |
| `AI_SERVICE_SECRET` | **Yes** | *(none)* | Shared secret matching `ai-service/.env`. Minimum **8 characters**. |
| `FRONTEND_URL` | No | `http://localhost:5173` | Allowed CORS origin(s) for Express and Socket.IO. Supports comma-separated URLs. |
| `SIMULATION_ENABLED` | No | `true` | Set to `'false'` to disable automatic background telemetry ticks. |
| `SIMULATION_INTERVAL_MS` | No | `3000` | Base tick interval in ms (`1000`–`60000`). |
| `TELEMETRY_RETENTION_DAYS` | No | `30` | TTL expiration window in days for the `Telemetry` collection (`1`–`365`). |

Example template (`backend/.env.example`):
```env
PORT=5000
NODE_ENV=development

MONGODB_URI=mongodb://localhost:27017/forgesphere

JWT_SECRET=replace_with_a_strong_32_plus_char_jwt_secret
JWT_REFRESH_SECRET=replace_with_a_strong_32_plus_char_refresh_secret
JWT_EXPIRES_IN=7d

AI_SERVICE_URL=http://localhost:8000
AI_SERVICE_SECRET=replace_with_shared_internal_service_secret

FRONTEND_URL=http://localhost:5173

SIMULATION_ENABLED=true
SIMULATION_INTERVAL_MS=3000
TELEMETRY_RETENTION_DAYS=30
```

---

## 3. Frontend Configuration (`frontend/.env`)

Vite exposes only variables prefixed with `VITE_` to browser code. Templated in `frontend/.env.example`:

| Variable | Required | Example / Default | Description |
| :--- | :--- | :--- | :--- |
| `VITE_API_BASE_URL` | No | `http://localhost:5000/api/v1` | Base URL used by Axios (`frontend/src/services/api.ts`). |
| `VITE_SOCKET_URL` | No | `http://localhost:5000` | Socket.IO server origin used by `useFactoryStore`. |

> **Important:** For Docker builds, `VITE_API_BASE_URL` and `VITE_SOCKET_URL` are passed as **build arguments** (`args` in `docker-compose.yml`) because Vite bakes them into the static bundle at build time.

---

## 4. Configuration Files Summary

| File | Service | Purpose |
| :--- | :--- | :--- |
| `backend/tsconfig.json` | Backend | TypeScript compiler configuration outputting to `dist/`. |
| `backend/vitest.config.ts` | Backend | Vitest test runner & V8 coverage configuration. |
| `frontend/tsconfig.json` | Frontend | TypeScript compiler configuration. |
| `frontend/vite.config.ts` | Frontend | Vite dev server, build settings, and Vitest config. |
| `frontend/tailwind.config.js` | Frontend | Tailwind CSS theme and content paths. |
| `frontend/postcss.config.js` | Frontend | PostCSS plugin configuration for Tailwind & Autoprefixer. |
| `docker-compose.yml` | Root | Multi-container service definitions, env vars, ports, and healthchecks. |
