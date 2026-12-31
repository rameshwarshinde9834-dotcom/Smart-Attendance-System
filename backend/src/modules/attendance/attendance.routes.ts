import { Router } from 'express';
import type { AppConfig } from '@/config/env.js';
import { attendanceController } from '@/modules/attendance/attendance.controller.js';
import { createRequireAuth, createRequireCsrf } from '@/modules/auth/auth.middleware.js';

export function createAttendanceRouter(config: AppConfig): Router {
  const router = Router();
  const requireAuth = createRequireAuth(config);
  const requireCsrf = createRequireCsrf(config);

  router.get('/sessions', requireAuth, attendanceController.listSessions);
  router.get(
    '/sessions/by-idempotency/:key',
    requireAuth,
    attendanceController.getByIdempotencyKey,
  );
  router.get('/sessions/:id', requireAuth, attendanceController.getSessionById);

  router.post('/sessions', requireAuth, requireCsrf, attendanceController.submitSession);
  router.patch(
    '/sessions/:id/correct',
    requireAuth,
    requireCsrf,
    attendanceController.correctOutcome,
  );
  router.delete('/sessions/:id', requireAuth, requireCsrf, attendanceController.deleteSession);

  return router;
}
