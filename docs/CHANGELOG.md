# Changelog

## 2026-12-18 — Backend Foundation
- Created `backend/` TypeScript + Express + Mongoose modular monolith foundation.
- Added Zod-validated environment configuration (`src/config/env.ts`) and `backend/.env.example`.
- Added Pino structured logging with sensitive-field redaction (`src/common/logger.ts`) and request correlation middleware (`src/middleware/requestContext.ts`).
- Added standardized error classes (`src/common/errors.ts`), response envelopes (`src/common/httpResponse.ts`), async handler (`src/common/asyncHandler.ts`), 404 handler, and centralized error middleware (`src/middleware/errorHandler.ts`).
- Added tenant-scoping guard utilities (`src/common/tenantContext.ts`).
- Added MongoDB connection lifecycle management (`src/database/connection.ts`) and `_migrations` runner (`src/database/migrate.ts`).
- Added importable Express app (`src/app.ts`), server bootstrap/shutdown (`src/server.ts`), central router (`src/routes/index.ts`), and `/health` + `/health/ready` endpoints (`src/routes/health.routes.ts`).
- Added foundation test suite (`tests/foundation/`: 5 files, 21 tests) and `backend/README.md`.
- Created `docs/MEMORY.md`, `docs/DECISIONS.md`, `docs/TODO.md`, and `docs/CHANGELOG.md`.


## 2026-12-22 — Module 1: Authentication, Sessions, Tenant Configuration & RBAC
- Implemented backend `audit` (`audit.model.ts`, `audit.repository.ts`, `audit.service.ts`), `tenant` (`tenant.model.ts`, `tenant.repository.ts`, `tenant.schema.ts`, `tenant.service.ts`, `tenant.controller.ts`, `tenant.routes.ts`), and `auth` (`password.ts`, `user.model.ts`, `membership.model.ts`, `session.model.ts`, `recoveryToken.model.ts`, `auth.repository.ts`, `auth.schema.ts`, `auth.middleware.ts`, `auth.service.ts`, `auth.controller.ts`, `auth.routes.ts`) modules.
- Added adaptive `crypto.scrypt` password hashing, `HttpOnly` + `SameSite=Lax` server-managed sessions, double-submit CSRF protection, configurable inactivity timeout, sign-in throttling/lockout, single-use credential recovery, server-side RBAC (`requireRole`), and last-active-admin protection.
- Added Module 1 index migration (`001-module1-auth-tenant-indexes`) and idempotent seed script (`backend/src/database/seed.ts`, `npm run db:seed`).
- Integrated React frontend (`src/api/client.ts`, `src/api/authApi.ts`, `src/store/AttendanceContext.tsx`, `src/App.tsx`, `src/components/SignInPage.tsx`, `src/components/SettingsModal.tsx`, `src/components/AppShell.tsx`) with live `/api/v1/auth/*` and `/api/v1/tenants/*` endpoints, and added root Vite/TypeScript config (`package.json`, `index.html`, `vite.config.ts`, `tsconfig.json`).
- Verified backend (`typecheck`, `lint`, `format:check`, `build`, and 34 Vitest unit + MongoMemoryServer integration tests) and frontend (`tsc --noEmit`, `vite build`).
