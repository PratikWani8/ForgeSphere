# Authentication & Authorization

ForgeSphere uses **JWT-based authentication** (access + refresh tokens) with **Role-Based Access Control (RBAC)** for user-facing endpoints, and a **shared secret header** (`X-AI-Service-Secret`) for internal Backend ↔ FastAPI communication.

---

## Authentication Architecture & Flow

```mermaid
sequenceDiagram
    participant U as User / Browser
    participant FE as React Frontend (useAuthStore)
    participant BE as Express Backend (/api/v1/auth)
    participant DB as MongoDB (User)

    U->>FE: Submit email & password
    FE->>BE: POST /api/v1/auth/login
    BE->>DB: Find user (+password) & verify bcrypt hash
    DB-->>BE: Active user record
    BE->>DB: Store hashed refresh token (refreshTokenHash)
    BE-->>FE: { accessToken, refreshToken, user }
    FE->>BE: Protected API request (Authorization: Bearer <accessToken>)
    BE->>BE: authenticate() verifies JWT & active DB user
    BE-->>FE: 200 OK (or 401 if expired)
    FE->>BE: POST /api/v1/auth/refresh (on 401)
    BE-->>FE: New accessToken & refreshToken
```

---

## Roles (RBAC)

Defined in `backend/src/models/User.ts`:

| Role | Typical Permissions |
| :--- | :--- |
| **`Admin`** | Full access across factories, machines, simulation, users, recommendations, maintenance, telemetry ingest, and settings. |
| **`Factory Manager`** | Factory/machine config, simulation lifecycle, recommendations, maintenance, orders, telemetry ingest, baseline reviews. |
| **`Maintenance Engineer`** | Machine updates, baseline reviews, telemetry ingest, anomaly lifecycle, simulation controls, recommendations, maintenance work orders. |
| **`Production Manager`** | Production orders, schedule optimization, simulation controls, scenarios, recommendations, maintenance creation. |
| **`Analyst`** | Read access across analytics/dashboards, scenario creation/runs, production optimization, and manual intelligence analysis (`default` role on registration). |

---

## Token & Session Management

Implemented in `backend/src/middleware/auth.ts`:

- **Access Token**: Signed with `env.JWT_SECRET` using `env.JWT_EXPIRES_IN` (default `7d`). Payload contains `{ userId, email, name, role }`.
- **Refresh Token**: Signed with `env.JWT_REFRESH_SECRET` with a `14d` expiration. Its hash is stored on the `User` document (`refreshTokenHash`, `select: false`).
- **Logout**: `POST /api/v1/auth/logout` clears the active session token state.
- **Socket.IO Auth**: `socketGateway.ts` verifies the JWT supplied in `socket.handshake.auth.token` or the `Authorization: Bearer ...` header and checks that the DB user exists and `isActive === true`.

---

## Middleware

### `authenticate`
Extracts the Bearer token from `Authorization`, verifies its signature via `verifyAccessToken`, loads the user from MongoDB (ensuring `isActive === true`), and attaches `req.user`. Rejects missing, invalid, or inactive accounts with `401 UNAUTHORIZED`.

### `requireRoles(...roles: UserRole[])`
Checks `req.user.role` against the allowed roles list. Returns `401` if unauthenticated or `403 FORBIDDEN` if the user lacks a required role.

### `verifyAiServiceSecret` (Backend) / `verify_internal_secret` (AI Service)
Used exclusively on Backend ↔ FastAPI service-to-service routes (including `/api/v1/internal/copilot-tools/:toolName` and all AI compute endpoints except `/health`). Uses constant-time comparison (`crypto.timingSafeEqual` in Node.js, `hmac.compare_digest` in Python) against `AI_SERVICE_SECRET` to prevent timing attacks.

---

## Password & Input Security

- **Password Hashing**: Handled with `bcryptjs`. `password` and `refreshTokenHash` are marked `select: false` in `UserSchema`.
- **Rate Limiting**: Login and registration endpoints are limited to `25` requests per 15 minutes (`60` in `test` mode).
- **Input Sanitization**: `sanitizeRequestInputs` strips MongoDB `$` operators, dotted keys, and prototype pollution keys on incoming requests.
- **HTTP Headers**: `helmet` sets secure HTTP headers and disables `x-powered-by`.
- **CORS**: Restricted to origins specified in `FRONTEND_URL` with `credentials: true`.

---

## Protected Routes Summary

- **Frontend**: All routes except `/login` are wrapped by `<ProtectedShell />` in `frontend/src/App.tsx`. Missing token/user redirects to `/login`.
- **Backend**: All `/api/v1/*` routes except `/auth/register`, `/auth/login`, `/auth/refresh`, and `/internal/copilot-tools/*` (which uses `X-AI-Service-Secret`) require a valid JWT via `authenticate`.
- **AI Service**: All routes except `GET /health` require `X-AI-Service-Secret`.
