# ForgeSphere Documentation

Welcome to the official technical documentation for **ForgeSphere — The Self-Learning Industrial Factory**.

ForgeSphere is a simulation-first automotive manufacturing intelligence and interactive 3D digital twin platform built with **React 18 / TypeScript**, **Node.js / Express / TypeScript**, **MongoDB (Mongoose)**, **Socket.IO**, **Python FastAPI**, **Google OR-Tools**, and the **Groq API**.

---

## Documentation Index

| Guide | Description |
| :--- | :--- |
| [Project Overview](./project-overview.md) | Problem statement, objectives, core philosophy, technology stack, and repository layout. |
| [System Architecture](./architecture.md) | Service boundaries, communication protocols, request lifecycle, and Mermaid architecture diagrams. |
| [Installation Guide](./installation.md) | Prerequisites, cloning, dependency installation, and commands to run each service locally. |
| [Configuration Guide](./configuration.md) | Environment variables, `.env.example` templates, and service configuration files. |
| [Frontend Guide](./frontend.md) | React/Vite directory structure, routing, Zustand stores, API client, 2D/3D digital twin, and UI components. |
| [Backend Guide](./backend.md) | Express server setup, middleware, routes, services, simulation engine, and Socket.IO gateway. |
| [Database Guide](./database.md) | MongoDB connection setup, all 18 Mongoose models, indexes, TTL retention, and ER diagram. |
| [API Reference](./api-reference.md) | Complete reference for implemented backend REST (`/api/v1`) and FastAPI AI service endpoints. |
| [Authentication & Authorization](./authentication.md) | JWT access/refresh tokens, RBAC roles, password handling, internal service secret, and auth flow diagram. |
| [Implemented Features](./features.md) | Detailed breakdown of every implemented module, how it works, and cross-layer file references. |
| [Deployment Guide](./deployment.md) | Docker Compose orchestration, production builds, environment configuration, and verification checks. |
| [Troubleshooting Guide](./troubleshooting.md) | Practical fixes for installation, startup, MongoDB, API, auth, build, and Docker issues. |

---

## Quick Navigation by Role

- **New Developers**: Start with [Project Overview](./project-overview.md) → [Installation Guide](./installation.md) → [Configuration Guide](./configuration.md).
- **Frontend Engineers**: See [Frontend Guide](./frontend.md), [API Reference](./api-reference.md), and [Authentication](./authentication.md).
- **Backend & Data Engineers**: See [Backend Guide](./backend.md), [Database Guide](./database.md), and [System Architecture](./architecture.md).
- **DevOps & Operators**: See [Deployment Guide](./deployment.md), [Configuration Guide](./configuration.md), and [Troubleshooting Guide](./troubleshooting.md).

---

## Service Ports (Default Local & Docker)

| Service | Directory | Default Port | Health Endpoint |
| :--- | :--- | :--- | :--- |
| React Frontend (Vite / Nginx) | `frontend/` | `5173` | `http://localhost:5173` |
| Express Backend & Socket.IO | `backend/` | `5000` | `http://localhost:5000/health` |
| FastAPI AI Intelligence Service | `ai-service/` | `8000` | `http://localhost:8000/health` |
| MongoDB | External / Docker | `27017` | `mongodb://localhost:27017/forgesphere` |

> **Security Note:** Never commit `.env` files, API keys, JWT secrets, or internal service secrets to version control. Always copy the provided `.env.example` templates.
