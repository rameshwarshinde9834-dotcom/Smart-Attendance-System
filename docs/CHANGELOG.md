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
