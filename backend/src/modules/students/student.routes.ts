import { Router } from 'express';
import type { AppConfig } from '@/config/env.js';
import {
  createRequireAuth,
  createRequireCsrf,
  requireRole,
} from '@/modules/auth/auth.middleware.js';
import { studentController } from '@/modules/students/student.controller.js';

export function createStudentRouter(config: AppConfig): Router {
  const router = Router();
  const requireAuth = createRequireAuth(config);
  const requireCsrf = createRequireCsrf(config);

  // Role-scoped read endpoint (Admin: all tenant students; Faculty: only active students in assigned classes)
  router.get('/', requireAuth, studentController.listStudents);

  // Admin-only roster mutations (FR-STU-01..04, FR-AUTH-02)
  router.post('/', requireAuth, requireCsrf, requireRole('admin'), studentController.createStudent);
  router.patch(
    '/:id',
    requireAuth,
    requireCsrf,
    requireRole('admin'),
    studentController.updateStudent,
  );
  router.post(
    '/import/preview',
    requireAuth,
    requireCsrf,
    requireRole('admin'),
    studentController.previewCsv,
  );
  router.post(
    '/import',
    requireAuth,
    requireCsrf,
    requireRole('admin'),
    studentController.importStudents,
  );

  return router;
}
