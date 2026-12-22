import { Router } from 'express';
import type { AppConfig } from '@/config/env.js';
import { createAuthController } from '@/modules/auth/auth.controller.js';
import {
  createLoginRateLimiter,
  createRequireAuth,
  createRequireCsrf,
  type LoginRateLimiter,
  requireRole,
} from '@/modules/auth/auth.middleware.js';

export interface AuthRouterOptions {
  config: AppConfig;
  loginRateLimiter?: LoginRateLimiter;
}

export function createAuthRouter(options: AuthRouterOptions): Router {
  const router = Router();
  const { config } = options;
  const controller = createAuthController(config);
  const requireAuth = createRequireAuth(config);
  const requireCsrf = createRequireCsrf(config);
  const rateLimiter = options.loginRateLimiter ?? createLoginRateLimiter();

  // Public authentication endpoints
  router.post('/login', rateLimiter.middleware, controller.login);
  router.post('/recovery/request', rateLimiter.middleware, controller.requestRecovery);
  router.post('/recovery/confirm', rateLimiter.middleware, controller.confirmRecovery);

  // Authenticated session endpoints
  router.get('/me', requireAuth, controller.me);
  router.post('/logout', requireAuth, requireCsrf, controller.logout);
  router.post('/session/expire-self', requireAuth, requireCsrf, controller.expireSelf);

  // Admin-only membership & security audit endpoints (FR-AUTH-02, FR-ADM-02, FR-ADM-03)
  router.get('/memberships', requireAuth, requireRole('admin'), controller.listMemberships);
  router.patch(
    '/memberships/:userId',
    requireAuth,
    requireCsrf,
    requireRole('admin'),
    controller.updateMembership,
  );
  router.get('/audit-events', requireAuth, requireRole('admin'), controller.listAuditEvents);

  return router;
}
