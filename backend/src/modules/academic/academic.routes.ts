import { Router } from 'express';
import type { AppConfig } from '@/config/env.js';
import { academicController } from '@/modules/academic/academic.controller.js';
import {
  createRequireAuth,
  createRequireCsrf,
  requireRole,
} from '@/modules/auth/auth.middleware.js';

export function createAcademicRouter(config: AppConfig): Router {
  const router = Router();
  const requireAuth = createRequireAuth(config);
  const requireCsrf = createRequireCsrf(config);

  // Authenticated tenant members can read academic structure
  router.get('/setup', requireAuth, academicController.getSetupOverview);
  router.get('/periods', requireAuth, academicController.listPeriods);
  router.get('/classes', requireAuth, academicController.listClasses);
  router.get('/subjects', requireAuth, academicController.listSubjects);

  // Admin-only academic setup mutations (FR-SET-01..05, FR-AUTH-02)
  router.post(
    '/periods',
    requireAuth,
    requireCsrf,
    requireRole('admin'),
    academicController.createPeriod,
  );
  router.patch(
    '/periods/:id/status',
    requireAuth,
    requireCsrf,
    requireRole('admin'),
    academicController.updatePeriodStatus,
  );

  router.post(
    '/classes',
    requireAuth,
    requireCsrf,
    requireRole('admin'),
    academicController.createClass,
  );
  router.patch(
    '/classes/:id',
    requireAuth,
    requireCsrf,
    requireRole('admin'),
    academicController.updateClass,
  );

  router.post(
    '/subjects',
    requireAuth,
    requireCsrf,
    requireRole('admin'),
    academicController.createSubject,
  );
  router.patch(
    '/subjects/:id',
    requireAuth,
    requireCsrf,
    requireRole('admin'),
    academicController.updateSubject,
  );

  return router;
}
