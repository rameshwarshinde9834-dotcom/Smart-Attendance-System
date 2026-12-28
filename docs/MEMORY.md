# PROJECT MEMORY

## Current State

- **Backend foundation & Modules 1–4 status**: Complete — Foundation + **Module 1** (Auth, Sessions, Tenant Config, RBAC, Security Audit) + **Module 2** (Academic Setup) + **Module 3** (Faculty Management & Assignments) + **Module 4** (Student Roster, Lecture Attendance, Reports, Backup & Support Tickets) implemented and verified across backend and frontend.
- **Current implementation phase**: All planned modules (Modules 1–4) are complete and production-ready.
- **Selected backend stack**: Node.js (`>=20.0.0`, verified on `v26.15.0`) + TypeScript (`5.x`, ES2022/NodeNext ESM) + Express (`4.x`) + MongoDB / Mongoose (`8.x`) + Zod + Pino + Vitest/Supertest + `mongodb-memory-server` (dev/test).

## Completed

- `backend/` modular monolith (`src/common/`, `src/config/`, `src/database/`, `src/middleware/`, `src/routes/`, `src/modules/{audit,tenant,auth,academic,faculty,students,attendance,reports,support}/`).
- Database index migrations `001` through `004` in `backend/src/database/migrate.ts` and idempotent full baseline seed (`seedModule1Baseline`..`seedModule4Baseline`) in `backend/src/database/seed.ts`.
- Full automated backend test suite (`tests/foundation/` + `tests/modules/`: 10 test files, 50 tests passing against real `MongoMemoryServer`), plus `format:check`, `typecheck`, `lint`, and `build`.
- Complete frontend API integration (`src/api/client.ts`, `authApi.ts`, `academicApi.ts`, `facultyApi.ts`, `studentApi.ts`, `attendanceApi.ts`, `reportsAndSupportApi.ts`) wired into `src/store/AttendanceContext.tsx` and all React pages/modals (including `SubjectManagementPage.tsx`, `.csv`/`.xlsx` upload via `src/utils/spreadsheetParser.ts`, server-side oversight + `FY`/`SY`/`TY` drilldown, and backup export/restore), verified via `tsc --noEmit` and `vite build`.
- Root `README.md`, `backend/README.md`, `docs/TODO.md`, `docs/DECISIONS.md`, and `docs/CHANGELOG.md` updated for release.

## In Progress

- None.

## Important Decisions

- Backend implemented in TypeScript under `backend/` matching the MERN modular monolith architecture.
- Canonical API prefix `/api/v1` with `{ success, data, meta }` and `{ success, error }` envelopes.
- Server-managed `HttpOnly` cookie sessions (`sa_session`) paired with double-submit CSRF tokens (`sa_csrf`) and configurable inactivity expiry.
- Atomic lecture session submission via Mongoose transactions on replica sets with compensating rollback fallback on standalone `mongod`.
- Zero-dummy frontend architecture: all domain collections and oversight/export/backup flows use live `/api/v1/*` endpoints.
- See `docs/DECISIONS.md` (`D-001`–`D-009`) for complete details.

## Important Constraints

- **Multi-tenant isolation**: Every tenant-owned collection and repository query enforces verified `TenantContext` (`scopeFilterByTenant`).
- **Windows shell note**: PowerShell execution policy in this environment blocks `npm.ps1`; use `npm.cmd`, `tsc.cmd`, `vite.cmd` in PowerShell.

## Known Issues

- **Live MongoDB instance**: Global `mongod`/`mongosh`/`docker` are not installed on the local development host, so connecting `npm run db:status`, `npm run db:migrate`, `npm run db:seed`, or `npm start` to a persistent database requires provisioning a local/Docker/Atlas MongoDB URI in `backend/.env`. All database operations and integration tests were verified against `mongodb-memory-server` (`mongod 8.3.16`).

## Next Actions

- Provision a MongoDB instance (replica set recommended for production), set `backend/.env`, run `npm run db:migrate` (and `npm run db:seed` for demo data), build backend & frontend (`dist/`), and deploy behind HTTPS reverse proxy.

## Important Files

- `backend/src/app.ts` / `backend/src/server.ts` — Express app factory and HTTP server lifecycle
- `backend/src/routes/index.ts` — Central API v1 router mounting all 8 module routers + health probes
- `backend/src/database/migrate.ts` / `backend/src/database/seed.ts` — Migrations `001`–`004` and baseline seed CLI
- `src/store/AttendanceContext.tsx` & `src/api/*` — Frontend API layer and state hydration/mutations
- `README.md` & `backend/README.md` — Developer and production deployment documentation
