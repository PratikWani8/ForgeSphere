# Installation Guide

Follow these steps to install and run **ForgeSphere** locally on your machine.

---

## Prerequisites

| Requirement | Minimum Version | Purpose |
| :--- | :--- | :--- |
| **Node.js** | `20.x` or later | Runs Express backend and Vite frontend |
| **npm** | Bundled with Node.js | Installs JS/TS dependencies |
| **Python** | `3.11` or later | Runs FastAPI AI intelligence service |
| **pip** | Bundled with Python | Installs Python dependencies |
| **MongoDB** | `7.x` (local or Docker) | Stores telemetry, machines, users, orders, and reports |
| **Git** | Any modern version | Cloning the repository |

> **Optional**: Docker & Docker Compose if you prefer running the entire stack in containers (see [Deployment Guide](./deployment.md)).

---

## 1. Clone the Repository

```bash
git clone <repository-url>
cd ForgeSphere
```

---

## 2. Configure Environment Files

Copy each service's `.env.example` to `.env`:

**PowerShell (Windows):**
```powershell
Copy-Item ai-service\.env.example ai-service\.env
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env
```

**Bash (macOS / Linux):**
```bash
cp ai-service/.env.example ai-service/.env
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Update the secrets in `ai-service/.env` and `backend/.env` before starting. In particular, `AI_SERVICE_SECRET` **must match** in both files. See [Configuration Guide](./configuration.md) for all variables.

---

## 3. Install Dependencies

### AI Service (`ai-service/`)

```bash
cd ai-service
pip install -r requirements.txt
```

### Backend (`backend/`)

```bash
cd backend
npm install
```

### Frontend (`frontend/`)

```bash
cd frontend
npm install
```

---

## 4. Seed the Database (Optional)

The backend automatically seeds the default facility (**Detroit Plant 01**), 6 machines, production line, and demo users on boot if the database is empty (`ensureSeededFactory(false)` in `backend/src/server.ts`). To run the seed script manually:

```bash
cd backend
npm run seed
```

---

## 5. Run Services Locally

Open three terminals (or use the Windows launcher below).

### Terminal 1 — FastAPI AI Service (`:8000`)

```bash
cd ai-service
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### Terminal 2 — Express Backend (`:5000`)

```bash
cd backend
npm run dev
```

### Terminal 3 — React Frontend (`:5173`)

```bash
cd frontend
npm run dev
```

Open `http://localhost:5173` in your browser.

### Windows All-in-One Launcher

On Windows PowerShell, once dependencies and `.env` files are configured, you can launch all three services in separate terminal windows with:

```powershell
.\start-all.ps1
```

---

## 6. Available Scripts & Build Commands

### Backend (`backend/package.json`)

| Command | Action |
| :--- | :--- |
| `npm run dev` | Runs `tsx watch src/server.ts` with hot reload |
| `npm run build` | Compiles TypeScript via `tsc` to `dist/` |
| `npm start` | Runs compiled server `node dist/server.js` |
| `npm run seed` | Executes `tsx src/scripts/seed.ts` |
| `npm run typecheck` | Runs `tsc --noEmit` |
| `npm test` | Runs Vitest suite once (`vitest run`) |
| `npm run test:watch` | Runs Vitest in watch mode |

### Frontend (`frontend/package.json`)

| Command | Action |
| :--- | :--- |
| `npm run dev` | Starts Vite dev server on port `5173` (`vite --port 5173 --host`) |
| `npm run build` | Runs `tsc -b && vite build` into `dist/` |
| `npm run preview` | Serves production build locally (`vite preview --port 5173`) |
| `npm run typecheck` | Runs `tsc --noEmit` |
| `npm test` | Runs Vitest suite once (`vitest run`) |

### AI Service (`ai-service/`)

| Command | Action |
| :--- | :--- |
| `uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload` | Runs FastAPI in development mode |
| `pytest` | Runs Pytest suite |
