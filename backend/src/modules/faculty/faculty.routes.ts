import { Router } from 'express';
import type { AppConfig } from '@/config/env.js';
import {
  createRequireAuth,
  createRequireCsrf,
  requireRole,
} from '@/modules/auth/auth.middleware.js';
import { facultyController } from '@/modules/faculty/faculty.controller.js';

export function createFacultyRouter(config: AppConfig): Router {
  const router = Router();
  const requireAuth = createRequireAuth(config);
  const requireCsrf = createRequireCsrf(config);

  // Role-scoped read endpoints (admin gets all; faculty gets only own profile & active assignments)
  router.get('/overview', requireAuth, facultyController.getOverview);
  router.get('/assignments', requireAuth, facultyController.listAssignments);

  // Admin-only faculty management & assignment mutations (FR-FAC-01..04, FR-SET-04, FR-AUTH-02)
  router.get('/', requireAuth, requireRole('admin'), facultyController.listFaculty);
  router.post('/', requireAuth, requireCsrf, requireRole('admin'), facultyController.createFaculty);
  router.post(
    '/import/preview',
    requireAuth,
    requireCsrf,
    requireRole('admin'),
    facultyController.previewCsv,
  );
  router.post(
    '/import',
    requireAuth,
    requireCsrf,
    requireRole('admin'),
    facultyController.importFaculty,
  );
  router.post(
    '/assignments',
    requireAuth,
    requireCsrf,
    requireRole('admin'),
    facultyController.createAssignment,
  );
  router.patch(
    '/assignments/:id/end',
    requireAuth,
    requireCsrf,
    requireRole('admin'),
    facultyController.endAssignment,
  );
  router.patch(
    '/:id/status',
    requireAuth,
    requireCsrf,
    requireRole('admin'),
    facultyController.updateFacultyStatus,
  );
  router.patch(
    '/:id',
    requireAuth,
    requireCsrf,
    requireRole('admin'),
    facultyController.updateFaculty,
  );

  return router;
}
