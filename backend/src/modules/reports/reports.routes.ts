import { Router } from 'express';
import type { AppConfig } from '@/config/env.js';
import {
  createRequireAuth,
  createRequireCsrf,
  requireRole,
} from '@/modules/auth/auth.middleware.js';
import { reportsController } from '@/modules/reports/reports.controller.js';

export function createReportsRouter(config: AppConfig): Router {
  const router = Router();
  const requireAuth = createRequireAuth(config);
  const requireCsrf = createRequireCsrf(config);

  router.get('/oversight', requireAuth, requireRole('admin'), reportsController.getOversight);
  router.get('/drilldown', requireAuth, requireRole('admin'), reportsController.getDrilldown);
  router.get('/attendance-marks', requireAuth, reportsController.getAttendanceAndMarks);
  router.get('/backup', requireAuth, requireRole('admin'), reportsController.exportBackup);
  router.post(
    '/restore',
    requireAuth,
    requireCsrf,
    requireRole('admin'),
    reportsController.restoreBackup,
  );
  router.post(
    '/export-log',
    requireAuth,
    requireCsrf,
    requireRole('admin'),
    reportsController.logExport,
  );

  return router;
}
