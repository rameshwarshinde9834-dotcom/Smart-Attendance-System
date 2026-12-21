# PROJECT MEMORY

## Current State

- **Backend foundation status**: Implemented and verified (except live MongoDB connectivity, blocked by no local MongoDB instance running).
- **Current implementation phase**: Phase 1 — Backend Foundation complete; ready for individual business module implementation upon explicit request.
- **Selected backend stack**: Node.js (`>=20.0.0`, verified on `v26.15.0`) + TypeScript (`5.x`, ES2022/NodeNext ESM) + Express (`4.x`) + MongoDB / Mongoose (`8.x`) + Zod + Pino + Vitest/Supertest.

## Completed

- `backend/` initialized as an independent modular monolith package (`package.json`, `package-lock.json`, `tsconfig.json`, `tsconfig.build.json`, `vitest.config.ts`, `eslint.config.mjs`, `.prettierrc`, `.env.example`).
- Centralized Zod-validated runtime configuration (`src/config/env.ts`) with startup fail-fast validation.
- Structured Pino logger (`src/common/logger.ts`) with sensitive-field redaction and request correlation IDs.
- Common error hierarchy (`src/common/errors.ts`), standardized HTTP response envelopes (`src/common/httpResponse.ts`), async handler wrapper (`src/common/asyncHandler.ts`), and mandatory tenant-isolation query helper (`src/common/tenantContext.ts`).
- Request context middleware, 404 handler, and centralized error middleware (`src/middleware/`).
- MongoDB/Mongoose connection lifecycle manager (`src/database/connection.ts`) and migration CLI runner (`src/database/migrate.ts`).
- Importable Express app factory (`src/app.ts`) separated from process startup and graceful shutdown (`src/server.ts`).
- Central route registry (`src/routes/index.ts`) with `/health`, `/health/ready`, `/api/v1/health`, and `/api/v1/health/ready`.
- Automated foundation test suite (`tests/foundation/`: 5 files, 21 tests passing).
- Backend documentation (`backend/README.md`) and module convention guide (`backend/src/modules/README.md`).

## In Progress

- None (foundation phase complete).

## Important Decisions

- Backend implemented in TypeScript under `backend/` to align with the existing TypeScript React frontend (`src/`) and MERN modular monolith architecture (`public/assets/aistudio/Smart_Attendance_SaaS_Architecture_f8fba7b5.pdf`).
- Canonical API prefix set to `/api/v1`, with standardized `{ success, data, meta }` and `{ success, error }` envelopes.
- `PORT=4000` chosen as default local backend port, with `CORS_ORIGIN=http://localhost:5173,http://localhost:3000`.
- Mongoose chosen as MongoDB ODM; `@/*` path alias configured across `tsconfig`, `vitest`, and `tsc-alias` build output.
- See `docs/DECISIONS.md` for full rationale.

## Important Constraints

- **Multi-tenant isolation**: Every tenant-owned collection and repository query must require verified `TenantContext` (`scopeFilterByTenant`), derived from server-side authentication/membership rather than client-supplied IDs.
- **Deferred scope**: Do not implement business models, auth, institutions, academic setup, faculty, students, attendance, reporting, or audit until requested module by module.
- **Windows shell note**: PowerShell execution policy in this environment blocks `npm.ps1`; use `npm.cmd` in PowerShell commands.

## Known Issues

- **No local MongoDB instance available**: `mongod`/`mongosh`/`docker` are not installed on this machine, so `npm.cmd run db:status` failed with `ECONNREFUSED 127.0.0.1:27017`. Live database connectivity and migration execution against MongoDB still require a local MongoDB instance, Docker container, or MongoDB Atlas URI in `backend/.env`.

## Next Actions

- Begin individual business module implementation only when explicitly requested by the user.
- Recommended first module (per PRD & Architecture sequence): **Authentication & Tenant Membership** (or **Tenant / Institution + Identity / Membership** foundation) so subsequent modules have verified `TenantContext` and RBAC enforcement.

## Important Files

- `backend/src/app.ts` — Importable Express app factory (`createApp`)
- `backend/src/server.ts` — Process entry point, DB startup connection, graceful shutdown
- `backend/src/config/env.ts` — Environment loading and Zod validation (`parseConfig`, `loadConfig`)
- `backend/src/database/connection.ts` — Mongoose connection, status, ping, URI sanitization
- `backend/src/database/migrate.ts` — Migration runner CLI (`db:status`, `db:migrate`)
- `backend/src/common/errors.ts` — `AppError` hierarchy and `ErrorCode` constants
- `backend/src/common/httpResponse.ts` — `sendSuccess` and `buildErrorResponse`
- `backend/src/common/logger.ts` — Pino logger with redaction
- `backend/src/common/tenantContext.ts` — `requireTenantContext` and `scopeFilterByTenant`
- `backend/src/middleware/requestContext.ts` — Correlation ID and HTTP request logging
- `backend/src/middleware/errorHandler.ts` — Centralized error serialization
- `backend/src/routes/index.ts` — Central route registration (`/api/v1`)
- `backend/src/routes/health.routes.ts` — Liveness and readiness probes
- `backend/README.md` — Setup, configuration, database, and testing guide
