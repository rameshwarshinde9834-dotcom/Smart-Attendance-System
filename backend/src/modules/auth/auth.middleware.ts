import { timingSafeEqual } from 'node:crypto';
import type { Request, RequestHandler, Response } from 'express';
import { asyncHandler } from '@/common/asyncHandler.js';
import { ForbiddenError, TooManyRequestsError, UnauthorizedError } from '@/common/errors.js';
import type { TenantContext } from '@/common/tenantContext.js';
import type { AppConfig } from '@/config/env.js';
import { auditService } from '@/modules/audit/audit.service.js';
import { authRepository } from '@/modules/auth/auth.repository.js';
import type { MembershipRole, TenantMembershipDocument } from '@/modules/auth/membership.model.js';
import type { SessionDocument } from '@/modules/auth/session.model.js';
import type { UserDocument } from '@/modules/auth/user.model.js';
import type { TenantDocument } from '@/modules/tenant/tenant.model.js';
import { tenantRepository } from '@/modules/tenant/tenant.repository.js';

export interface AuthRequestContext {
  user: UserDocument;
  membership: TenantMembershipDocument;
  tenant: TenantDocument;
  session: SessionDocument;
  tenantContext: TenantContext;
  authViaBearer: boolean;
}

declare module 'express-serve-static-core' {
  interface Request {
    auth?: AuthRequestContext;
  }
}

export function clearAuthCookies(res: Response, config: AppConfig): void {
  res.clearCookie(config.auth.cookieName, {
    httpOnly: true,
    sameSite: config.auth.cookieSameSite,
    secure: config.auth.cookieSecure,
    path: '/',
  });
  res.clearCookie(config.auth.csrfCookieName, {
    httpOnly: false,
    sameSite: config.auth.cookieSameSite,
    secure: config.auth.cookieSecure,
    path: '/',
  });
}

export function setAuthCookies(
  res: Response,
  config: AppConfig,
  rawSessionToken: string,
  csrfToken: string,
  expiresAt: Date,
): void {
  res.cookie(config.auth.cookieName, rawSessionToken, {
    httpOnly: true,
    sameSite: config.auth.cookieSameSite,
    secure: config.auth.cookieSecure,
    expires: expiresAt,
    path: '/',
  });
  res.cookie(config.auth.csrfCookieName, csrfToken, {
    httpOnly: false,
    sameSite: config.auth.cookieSameSite,
    secure: config.auth.cookieSecure,
    expires: expiresAt,
    path: '/',
  });
}

function safeCompareTokens(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

function extractBearerToken(req: Request): string | undefined {
  const header = req.get('authorization');
  if (!header) return undefined;
  const [scheme, value] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !value?.trim()) {
    return undefined;
  }
  return value.trim();
}

/**
 * Verifies the server-managed session cookie (or Authorization Bearer fallback for
 * cross-origin deployments where browsers restrict third-party cookies), active
 * tenant/user/membership state, and configurable inactivity timeout.
 */
export function createRequireAuth(config: AppConfig): RequestHandler {
  return asyncHandler(async (req: Request, res: Response, next) => {
    const cookieSessionToken = req.cookies?.[config.auth.cookieName] as string | undefined;
    const bearerSessionToken = extractBearerToken(req);
    const rawToken =
      cookieSessionToken && typeof cookieSessionToken === 'string'
        ? cookieSessionToken
        : bearerSessionToken;
    const authViaBearer =
      (!cookieSessionToken || typeof cookieSessionToken !== 'string') &&
      Boolean(bearerSessionToken);

    if (!rawToken || typeof rawToken !== 'string') {
      throw new UnauthorizedError('Authentication required', {
        reason: 'MISSING_SESSION',
      });
    }

    const session = await authRepository.findSessionByRawToken(rawToken);
    if (!session || session.revokedAt !== null || session.expiresAt.getTime() <= Date.now()) {
      clearAuthCookies(res, config);
      throw new UnauthorizedError('Session is invalid or has expired', {
        reason: 'SESSION_EXPIRED',
      });
    }

    const tenant = await tenantRepository.findByTenantId(session.tenantId);
    if (!tenant || tenant.status !== 'Active') {
      await authRepository.revokeSessionById(session._id, 'Tenant inactive');
      clearAuthCookies(res, config);
      throw new UnauthorizedError('Institution workspace is unavailable', {
        reason: 'TENANT_INACTIVE',
      });
    }

    const tenantContext: TenantContext = {
      tenantId: tenant.tenantId,
      actorId: session.userId.toString(),
    };

    const [user, membership] = await Promise.all([
      authRepository.findUserById(session.userId),
      authRepository.findMembershipForUser(tenantContext, session.userId),
    ]);

    if (!user || user.status !== 'Active' || !membership || membership.status !== 'Active') {
      await authRepository.revokeSessionById(session._id, 'Account or membership inactive');
      clearAuthCookies(res, config);
      throw new UnauthorizedError('Account or membership is no longer active', {
        reason: 'ACCOUNT_INACTIVE',
      });
    }

    const inactivityMs = Math.max(1, tenant.config.inactivityTimeoutMinutes) * 60 * 1000;
    if (Date.now() - session.lastActivityAt.getTime() > inactivityMs) {
      await authRepository.revokeSessionById(session._id, 'Inactivity timeout');
      clearAuthCookies(res, config);

      const correlationId =
        typeof res.locals.requestId === 'string' ? res.locals.requestId : 'session-timeout';
      await auditService.recordEvent({
        tenantId: tenant.tenantId,
        actorId: user._id.toString(),
        actorName: user.name,
        actorRole: membership.role === 'admin' ? 'College Admin' : 'Faculty',
        action: 'Auth Sign-Out',
        entityType: 'Session',
        entityId: session._id.toString(),
        beforeSummary: 'Active Session',
        afterSummary: 'Expired due to inactivity',
        reason: `Exceeded ${tenant.config.inactivityTimeoutMinutes} minute inactivity policy`,
        correlationId,
        outcome: 'failure',
      });

      throw new UnauthorizedError('Session expired due to inactivity', {
        reason: 'SESSION_EXPIRED',
      });
    }

    await authRepository.touchSessionActivity(session._id);

    req.auth = {
      user,
      membership,
      tenant,
      session,
      tenantContext,
      authViaBearer,
    };

    next();
  });
}

/**
 * Verifies CSRF token header against the authenticated session's CSRF secret
 * and double-submit cookie on state-changing requests.
 */
export function createRequireCsrf(config: AppConfig): RequestHandler {
  return (req, _res, next) => {
    const method = req.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      next();
      return;
    }

    const auth = req.auth;
    if (!auth) {
      next(new UnauthorizedError('Authentication required'));
      return;
    }

    const headerToken = req.get('x-csrf-token');
    const cookieToken = req.cookies?.[config.auth.csrfCookieName] as string | undefined;

    if (auth.authViaBearer) {
      if (!headerToken || !safeCompareTokens(headerToken, auth.session.csrfToken)) {
        next(new ForbiddenError('Invalid or missing CSRF token'));
        return;
      }
      next();
      return;
    }

    if (
      !headerToken ||
      !cookieToken ||
      !safeCompareTokens(headerToken, auth.session.csrfToken) ||
      !safeCompareTokens(cookieToken, auth.session.csrfToken)
    ) {
      next(new ForbiddenError('Invalid or missing CSRF token'));
      return;
    }

    next();
  };
}

/**
 * Enforces server-side RBAC on protected endpoints.
 */
export function requireRole(...allowedRoles: MembershipRole[]): RequestHandler {
  return (req, _res, next) => {
    const auth = req.auth;
    if (!auth) {
      next(new UnauthorizedError('Authentication required'));
      return;
    }

    if (!allowedRoles.includes(auth.membership.role)) {
      next(new ForbiddenError('You do not have permission to perform this action'));
      return;
    }

    next();
  };
}

interface RateBucket {
  count: number;
  resetAt: number;
}

export interface LoginRateLimiter {
  middleware: RequestHandler;
  reset: () => void;
}

/**
 * IP-based request throttling guard for authentication endpoints.
 */
export function createLoginRateLimiter(options?: {
  windowMs?: number;
  maxRequests?: number;
}): LoginRateLimiter {
  const windowMs = options?.windowMs ?? 60_000;
  const maxRequests = options?.maxRequests ?? 25;
  const buckets = new Map<string, RateBucket>();

  const middleware: RequestHandler = (req, _res, next) => {
    const key = req.ip || 'unknown';
    const now = Date.now();
    const bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    bucket.count += 1;
    if (bucket.count > maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      next(
        new TooManyRequestsError(
          `Too many authentication requests. Please retry in ${retryAfterSeconds}s.`,
          retryAfterSeconds,
        ),
      );
      return;
    }

    next();
  };

  return {
    middleware,
    reset: () => buckets.clear(),
  };
}
