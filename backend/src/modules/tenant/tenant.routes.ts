import { Router } from 'express';
import type { AppConfig } from '@/config/env.js';
import {
  createRequireAuth,
  createRequireCsrf,
  requireRole,
} from '@/modules/auth/auth.middleware.js';
import { tenantController } from '@/modules/tenant/tenant.controller.js';

export function createTenantRouter(config: AppConfig): Router {
  const router = Router();
  const requireAuth = createRequireAuth(config);
  const requireCsrf = createRequireCsrf(config);

  router.get('/public', tenantController.getPublicInfo);
  router.get('/current', requireAuth, tenantController.getCurrent);
  router.patch(
    '/current/config',
    requireAuth,
    requireCsrf,
    requireRole('admin'),
    tenantController.updateConfig,
  );

  return router;
}
