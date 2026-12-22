import { type Express, Router } from 'express';
import type { AppConfig } from '@/config/env.js';
import type { LoginRateLimiter } from '@/modules/auth/auth.middleware.js';
import { createAuthRouter } from '@/modules/auth/auth.routes.js';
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

  // Future business module routers will be registered here individually, e.g.:
  // apiRouter.use('/academic-periods', academicPeriodsRouter);
  // apiRouter.use('/classes', classesRouter);
  // apiRouter.use('/subjects', subjectsRouter);
  // apiRouter.use('/faculty', facultyRouter);
  // apiRouter.use('/students', studentsRouter);
  // apiRouter.use('/attendance', attendanceRouter);
  // apiRouter.use('/reports', reportsRouter);

  app.use(deps.config.apiPrefix, apiRouter);
}
