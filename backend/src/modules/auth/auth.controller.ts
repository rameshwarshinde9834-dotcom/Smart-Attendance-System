import type { Request, Response } from 'express';
import { asyncHandler } from '@/common/asyncHandler.js';
import { BadRequestError, UnauthorizedError } from '@/common/errors.js';
import { sendSuccess } from '@/common/httpResponse.js';
import type { AppConfig } from '@/config/env.js';
import { auditService } from '@/modules/audit/audit.service.js';
import { clearAuthCookies, setAuthCookies } from '@/modules/auth/auth.middleware.js';
import {
  loginSchema,
  recoveryConfirmSchema,
  recoveryRequestSchema,
  updateMembershipSchema,
} from '@/modules/auth/auth.schema.js';
import { authService } from '@/modules/auth/auth.service.js';

function getRequestId(res: Response): string {
  return typeof res.locals.requestId === 'string' ? res.locals.requestId : 'req-unknown';
}

export function createAuthController(config: AppConfig) {
  return {
    login: asyncHandler(async (req: Request, res: Response) => {
      const dto = loginSchema.parse(req.body);
      const { payload, rawSessionToken, expiresAt } = await authService.login(dto, config, {
        correlationId: getRequestId(res),
        userAgent: req.get('user-agent') ?? '',
        ipAddress: req.ip ?? '',
      });

      setAuthCookies(res, config, rawSessionToken, payload.csrfToken, expiresAt);
      sendSuccess(res, { ...payload, sessionToken: rawSessionToken });
    }),

    me: asyncHandler(async (req: Request, res: Response) => {
      if (!req.auth) {
        throw new UnauthorizedError('Authentication required');
      }
      sendSuccess(res, authService.getSessionContext(req.auth));
    }),

    logout: asyncHandler(async (req: Request, res: Response) => {
      if (!req.auth) {
        throw new UnauthorizedError('Authentication required');
      }
      await authService.logout(req.auth, getRequestId(res), 'User signed out');
      clearAuthCookies(res, config);
      sendSuccess(res, { loggedOut: true });
    }),

    expireSelf: asyncHandler(async (req: Request, res: Response) => {
      if (!req.auth) {
        throw new UnauthorizedError('Authentication required');
      }
      await authService.logout(req.auth, getRequestId(res), 'Session expired');
      clearAuthCookies(res, config);
      sendSuccess(res, { expired: true });
    }),

    requestRecovery: asyncHandler(async (req: Request, res: Response) => {
      const dto = recoveryRequestSchema.parse(req.body);
      const result = await authService.requestCredentialRecovery(dto, config, getRequestId(res));
      sendSuccess(res, result);
    }),

    confirmRecovery: asyncHandler(async (req: Request, res: Response) => {
      const dto = recoveryConfirmSchema.parse(req.body);
      const result = await authService.confirmCredentialRecovery(dto, getRequestId(res));
      sendSuccess(res, result);
    }),

    listMemberships: asyncHandler(async (req: Request, res: Response) => {
      if (!req.auth) {
        throw new UnauthorizedError('Authentication required');
      }
      const memberships = await authService.listMemberships(req.auth.tenantContext);
      sendSuccess(res, { memberships });
    }),

    updateMembership: asyncHandler(async (req: Request, res: Response) => {
      if (!req.auth) {
        throw new UnauthorizedError('Authentication required');
      }
      const userId = req.params.userId;
      if (!userId || !/^[a-f\d]{24}$/i.test(userId)) {
        throw new BadRequestError('Valid target userId is required');
      }
      const dto = updateMembershipSchema.parse(req.body);
      const updated = await authService.updateMembership(
        req.auth.tenantContext,
        userId,
        dto,
        {
          id: req.auth.user._id.toString(),
          name: req.auth.user.name,
          role: req.auth.membership.role,
        },
        getRequestId(res),
      );
      sendSuccess(res, { membership: updated });
    }),

    listAuditEvents: asyncHandler(async (req: Request, res: Response) => {
      if (!req.auth) {
        throw new UnauthorizedError('Authentication required');
      }
      const limitParam = req.query.limit ? Number(req.query.limit) : undefined;
      const events = await auditService.listEvents(req.auth.tenantContext, {
        limit: Number.isFinite(limitParam) ? limitParam : 50,
      });
      sendSuccess(res, { events });
    }),
  };
}
