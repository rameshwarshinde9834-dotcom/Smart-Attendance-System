# Project TODO

## Completed
- [x] Backend foundation structure, runtime config, logging, error handling, DB connection/migration scaffold, routing foundation, health endpoints, tests, and documentation (`backend/`).
- [x] **Module 1**: Institution / Tenant configuration, Identity, Adaptive Password Hashing, Server-Managed Sessions (`HttpOnly` cookie + CSRF + Inactivity Expiry), Tenant Membership & Last-Admin Guard, RBAC Middleware, Credential Recovery, Security Audit Trail, Seed CLI, and Frontend API integration.
- [x] **Module 2**: Academic Setup (Academic Periods, Classes & Divisions, Subjects) with overlap/duplicate validation, status lifecycle, audit trail, indexes, seed data, and `AcademicSetupPage` API integration.
- [x] **Module 3**: Faculty Management & Assignments (faculty provisioning, profile updates, deactivation with immediate session revocation, CSV preview/import, active-only teaching assignments, role-scoped faculty view, audit trail, indexes, and `FacultyManagementPage` API integration).
- [x] **Module 4 (Final Module)**:
  - [x] Student Roster & Enrollments module (`/api/v1/students/*`: CRUD, transfer/deactivation preserving history, CSV preview & bulk import, faculty active-class scoping)
  - [x] Lecture Sessions & Attendance submission/correction module (`/api/v1/attendance/*`: atomic submission, empty/unmarked guards, idempotency replay & recovery lookup, duplicate session conflict detection, mandatory-reason corrections)
  - [x] Reporting, Oversight, Export Audit & Tenant JSON Backup (`/api/v1/reports/*`: server-side aggregation, `N/A` zero-denominator handling, drilldown, backup download, export-log)
  - [x] Support Tickets module (`/api/v1/support/*`: role-scoped listing and ticket creation)
  - [x] Audit Trail completeness across all Module 1–4 lifecycle events
  - [x] Complete Frontend API integration (`StudentRosterPage`, `TakeAttendancePage`, `SessionDetailModal`, `SupportModal`, `SettingsModal`, `ReportsOversightPage`, `AdminDashboard`, `AuditHistoryPage`, `AttendanceContext`)

## Environment / Infrastructure Deployment Tasks
- [ ] Provision production/staging MongoDB instance (Atlas or Docker/host replica set), configure `backend/.env` (with `NODE_ENV=production` and `AUTH_COOKIE_SECURE=true` over HTTPS), and run `npm run db:migrate` against the target database.
