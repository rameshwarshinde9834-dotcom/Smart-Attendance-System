import { type Express, Router } from 'express';
import type { AppConfig } from '@/config/env.js';
import { createHealthRouter, type DatabaseReadinessResult } from '@/routes/health.routes.js';

export interface RouteDependencies {
  config: AppConfig;
  checkDatabaseReadiness?: () => Promise<DatabaseReadinessResult>;
}

/**
 * Central route registration entry point.
 * Mounts foundation health endpoints and prepares the versioned API router for future modules.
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

  // Future business module routers will be registered here individually, e.g.:
  // apiRouter.use('/auth', authRouter);
  // apiRouter.use('/institutions', institutionsRouter);
  // apiRouter.use('/academic-periods', academicPeriodsRouter);
  // apiRouter.use('/classes', classesRouter);
  // apiRouter.use('/subjects', subjectsRouter);
  // apiRouter.use('/faculty', facultyRouter);
  // apiRouter.use('/students', studentsRouter);
  // apiRouter.use('/attendance', attendanceRouter);
  // apiRouter.use('/reports', reportsRouter);
  // apiRouter.use('/audit', auditRouter);

  app.use(deps.config.apiPrefix, apiRouter);
}
