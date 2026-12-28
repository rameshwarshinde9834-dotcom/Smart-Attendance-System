import { type Express, Router } from 'express';
import type { AppConfig } from '@/config/env.js';
import { createAcademicRouter } from '@/modules/academic/academic.routes.js';
import { createAttendanceRouter } from '@/modules/attendance/attendance.routes.js';
import type { LoginRateLimiter } from '@/modules/auth/auth.middleware.js';
import { createAuthRouter } from '@/modules/auth/auth.routes.js';
import { createFacultyRouter } from '@/modules/faculty/faculty.routes.js';
import { createReportsRouter } from '@/modules/reports/reports.routes.js';
import { createStudentRouter } from '@/modules/students/student.routes.js';
import { createSupportRouter } from '@/modules/support/support.routes.js';
import { createTenantRouter } from '@/modules/tenant/tenant.routes.js';
import { createHealthRouter, type DatabaseReadinessResult } from '@/routes/health.routes.js';

export interface RouteDependencies {
  config: AppConfig;
  checkDatabaseReadiness?: () => Promise<DatabaseReadinessResult>;
  loginRateLimiter?: LoginRateLimiter;
}

/**
 * Central route registration entry point.
 * Mounts foundation health endpoints and versioned domain module routers.
 */
export function registerRoutes(app: Express, deps: RouteDependencies): void {
  const healthRouter = createHealthRouter({
    config: deps.config,
    checkDatabaseReadiness: deps.checkDatabaseReadiness,
  });

  // Root-level infrastructure probes for load balancers and container orchestrators
  app.use(healthRouter);

  // Versioned API router for all domain modules
  const apiRouter = Router();
  apiRouter.use(healthRouter);

  // Module 1: Authentication, Session Management, Tenant Configuration & RBAC
  apiRouter.use(
    '/auth',
    createAuthRouter({
      config: deps.config,
      loginRateLimiter: deps.loginRateLimiter,
    }),
  );
  apiRouter.use('/tenants', createTenantRouter(deps.config));

  // Module 2: Academic Setup (Periods, Classes/Divisions, Subjects)
  apiRouter.use('/academic', createAcademicRouter(deps.config));

  // Module 3: Faculty Management & Teaching Assignments
  apiRouter.use('/faculty', createFacultyRouter(deps.config));

  // Module 4: Student Roster, Lecture Attendance, Reports & Support
  apiRouter.use('/students', createStudentRouter(deps.config));
  apiRouter.use('/attendance', createAttendanceRouter(deps.config));
  apiRouter.use('/reports', createReportsRouter(deps.config));
  apiRouter.use('/support', createSupportRouter(deps.config));

  app.use(deps.config.apiPrefix, apiRouter);
}
