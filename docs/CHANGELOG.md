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


## 2026-12-24 — Module 2: Academic Setup (Periods, Classes/Divisions, Subjects)
- Implemented backend `academic` module (`academicPeriod.model.ts`, `classDivision.model.ts`, `subject.model.ts`, `academic.schema.ts`, `academic.repository.ts`, `academic.service.ts`, `academic.controller.ts`, `academic.routes.ts`) mounted at `/api/v1/academic`.
- Enforced tenant-scoped queries (`scopeFilterByTenant`), same-tenant `periodId` verification, academic period date overlap rejection, single-active-period transition, duplicate active class/division prevention (`normalizedName` + `normalizedDivision` partial unique index), duplicate subject code prevention, historical preservation on deactivation/closing, admin RBAC + CSRF, and audit logging.
- Added `002-module2-academic-setup-indexes` migration and `seedModule2Baseline()` in `backend/src/database/seed.ts`.
- Integrated frontend (`src/api/academicApi.ts`, `src/store/AttendanceContext.tsx`, `src/components/AcademicSetupPage.tsx`) with loading/error states and modal validation feedback.
- Verified backend (`typecheck`, `lint`, `format:check`, `build`, 39 Vitest tests including 5 Module 2 integration tests) and frontend (`tsc --noEmit`, `vite build`).


## 2026-12-25 — Module 3: Faculty Management & Assignments
- Implemented backend `faculty` module (`facultyAssignment.model.ts`, `faculty.schema.ts`, `faculty.repository.ts`, `faculty.service.ts`, `faculty.controller.ts`, `faculty.routes.ts`) mounted at `/api/v1/faculty`.
- Integrated faculty account provisioning & status lifecycle with Module 1 `UserModel`, `TenantMembershipModel`, `hashPassword`, and immediate session revocation on deactivation; enforced active-only assignment validation against Module 2 periods/subjects/classes, duplicate active assignment prevention, server-side CSV preview/import validation, role-scoped read endpoints, and audit logging.
- Added `003-module3-faculty-assignments-indexes` migration and `seedModule3Baseline()` in `backend/src/database/seed.ts`.
- Integrated frontend (`src/api/facultyApi.ts`, `src/store/AttendanceContext.tsx`, `src/components/FacultyManagementPage.tsx`) with loading/error states, temporary password provisioning banner, and modal validation feedback.
- Verified backend (`typecheck`, `lint`, `format:check`, `build`, 45 Vitest tests including 6 Module 3 integration tests) and frontend (`tsc --noEmit`, `vite build`).


## 2026-12-26 — Module 4 (Final Module): Student Roster, Lecture Attendance, Reports, Support & Full-Stack Release
- Implemented backend `students` module (`student.model.ts`, `student.schema.ts`, `student.repository.ts`, `student.service.ts`, `student.controller.ts`, `student.routes.ts`) mounted at `/api/v1/students` (CRUD, transfers preserving history, CSV preview/import, faculty active-class scoping).
- Implemented backend `attendance` module (`lectureSession.model.ts`, `attendanceRecord.model.ts`, `attendance.schema.ts`, `attendance.repository.ts`, `attendance.service.ts`, `attendance.controller.ts`, `attendance.routes.ts`) mounted at `/api/v1/attendance` (atomic submission with replica-set transaction + standalone fallback, empty/unmarked guards, idempotency replay & lookup, duplicate session conflict `409`, authorized attendance corrections with mandatory reason & audit trail).
- Implemented backend `reports` (`reports.service.ts`, `reports.controller.ts`, `reports.routes.ts`) and `support` (`supportTicket.model.ts`, `support.repository.ts`, `support.routes.ts`) modules mounted at `/api/v1/reports` and `/api/v1/support`.
- Added `004-module4-students-attendance-support-indexes` migration (`src/database/migrate.ts`) and `seedModule4Baseline()` (`src/database/seed.ts`).
- Replaced all remaining local/`localStorage` dummy state in frontend (`src/api/studentApi.ts`, `src/api/attendanceApi.ts`, `src/api/reportsAndSupportApi.ts`, `src/store/AttendanceContext.tsx`, `StudentRosterPage.tsx`, `TakeAttendancePage.tsx`, `SessionDetailModal.tsx`, `SupportModal.tsx`, `SettingsModal.tsx`, `AdminDashboard.tsx`, `ReportsOversightPage.tsx`, `AuditHistoryPage.tsx`).
- Updated root `README.md`, `backend/README.md`, and `docs/*`; verified full backend (`format:check`, `typecheck`, `lint`, `build`, 10 test files / 49 Vitest tests passing) and frontend (`tsc --noEmit`, `vite build`).


## 2026-12-28 — Full PHP-to-MERN Parity, Security Hardening & Final Release
- **Security & Auth**: Removed hardcoded Admin/Faculty passwords from `SignInPage.tsx`, added step-2 recovery token confirmation UI, extracted `src/assets/branding.ts`, replaced hardcoded demo dates (`2026-12-16`, static ranges) with dynamic local dates & period bounds, gated `simulateNetworkDrop` to `DEV`, and added URL hash routing in `AttendanceContext.tsx`.
- **Schemas, Credits & Navigation**: Added Faculty `mobile` + PHP CSV import support (`Name, Subject, Credits, Mobile, Username, Password`), Student `parentName` & `parentMobile`, Subject `assignedClassIds` + standardized `credits * 15` mapping + `SubjectManagementPage.tsx`, `ClassDivision` `yearLevel` (`FY`/`SY`/`TY`), and server-side lecture limit check (`LECTURE_LIMIT_REACHED`).
- **Excel Upload & Backup Restore**: Added client-side `.csv` / `.xlsx` parser (`src/utils/spreadsheetParser.ts`) and authorized `POST /api/v1/reports/restore` wired into `SettingsModal.tsx`.
- **Server-Side Reports & Dashboards**: Wired `ReportsOversightPage.tsx` and `AdminDashboard.tsx` to `/api/v1/reports/oversight` and `/api/v1/reports/drilldown`, adding Faculty/Subject/Class/Date/Student tabs, `Lectures Remaining`, `Faculty Overview`, and Faculty → `FY / SY / TY` → Class → Student (`Present`, `Absent`, `Eligible`, `%`) drill-down.
- **Verification**: Re-verified frontend (`tsc --noEmit`, `vite build`) and backend (`format:check`, `typecheck`, `lint`, `build`, 10 Vitest files / 50 tests passing).
