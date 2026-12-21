# Project TODO

## Completed
- [x] Backend foundation structure, runtime config, logging, error handling, DB connection/migration scaffold, routing foundation, health endpoints, tests, and documentation (`backend/`).

## Pending — Business Modules (To Be Implemented Individually When Requested)
- [ ] Institution / Tenant lifecycle & configuration module
- [ ] Identity, Authentication, Sessions & Tenant Membership module
- [ ] Authorization (RBAC + faculty assignment scope) module
- [ ] Academic Setup module (academic periods, classes/divisions, subjects)
- [ ] Faculty Management & Assignments module
- [ ] Student Roster & Enrollments module
- [ ] Lecture Sessions & Attendance submission/correction module
- [ ] Reporting & Attendance calculation/export module
- [ ] Audit Trail module
- [ ] Support Request / Operational Telemetry modules (per PRD priority)

## Environment / Infrastructure Prerequisites
- [ ] Provision or start a MongoDB instance (local `mongod`, Docker, or MongoDB Atlas) and set `MONGODB_URI` in `backend/.env` to verify live database connectivity and run `db:status` / `db:migrate`.
