# PROJECT MEMORY

## Current State

- **Backend foundation & Module 1 status**: Foundation + **Module 1 (Authentication, Sessions, Tenant Configuration, RBAC & Security Audit)** implemented and verified (backend unit + real-MongoDB integration tests + frontend TypeScript/Vite build passing).
- **Current implementation phase**: Module 1 complete; ready for Module 2 upon explicit request.
- **Selected backend stack**: Node.js (`>=20.0.0`, verified on `v26.15.0`) + TypeScript (`5.x`, ES2022/NodeNext ESM) + Express (`4.x`) + MongoDB / Mongoose (`8.x`) + Zod + Pino + Vitest/Supertest + `mongodb-memory-server` (dev/test).

## Completed

- `backend/` initialized as an independent modular monolith package (`package.json`, `package-lock.json`, `tsconfig.json`, `tsconfig.build.json`, `vitest.config.ts`, `eslint.config.mjs`, `.prettierrc`, `.env.example`).
- Centralized Zod-validated runtime configuration (`src/config/env.ts`) with startup fail-fast validation.
- Structured Pino logger (`src/common/logger.ts`) with sensitive-field redaction and request correlation IDs.
- Common error hierarchy (`src/common/errors.ts`), standardized HTTP response envelopes (`src/common/httpResponse.ts`), async handler wrapper (`src/common/asyncHandler.ts`), and mandatory tenant-isolation query helper (`src/common/tenantContext.ts`).
- Request context middleware, 404 handler, and centralized error middleware (`src/middleware/`).
- MongoDB/Mongoose connection lifecycle manager (`src/database/connection.ts`) and migration CLI runner (`src/database/migrate.ts`).
- Importable Express app factory (`src/app.ts`) separated from process startup and graceful shutdown (`src/server.ts`).
- Central route registry (`src/routes/index.ts`) with `/health`, `/health/ready`, `/api/v1/health`, and `/api/v1/health/ready`.
- Automated foundation + Module 1 test suite (`tests/foundation/` + `tests/modules/`: 7 files, 34 tests passing against real `MongoMemoryServer`).
- Module 1 backend modules:
  - `src/modules/audit/` — Append-only `AuditEventModel`, repository, and service
  - `src/modules/tenant/` — `TenantModel`, repository, public/current/config endpoints (`GET /tenants/public`, `GET /tenants/current`, `PATCH /tenants/current/config`)
  - `src/modules/auth/` — `UserModel`, `TenantMembershipModel`, `SessionModel`, `RecoveryTokenModel`, `scrypt` password hashing, cookie + CSRF + RBAC + inactivity expiry middleware, credential recovery, membership lifecycle + last-admin guard (`POST /auth/login`, `GET /auth/me`, `POST /auth/logout`, `POST /auth/session/expire-self`, `POST /auth/recovery/request`, `POST /auth/recovery/confirm`, `GET /auth/memberships`, `PATCH /auth/memberships/:userId`, `GET /auth/audit-events`)
- Module 1 seed script (`backend/src/database/seed.ts`, `npm run db:seed`) and index migration (`001-module1-auth-tenant-indexes`).
- Frontend real API integration (`src/api/client.ts`, `src/api/authApi.ts`, `src/store/AttendanceContext.tsx`, `src/App.tsx`, `src/components/SignInPage.tsx`, `src/components/SettingsModal.tsx`, `src/components/AppShell.tsx`) + root Vite/TS build setup (`package.json`, `index.html`, `vite.config.ts`, `tsconfig.json`).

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

- **Standalone local `mongod` service**: `mongod`/`mongosh`/`docker` are not installed globally on this Windows host, so `npm.cmd run db:status` against `127.0.0.1:27017` still requires a running MongoDB server or Atlas URI in `backend/.env` for live server execution. Automated integration tests run against `mongodb-memory-server` (`mongod 8.3.16`).
- **Modules 2+ frontend data**: Academic Setup, Faculty Management, Student Roster, Lecture Attendance, and Reporting remain backed by local state in `AttendanceContext.tsx` until their respective backend modules are implemented.

## Next Actions

- Proceed to **Module 2** (e.g., Academic Setup: Academic Periods, Classes/Divisions, Subjects) when explicitly requested by the user.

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
