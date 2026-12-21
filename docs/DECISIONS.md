# Architectural & Foundation Decisions

Recorded during backend foundation implementation, aligned with `public/assets/aistudio/Smart_Attendance_SaaS_Architecture_f8fba7b5.pdf` and `public/assets/aistudio/Smart_Attendance_System_PRD_v1.0_487dc3a3.pdf`.

## D-001: Backend Location & Language (TypeScript Modular Monolith)
- **Decision**: Place the backend in `backend/` as an independent Node.js + Express + TypeScript (`ES2022` / `NodeNext` ESM) package.
- **Rationale**: Matches the architecture PDF's Node.js + Express modular monolith requirement and aligns type safety and tooling conventions with the existing TypeScript React frontend. `backend/` installs, builds, tests, and runs independently.

## D-002: Database Client & Migration Infrastructure (Mongoose)
- **Decision**: Use Mongoose (`^8.9.5`) for MongoDB connectivity, connection pooling, and future tenant-scoped models/indexes, paired with a `_migrations` collection runner in `backend/src/database/migrate.ts`.
- **Rationale**: Provides structured schema definitions, compound unique indexes (`tenantId` + business keys), transaction support on replica sets, and clean lifecycle management without adding external migration framework overhead.

## D-003: API Prefix & Response Envelopes
- **Decision**: Mount all API routes under `/api/v1` (configurable via `API_PREFIX`), while also exposing `/health` and `/health/ready` at root for container/load-balancer probes. Standardize responses as:
  - Success: `{ success: true, data, meta: { requestId?, timestamp } }`
  - Error: `{ success: false, error: { code, message, details?, requestId?, timestamp } }`
- **Rationale**: Gives future modules and the React frontend a predictable, versioned contract with correlation IDs on every response.

## D-004: Default Runtime Port & CORS Policy
- **Decision**: Default `PORT=4000` and `CORS_ORIGIN=http://localhost:5173,http://localhost:3000` with `credentials: true`.
- **Rationale**: Avoids colliding with Vite (`5173`) or CRA/Next (`3000`) dev servers while enabling future HttpOnly cookie sessions per Architecture Section 4.

## D-005: Tenant-Isolation Foundation Helper
- **Decision**: Provide `requireTenantContext` and `scopeFilterByTenant` in `backend/src/common/tenantContext.ts`.
- **Rationale**: Establishes a single reusable guard for future module repositories so every tenant-owned query enforces `tenantId` and rejects cross-tenant filter overrides.

## D-006: Testing, Linting, and Import Alias Tooling
- **Decision**: Use Vitest + Supertest for foundation/API testing, ESLint 9 + `typescript-eslint`, Prettier, and `@/*` import aliases compiled with `tsc` + `tsc-alias`.
- **Rationale**: Enables fast, deterministic test execution without binding ports and ensures production `dist/` builds resolve `@/*` aliases cleanly under NodeNext ESM.
