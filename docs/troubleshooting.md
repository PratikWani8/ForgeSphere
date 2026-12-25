# Troubleshooting Guide

Practical solutions for common issues when installing, configuring, running, or deploying **ForgeSphere**.

---

## 1. Environment & Startup Failures

### Backend exits immediately with `Invalid environment configuration`
- **Cause**: `backend/src/config/env.ts` validates environment variables with Zod on boot. Missing or short `JWT_SECRET` (min 16 chars) or `AI_SERVICE_SECRET` (min 8 chars) triggers `process.exit(1)`.
- **Fix**: Verify `backend/.env` exists (copied from `backend/.env.example`) and meets all minimum length constraints documented in [Configuration Guide](./configuration.md).

### AI Service fails to start with Pydantic `ValidationError`
- **Cause**: `AI_SERVICE_SECRET` is required in `ai-service/app/core/config.py` (min 8 characters).
- **Fix**: Copy `ai-service/.env.example` to `ai-service/.env` and set `AI_SERVICE_SECRET` to match `backend/.env`.

### `EADDRINUSE` (Port already in use)
- **Cause**: Another process is listening on port `5000`, `8000`, or `5173`.
- **Fix**: Stop the conflicting process or update `PORT` in the corresponding `.env` file (and update `AI_SERVICE_URL` / `VITE_API_BASE_URL` / `VITE_SOCKET_URL` accordingly).

---

## 2. Database Connection Issues

### `MongoServerSelectionError` / connection timeout
- **Cause**: MongoDB is not running on `MONGODB_URI` (default `mongodb://localhost:27017/forgesphere`), or `serverSelectionTimeoutMS` (`8000` ms) expired.
- **Fix**:
  - Local: Start the MongoDB service and confirm `mongosh` can ping `localhost:27017`.
  - Docker: Verify `docker compose ps` shows `forgesphere-mongodb` as `healthy`.
  - Check that `MONGODB_URI` uses `mongodb://mongodb:27017/forgesphere` inside Docker Compose and `mongodb://localhost:27017/forgesphere` locally.

### Database appears empty
- **Cause**: The database was reset or seeded selectively.
- **Fix**: Run `cd backend && npm run seed` or restart the backend (it calls `ensureSeededFactory(false)` automatically on boot).

---

## 3. API & Service-to-Service Communication Errors

### `401 Unauthorized internal service call` or AI features returning errors
- **Cause**: `AI_SERVICE_SECRET` differs between `backend/.env` and `ai-service/.env`, or `AI_SERVICE_URL` is wrong.
- **Fix**: Confirm both `.env` files have the exact same `AI_SERVICE_SECRET`. Check `GET http://localhost:5000/health` to verify the backend can reach the AI service.

### Copilot returns unconfigured / fails to respond
- **Cause**: `GROQ_API_KEY` is empty or still set to the placeholder `your_groq_api_key`.
- **Fix**: Set a valid Groq API key in `ai-service/.env` and restart the AI service. Verify `"groqConfigured": true` at `GET http://localhost:8000/health`.

### CORS errors in the browser console
- **Cause**: The frontend origin is not listed in `FRONTEND_URL` on the backend.
- **Fix**: Set `FRONTEND_URL` in `backend/.env` to match the exact browser origin (e.g., `http://localhost:5173`). Multiple origins can be comma-separated.

### `429 Too Many Requests`
- **Cause**: Express rate limiters triggered (`300`/min global, `25`/15m auth login/register, `30`/min Copilot).
- **Fix**: Wait briefly for the rate-limit window to reset before retrying.

---

## 4. Authentication & Socket.IO Problems

### Repeated redirects to `/login`
- **Cause**: Expired or invalid JWT access/refresh token, or user account marked `isActive: false`.
- **Fix**: Clear browser `localStorage` for the app origin and sign in again. Confirm `JWT_SECRET` has not changed between backend restarts.

### Live telemetry / Digital Twin not updating in real time
- **Cause**: Socket.IO handshake failed authentication, `VITE_SOCKET_URL` is misconfigured, or simulation is paused/stopped.
- **Fix**:
  1. Check browser DevTools Network tab (WS filter) for Socket.IO connection errors.
  2. Confirm `VITE_SOCKET_URL` points to the backend (default `http://localhost:5000`).
  3. Confirm simulation status at `GET /api/v1/simulation/status` or click **Start/Resume** in Command Center.

---

## 5. Build, Dependency & Test Issues

### TypeScript build failures (`tsc`)
- Run `npm run typecheck` inside `backend/` or `frontend/` to inspect exact compiler errors.
- Ensure Node.js `>= 20` is installed.

### Python dependency installation issues
- Ensure Python `>= 3.11` is active (`python --version`) and consider installing inside a virtual environment (`python -m venv .venv`).

### 3D Digital Twin fails to render in headless or older browsers
- **Cause**: WebGL context unavailable.
- **Behavior**: `DigitalTwinPage` automatically falls back to the 2D schematic view (`FactoryMap2D.tsx`).

---

## 6. Docker Troubleshooting

- **Frontend calls `localhost:5000` in a remote deployment**: Rebuild the frontend image with the correct `VITE_API_BASE_URL` and `VITE_SOCKET_URL` build args (`docker compose build frontend`).
- **Inspect container health and logs**:
  ```bash
  docker compose ps
  docker compose logs -f
  ```
- **Clean restart (preserves DB volume)**:
  ```bash
  docker compose down
  docker compose up --build -d
  ```
