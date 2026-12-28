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

## D-007: HttpOnly Sessions + Double-Submit CSRF + Policy-Driven Inactivity Expiry
- **Decision**: Authenticate via `HttpOnly`, `SameSite=Lax` cookie sessions (`sa_session`) backed by MongoDB `SessionModel` records paired with a readable `sa_csrf` double-submit CSRF header check (`X-CSRF-Token`) on state-changing requests. Enforce per-tenant `inactivityTimeoutMinutes` server-side.
- **Rationale**: Protects tokens from XSS theft, allows instant server-side revocation (sign-out, deactivation, recovery, last-admin safety), and satisfies browser SPA cookie security without localStorage tokens.

## D-008: Atomic Lecture Session Submission with Standalone MongoDB Fallback
- **Decision**: Execute `LectureSession` + `AttendanceRecord[]` + `AuditEvent` writes inside a Mongoose replica-set transaction when supported, automatically falling back to ordered persistence with compensating rollback on standalone MongoDB instances (such as local dev/test `mongod`).
- **Rationale**: Guarantees transactional integrity in production MongoDB replica sets while remaining runnable and verifiable on single-node `mongod` / `mongodb-memory-server`.

## D-009: Zero-Dummy Frontend Hydration & Server-Authoritative Reporting/CSV Validation
- **Decision**: Remove `localStorage` dummy state and static seed hydration from `AttendanceContext.tsx`; drive all CRUD, CSV validation/import, oversight/drill-down reporting, tenant backup, and support ticket flows through `/api/v1/*` endpoints.
- **Rationale**: Prevents split-brain client state, enforces RBAC and tenant isolation server-side, and guarantees immutable audit trails.
