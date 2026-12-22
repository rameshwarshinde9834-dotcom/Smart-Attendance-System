# Project TODO

## Completed
- [x] Backend foundation structure, runtime config, logging, error handling, DB connection/migration scaffold, routing foundation, health endpoints, tests, and documentation (`backend/`).
- [x] **Module 1**: Institution / Tenant configuration, Identity, Adaptive Password Hashing, Server-Managed Sessions (`HttpOnly` cookie + CSRF + Inactivity Expiry), Tenant Membership & Last-Admin Guard, RBAC Middleware, Credential Recovery, Security Audit Trail, Seed CLI, and Frontend API integration.

## Pending — Business Modules (To Be Implemented Individually When Requested)
- [ ] Academic Setup module (academic periods, classes/divisions, subjects)
- [ ] Faculty Management & Assignments module
- [ ] Student Roster & Enrollments module
- [ ] Lecture Sessions & Attendance submission/correction module
- [ ] Reporting & Attendance calculation/export module
- [ ] Audit Trail module
- [ ] Support Request / Operational Telemetry modules (per PRD priority)

## Environment / Infrastructure Prerequisites
- [ ] Provision or start a MongoDB instance (local `mongod`, Docker, or MongoDB Atlas) and set `MONGODB_URI` in `backend/.env` to verify live database connectivity and run `db:status` / `db:migrate`.
