# Smart Attendance System — Backend

## Overview

This directory contains the complete backend modular monolith for the **Smart Attendance Management System**, encompassing the shared foundation and all four business modules:

- **Foundation**: Validated runtime configuration, Express app factory separated from server bootstrap, Pino structured logging with redaction & correlation IDs, standardized response/error envelopes, centralized error handling, Mongoose lifecycle & `_migrations` runner, `TenantContext` scoping, and liveness/readiness probes.
- **Module 1 (Auth, Tenant & Security Audit)**: Adaptive `crypto.scrypt` hashing, `HttpOnly` + `SameSite=Lax` cookie sessions, double-submit CSRF protection, inactivity expiry, sign-in rate limiting/lockout, credential recovery, server-side RBAC, last-admin guard, and security audit logging (`/api/v1/auth/*`, `/api/v1/tenants/*`).
- **Module 2 (Academic Setup)**: Tenant-scoped academic periods (date overlap rejection, single active period), classes/divisions, and subjects (`/api/v1/academic/*`).
- **Module 3 (Faculty Management & Assignments)**: Faculty provisioning with temporary credentials, profile & status lifecycle with immediate session revocation, server-side CSV preview/import, active-only teaching assignments, and role-scoped faculty endpoints (`/api/v1/faculty/*`).
- **Module 4 (Students, Lecture Attendance, Reports & Support)**: Student roster CRUD, transfers/deactivation preserving history, CSV preview/import, faculty class-scoping (`/api/v1/students/*`); atomic lecture session submission, empty/unmarked roster guards, idempotency replay & lookup, duplicate session rejection, authorized attendance corrections with mandatory reason & audit trail (`/api/v1/attendance/*`); oversight & student drill-down reporting (`N/A` zero-denominator handling), export audit logging, and full-tenant JSON backup (`/api/v1/reports/*`); support ticket persistence (`/api/v1/support/*`).

## Technology Stack

- **Runtime**: Node.js (`>=20.0.0`)
- **Language**: TypeScript (`5.x`, ES2022 / NodeNext ESM)
- **Web Framework**: Express (`4.x`)
- **Database & ODM**: MongoDB with Mongoose (`8.x`)
- **Validation**: Zod
- **Logging**: Pino
- **Security Middleware**: Helmet, CORS (`credentials: true`), cookie-parser
- **Testing**: Vitest + Supertest + `mongodb-memory-server`
- **Linting & Formatting**: ESLint (`9.x`) + Prettier

## Directory Structure

```text
backend/
  src/
    common/           # Shared errors, HTTP response helpers, logger, async handler, tenant scope helper
    config/           # Environment loading and Zod validation
    database/         # Mongoose connection manager, migration runner (001-004), and baseline seed CLI
    middleware/       # Request correlation/logging, 404 handler, centralized error handler
    modules/
      academic/       # Module 2: AcademicPeriod, ClassDivision, Subject
      attendance/     # Module 4: LectureSession, AttendanceRecord, atomic repository & corrections
      audit/          # Shared Security & Operational Audit Trail
      auth/           # Module 1: Users, Memberships, Sessions, RecoveryTokens, RBAC, CSRF
      faculty/        # Module 3: Faculty profiles, lifecycle & FacultyAssignments
      reports/        # Module 4: Oversight aggregation, drilldown, export-log & tenant backup
      students/       # Module 4: Student roster, transfers & CSV import
      support/        # Module 4: SupportTicket model & role-scoped endpoints
      tenant/         # Module 1: Institution & security/policy config
    routes/           # Central route registration (/api/v1) and health/readiness endpoints
    app.ts            # Importable Express application factory (no port binding)
    server.ts         # Process bootstrap, DB connection, HTTP listen, graceful shutdown
  tests/
    foundation/       # Foundation tests (config, DB, error handling, health, tenant scope)
    modules/          # Module 1–4 integration and security tests (MongoMemoryServer)
  .env.example        # Example local environment variables
  package.json        # Dependencies and developer scripts
```

## Prerequisites

- **Node.js** `>=20.0.0` and **npm**
- **MongoDB** (`mongod` local instance, Docker, or MongoDB Atlas)

> Windows PowerShell note: when execution policy blocks `npm.ps1`, run `npm.cmd` instead of `npm`.

## Installation & Configuration

```bash
cd backend
npm install
cp .env.example .env
```

Key environment variables (`backend/.env`):

- `NODE_ENV`: `development` | `test` | `production`
- `PORT`: HTTP port (default `4000`)
- `APP_NAME`: Service name in logs/health checks (`smart-attendance-backend`)
- `API_PREFIX`: Base API prefix (`/api/v1`)
- `CORS_ORIGIN`: Comma-separated allowed browser origins (e.g. `https://app.example.com`)
- `LOG_LEVEL`: `fatal` | `error` | `warn` | `info` | `debug` | `trace` | `silent`
- `MONGODB_URI`: **Required** MongoDB URI (`mongodb://...` or `mongodb+srv://...`; use a replica set URI in production for native MongoDB multi-document transactions)
- `MONGODB_CONNECT_TIMEOUT_MS`, `MONGODB_MAX_POOL_SIZE`
- `AUTH_SESSION_TTL_HOURS`, `AUTH_REMEMBER_TTL_HOURS`, `AUTH_COOKIE_NAME`, `AUTH_CSRF_COOKIE_NAME`, `AUTH_COOKIE_SECURE` (`true` behind HTTPS in production), `AUTH_MAX_FAILED_ATTEMPTS`, `AUTH_LOCKOUT_SECONDS`, `AUTH_RECOVERY_TTL_MINUTES`

## Running Locally & Database Setup

Run `npm run dev` directly inside `backend/`. If `MONGODB_URI` points to `127.0.0.1` / `localhost` and no MongoDB service is already running on that port, `npm run dev` automatically starts a persistent local MongoDB `8.3.16` instance in `backend/.data/mongo`, applies pending migrations (`001`–`004`), and seeds baseline data on first launch.

You can also manage the database steps explicitly in separate terminals:

```bash
npm run db:local     # Start persistent local MongoDB manually in Terminal 1
npm run db:status    # Inspect applied vs pending index migrations (001–004)
npm run db:migrate   # Apply index migrations
npm run db:seed      # Idempotently seed baseline institution, users, and Module 1-4 demo data
npm run dev:raw      # Run tsx watch without auto-starting local MongoDB
```

Production build and start:

```bash
npm run build        # Compile TypeScript and resolve @/* aliases to dist/
npm start            # Run node dist/server.js
```

## API Endpoints Overview

- **Health**: `GET /health`, `GET /health/ready`, `GET /api/v1/health`, `GET /api/v1/health/ready`
- **Auth (`/api/v1/auth`)**: `POST /login`, `POST /recovery/request`, `POST /recovery/confirm`, `GET /me`, `POST /logout`, `POST /session/expire-self`, `GET /memberships`, `PATCH /memberships/:userId`, `GET /audit-events`
- **Tenant (`/api/v1/tenants`)**: `GET /public`, `GET /current`, `PATCH /current/config`
- **Academic (`/api/v1/academic`)**: `GET /setup`, `GET /periods`, `POST /periods`, `PATCH /periods/:id/status`, `GET /classes`, `POST /classes`, `PATCH /classes/:id`, `GET /subjects`, `POST /subjects`, `PATCH /subjects/:id`
- **Faculty (`/api/v1/faculty`)**: `GET /overview`, `GET /`, `POST /`, `PATCH /:id`, `PATCH /:id/status`, `POST /import/preview`, `POST /import`, `GET /assignments`, `POST /assignments`, `PATCH /assignments/:id/end`
- **Students (`/api/v1/students`)**: `GET /`, `POST /`, `PATCH /:id`, `POST /import/preview`, `POST /import`
- **Attendance (`/api/v1/attendance`)**: `GET /sessions`, `GET /sessions/by-idempotency/:key`, `GET /sessions/:id`, `POST /sessions`, `PATCH /sessions/:id/correct`
- **Reports (`/api/v1/reports`)**: `GET /oversight`, `GET /drilldown`, `GET /backup`, `POST /restore`, `POST /export-log`
- **Support (`/api/v1/support`)**: `GET /`, `POST /`

## Testing & Quality Commands

```bash
npm test             # Run Vitest suite (10 files, 50 tests)
npm run test:watch   # Watch mode
npm run typecheck    # TypeScript check
npm run lint         # ESLint across src and tests
npm run format       # Prettier format
npm run format:check # Prettier check
npm run build        # Compile to dist/
```

## Production Deployment

1. Provision a MongoDB Atlas cluster or MongoDB Replica Set and copy its `MONGODB_URI`.
2. Set `NODE_ENV=production`, `AUTH_COOKIE_SECURE=true` (when served over HTTPS), strong `CORS_ORIGIN` values, and appropriate `LOG_LEVEL=info`.
3. Install production dependencies and build: `npm ci && npm run build`.
4. Run database index migrations before traffic cutover: `npm run db:migrate` (and optionally `npm run db:seed` for initial baseline setup in non-production/demo environments).
5. Run `npm start` behind a TLS-terminating reverse proxy (Nginx, Caddy, Render, ALB, or Cloud Run) forwarding `X-Forwarded-Proto` (`trust proxy` is enabled in `src/app.ts`) and configure `/health` and `/health/ready` health checks.

## Render.com Deployment (Manual Dashboard Setup)

1. Connect your GitHub repository on Render as a **Web Service**:
   - **Root Directory**: `backend`
   - **Environment**: `Node`
   - **Build Command**: `npm install --include=dev && npm run build` *(ensures `typescript` and `tsc-alias` are installed even when `NODE_ENV=production` is set)*
   - **Start Command**: `npm start` (`node dist/server.js`, listens on `0.0.0.0:$PORT`)
   - **Health Check Path**: `/health` *(or `/health/ready` to require live MongoDB ping)*
2. Configure Render **Environment Variables** (`NODE_ENV=production`, `MONGODB_URI`, `CORS_ORIGIN`, `AUTH_COOKIE_SECURE=true`, `AUTH_COOKIE_SAMESITE=none` if cross-domain, `API_PREFIX=/api/v1`, `LOG_LEVEL=info`).
3. Keep MongoDB Atlas Network Access configured (`0.0.0.0/0`) and run `npm run db:migrate` / `npm run db:seed` against your Atlas `MONGODB_URI` once before cutover.

## Vercel Deployment (Serverless Backend + Frontend SPA)

1. **Backend Project on Vercel** (`Root Directory` = `backend`):
   - `backend/vercel.json` and `backend/api/index.js` route all requests to the lazy-connecting Express serverless handler in `src/vercel.ts` (`dist/vercel.js`).
   - Required Vercel Environment Variables for the backend project:
     - `NODE_ENV=production`
     - `MONGODB_URI=<your MongoDB Atlas connection string>`
     - `CORS_ORIGIN=https://<your-frontend-domain>.vercel.app`
     - `AUTH_COOKIE_SECURE=true`
     - `AUTH_COOKIE_SAMESITE=none` *(required when frontend and backend are on separate `*.vercel.app` domains; use `lax` if proxied on the same domain)*
2. **Frontend Project on Vercel** (`Root Directory` = `.` repository root):
   - Set `VITE_API_BASE_URL=https://<your-backend-domain>.vercel.app/api/v1` in Vercel Environment Variables before building.
   - Root `vercel.json` provides SPA fallback routing cleanly.
