# Deployment Guide

ForgeSphere provides Dockerfiles for all three application services (`ai-service/Dockerfile`, `backend/Dockerfile`, `frontend/Dockerfile`) and a root `docker-compose.yml` for multi-service orchestration with MongoDB 7.

---

## 1. Docker Compose Deployment (Supported)

### Prerequisites
- Docker Engine & Docker Compose plugin (`docker compose`).
- A Groq API key if live Factory Copilot responses are required.
- Strong random secrets for `JWT_SECRET`, `JWT_REFRESH_SECRET`, and `AI_SERVICE_SECRET`.

### Start All Services

```bash
export GROQ_API_KEY="your_groq_api_key"
export AI_SERVICE_SECRET="replace_with_a_strong_shared_secret"
export JWT_SECRET="replace_with_a_strong_32_plus_char_jwt_secret"
export JWT_REFRESH_SECRET="replace_with_a_strong_32_plus_char_refresh_secret"

docker compose up --build -d
```

On Windows PowerShell:
```powershell
$env:GROQ_API_KEY = "your_groq_api_key"
$env:AI_SERVICE_SECRET = "replace_with_a_strong_shared_secret"
$env:JWT_SECRET = "replace_with_a_strong_32_plus_char_jwt_secret"
$env:JWT_REFRESH_SECRET = "replace_with_a_strong_32_plus_char_refresh_secret"

docker compose up --build -d
```

### Services & Ports Defined in `docker-compose.yml`

| Service | Container Name | Host Port → Container Port | Healthcheck |
| :--- | :--- | :--- | :--- |
| `mongodb` (`mongo:7`) | `forgesphere-mongodb` | `27017:27017` | `mongosh --eval "db.adminCommand('ping')"` |
| `ai-service` | `forgesphere-ai-service` | `8000:8000` | `urllib.request.urlopen('http://localhost:8000/health')` |
| `backend` | `forgesphere-backend` | `5000:5000` | Waits for healthy `mongodb` and `ai-service` |
| `frontend` | `forgesphere-frontend` | `5173:80` | Depends on `backend` |

Persistent MongoDB storage is mounted at named volume `forgesphere_mongo_data:/data/db`.

---

## 2. Production Environment Configuration

- Set `NODE_ENV=production` for the backend and `ENVIRONMENT=production` for the AI service.
- **Always override** default placeholder secrets (`AI_SERVICE_SECRET`, `JWT_SECRET`, `JWT_REFRESH_SECRET`).
- Ensure `FRONTEND_URL` matches the exact public origin(s) serving the frontend (comma-separated if multiple).
- For `frontend`, `VITE_API_BASE_URL` and `VITE_SOCKET_URL` are passed as Docker **build args** and baked into the static bundle at build time. Rebuild the frontend image whenever these URLs change.
- For remote deployments, place a TLS-terminating reverse proxy (e.g., Nginx, Caddy, or a cloud load balancer) in front of the frontend and backend services and configure `https://` / `wss://` URLs.

---

## 3. Standalone Production Builds (Without Docker)

### Backend
```bash
cd backend
npm install
npm run build        # Outputs compiled JS to dist/
npm start            # Runs node dist/server.js
```

### Frontend
```bash
cd frontend
npm install
npm run build        # Type-checks and outputs static assets to dist/
npm run preview      # Optional local preview
```

Serve `frontend/dist/` using any static web server with SPA fallback routing to `index.html`.

### AI Service
```bash
cd ai-service
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

---

## 4. Deployment Verification

1. **AI Service**: `curl http://localhost:8000/health` → confirm `"status": "ok"` and `"groqConfigured": true` (if key provided).
2. **Backend**: `curl http://localhost:5000/health` → confirm `"status": "ok"` and nested `aiService` health.
3. **Frontend**: Open `http://localhost:5173` and verify login, live telemetry updates (Socket.IO), and Digital Twin rendering.
4. **Logs**:
   ```bash
   docker compose logs -f backend ai-service
   ```

---

## 5. Common Deployment Considerations

- **Internal Network Isolation**: In production, avoid exposing MongoDB (`27017`) and the AI service (`8000`) directly to the public internet; keep them on a private network reachable only by the backend.
- **Database Retention**: Adjust `TELEMETRY_RETENTION_DAYS` in `backend/.env` (default `30` days) based on disk capacity.
- **Simulation Toggle**: Set `SIMULATION_ENABLED=false` if connecting exclusively to real gateway telemetry via `POST /api/v1/telemetry/ingest`.
