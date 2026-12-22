# Smart Attendance System — Backend

## Overview

This directory contains the backend modular monolith for the **Smart Attendance Management System**, including the shared foundation and **Module 1 (Authentication, Sessions, Tenant Configuration, RBAC & Security Audit)**:

- Validated runtime environment configuration
- Express application construction separated from HTTP server startup
- Structured JSON logging with correlation/request IDs and sensitive-field redaction
- Standardized API response and error envelopes
- Centralized error handling (operational errors, validation errors, malformed JSON, 404s, throttling `429`, unexpected failures)
- MongoDB/Mongoose connection lifecycle management, index migrations, and baseline seed script (`db:seed`)
- Tenant-context scoping utilities for tenant-aware repositories
- Module 1 endpoints (`/api/v1/auth/*`, `/api/v1/tenants/*`) with `HttpOnly` cookie sessions, CSRF protection, inactivity expiry, throttling, credential recovery, RBAC, and audit logging
- Liveness (`/health`, `/api/v1/health`) and database readiness (`/health/ready`, `/api/v1/health/ready`) endpoints
- Automated foundation and Module 1 integration tests (Vitest + Supertest + `mongodb-memory-server`), TypeScript build, ESLint, and Prettier tooling

Modules 2+ (academic setup, faculty management, student roster, lecture attendance, reporting) remain pending for subsequent phases.

## Technology Stack

- **Runtime**: Node.js (`>=20.0.0`)
- **Language**: TypeScript (`5.x`, ES2022 / NodeNext ESM)
- **Web Framework**: Express (`4.x`)
- **Database & ODM**: MongoDB with Mongoose (`8.x`)
- **Validation**: Zod
- **Logging**: Pino
- **Security Middleware**: Helmet, CORS
- **Testing**: Vitest + Supertest
- **Linting & Formatting**: ESLint + Prettier

## Directory Structure

```text
backend/
  src/
    common/           # Shared errors, HTTP response helpers, logger, async handler, tenant scope helper
    config/           # Environment loading and Zod validation
    database/         # Mongoose connection manager and migration CLI runner
    middleware/       # Request correlation/logging, 404 handler, centralized error handler
    modules/          # Future business modules (documented convention only)
    routes/           # Central route registration and health/readiness endpoints
    app.ts            # Importable Express application factory (no port binding)
    server.ts         # Process bootstrap, DB connection, HTTP listen, graceful shutdown
  tests/
    foundation/       # Automated tests for config, health, errors, tenant scope, and DB client
  .env.example        # Example local environment variables
  package.json        # Dependencies and developer scripts
  tsconfig.json       # TypeScript configuration with @/* path alias
  tsconfig.build.json # Production build configuration
  vitest.config.ts    # Vitest test runner configuration
  eslint.config.mjs   # ESLint configuration
  .prettierrc         # Prettier formatting rules
```

## Prerequisites

- **Node.js** `>=20.0.0` and **npm**
- **MongoDB** (`mongod` local instance or MongoDB Atlas / Docker replica set) for running the server and database migrations

> Note for Windows PowerShell when script execution policy blocks `npm.ps1`: invoke `npm.cmd` instead of `npm` (e.g. `npm.cmd install`, `npm.cmd test`).

## Installation

```bash
cd backend
npm install
```

## Configuration

1. Copy `.env.example` to `.env`:

   ```bash
   cp .env.example .env
   ```

2. Configure the environment variables in `backend/.env`:
   - `NODE_ENV`: `development` | `test` | `production` (default: `development`)
   - `PORT`: HTTP port (default: `4000`)
   - `APP_NAME`: Service name in logs and health responses (default: `smart-attendance-backend`)
   - `API_PREFIX`: Base API prefix (default: `/api/v1`)
   - `CORS_ORIGIN`: Comma-separated allowed browser origins (default: `http://localhost:5173,http://localhost:3000`)
   - `LOG_LEVEL`: `fatal` | `error` | `warn` | `info` | `debug` | `trace` | `silent`
   - `MONGODB_URI`: **Required** MongoDB connection string (must start with `mongodb://` or `mongodb+srv://`)
   - `MONGODB_CONNECT_TIMEOUT_MS`: Server selection timeout in ms (default: `5000`)
   - `MONGODB_MAX_POOL_SIZE`: Mongoose connection pool size (default: `10`)

Startup fails fast with a `ConfigError` if required settings (such as `MONGODB_URI`) are missing or invalid.

## Running Locally

Start in development watch mode (requires a reachable MongoDB instance):

```bash
npm run dev
```

Build and run the compiled production output:

```bash
npm run build
npm start
```

### Verification Endpoints

- `GET /health` and `GET /api/v1/health` — Liveness probe returning `200` with service metadata.
- `GET /health/ready` and `GET /api/v1/health/ready` — Readiness probe verifying MongoDB connectivity and ping (`200` when ready, `503` when unavailable).

### API Response & Error Conventions

Success envelope:

```json
{
  "success": true,
  "data": {},
  "meta": {
    "requestId": "uuid-or-x-request-id",
    "timestamp": "2026-12-18T00:00:00.000Z"
  }
}
```

Error envelope:

```json
{
  "success": false,
  "error": {
    "code": "NOT_FOUND",
    "message": "Route GET /api/v1/unknown not found",
    "requestId": "uuid-or-x-request-id",
    "timestamp": "2026-12-18T00:00:00.000Z"
  }
}
```

## Database

- Connection management lives in `src/database/connection.ts` using Mongoose with explicit pool size and timeouts.
- Migration infrastructure lives in `src/database/migrate.ts` using the `_migrations` collection.
- No business schemas or domain migrations are included in the foundation phase.

Database commands (require a reachable `MONGODB_URI`):

```bash
npm run db:status
npm run db:migrate
npm run db:seed
```

## Testing & Quality Commands

```bash
npm test            # Run foundation test suite once (Vitest)
npm run test:watch  # Run tests in watch mode
npm run typecheck   # Run TypeScript type checking
npm run lint        # Run ESLint across src and tests
npm run format      # Format source and test files with Prettier
npm run format:check
npm run build       # Compile TypeScript and rewrite @/* path aliases
```

## Future Modules

Future business modules will be added individually under `src/modules/<module-name>/` and registered on `apiRouter` inside `src/routes/index.ts`.

Expected per-module structure (using only layers the module needs):

- `<module>.routes.ts`
- `<module>.controller.ts`
- `<module>.service.ts`
- `<module>.repository.ts` (must enforce `TenantContext` via `scopeFilterByTenant`)
- `<module>.model.ts`
- `<module>.schema.ts`
