import {
  BadRequestError,
  ConflictError,
  NotFoundError,
  TooManyRequestsError,
  UnauthorizedError,
} from '@/common/errors.js';
import type { TenantContext } from '@/common/tenantContext.js';
import type { AppConfig } from '@/config/env.js';
import { auditService } from '@/modules/audit/audit.service.js';
import { authRepository } from '@/modules/auth/auth.repository.js';
import type {
  LoginDto,
  RecoveryConfirmDto,
  RecoveryRequestDto,
  UpdateMembershipDto,
} from '@/modules/auth/auth.schema.js';
import type { AuthRequestContext } from '@/modules/auth/auth.middleware.js';
import type { MembershipRole, MembershipStatus } from '@/modules/auth/membership.model.js';
import { hashPassword, verifyPassword } from '@/modules/auth/password.js';
import { tenantRepository } from '@/modules/tenant/tenant.repository.js';
import { toTenantConfigView, type TenantConfigView } from '@/modules/tenant/tenant.service.js';

export interface AuthenticatedUserView {
  id: string;
  name: string;
  email: string;
  role: MembershipRole;
  title: string;
  department?: string;
  avatarUrl: string;
  facultyId?: string;
  employeeId?: string;
}

export interface SessionResponsePayload {
  user: AuthenticatedUserView;
  tenant: TenantConfigView;
  csrfToken: string;
}

export interface MembershipListItem {
  userId: string;
  name: string;
  email: string;
  userStatus: string;
  role: MembershipRole;
  membershipStatus: MembershipStatus;
  employeeId?: string;
  title: string;
  department?: string;
  facultyId?: string;
  lastLoginAt: string | null;
}

const GENERIC_AUTH_ERROR =
  'Invalid credentials or inactive account. Please verify your details or contact administration.';

function buildUserView(params: {
  id: string;
  name: string;
  email: string;
  avatarUrl: string;
  role: MembershipRole;
  title: string;
  department?: string;
  facultyId?: string;
  employeeId?: string;
}): AuthenticatedUserView {
  return {
    id: params.id,
    name: params.name,
    email: params.email,
    role: params.role,
    title: params.title,
    ...(params.department ? { department: params.department } : {}),
    avatarUrl: params.avatarUrl,
    ...(params.facultyId ? { facultyId: params.facultyId } : {}),
    ...(params.employeeId ? { employeeId: params.employeeId } : {}),
  };
}

export const authService = {
  async login(
    input: LoginDto,
    config: AppConfig,
    meta: { correlationId: string; userAgent?: string; ipAddress?: string },
  ): Promise<{
    payload: SessionResponsePayload;
    rawSessionToken: string;
    expiresAt: Date;
  }> {
    const tenant = input.tenantId
      ? await tenantRepository.findByTenantId(input.tenantId)
      : await tenantRepository.findFirstActive();

    if (!tenant || tenant.status !== 'Active') {
      throw new UnauthorizedError(GENERIC_AUTH_ERROR);
    }

    const tenantCtx: TenantContext = { tenantId: tenant.tenantId };
    const cleanIdentifier = input.identifier.trim();

    let user = cleanIdentifier.includes('@')
      ? await authRepository.findUserByEmailWithPassword(cleanIdentifier)
      : null;
    let membership = user ? await authRepository.findMembershipForUser(tenantCtx, user._id) : null;

    if (!user) {
      membership = await authRepository.findMembershipByEmployeeId(tenantCtx, cleanIdentifier);
      if (membership) {
        user = await authRepository.findUserByIdWithPassword(membership.userId);
      }
    }

    if (!user) {
      await auditService.recordEvent({
        tenantId: tenant.tenantId,
        actorId: null,
        actorName: cleanIdentifier,
        actorRole: 'Unauthenticated',
        action: 'Auth Sign-In',
        entityType: 'Auth',
        entityId: cleanIdentifier,
        beforeSummary: 'Signed Out',
        afterSummary: 'Sign-In Rejected',
        reason: 'Unknown account identifier',
        correlationId: meta.correlationId,
        outcome: 'failure',
      });
      throw new UnauthorizedError(GENERIC_AUTH_ERROR);
    }

    if (user.lockoutUntil && user.lockoutUntil.getTime() > Date.now()) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((user.lockoutUntil.getTime() - Date.now()) / 1000),
      );
      throw new TooManyRequestsError(
        `Repeated failed sign-in attempts detected. Please wait ${retryAfterSeconds}s or use credential recovery.`,
        retryAfterSeconds,
      );
    }

    const passwordMatches = await verifyPassword(input.password, user.passwordHash);
    if (!passwordMatches) {
      const failure = await authRepository.recordFailedLoginAttempt(
        user._id,
        config.auth.maxFailedAttempts,
        config.auth.lockoutSeconds,
      );

      if (failure.lockoutUntil) {
        await auditService.recordEvent({
          tenantId: tenant.tenantId,
          actorId: user._id.toString(),
          actorName: user.name,
          actorRole: membership?.role === 'admin' ? 'College Admin' : 'Faculty',
          action: 'Auth Throttled',
          entityType: 'User',
          entityId: user._id.toString(),
          beforeSummary: `${config.auth.maxFailedAttempts - 1} Failed Attempts`,
          afterSummary: `${config.auth.lockoutSeconds}s Temporary Lockout`,
          reason: 'Repeated invalid sign-in attempts throttled',
          correlationId: meta.correlationId,
          outcome: 'denied',
        });

        throw new TooManyRequestsError(
          `Repeated failed attempts detected. Sign-in temporarily paused for ${config.auth.lockoutSeconds} seconds.`,
          config.auth.lockoutSeconds,
        );
      }

      await auditService.recordEvent({
        tenantId: tenant.tenantId,
        actorId: user._id.toString(),
        actorName: user.name,
        actorRole: membership?.role === 'admin' ? 'College Admin' : 'Faculty',
        action: 'Auth Sign-In',
        entityType: 'User',
        entityId: user._id.toString(),
        beforeSummary: 'Signed Out',
        afterSummary: 'Invalid Credentials',
        reason: `Failed password check (attempt ${failure.failedLoginAttempts} of ${config.auth.maxFailedAttempts})`,
        correlationId: meta.correlationId,
        outcome: 'failure',
      });

      throw new UnauthorizedError(GENERIC_AUTH_ERROR, {
        failedAttempts: failure.failedLoginAttempts,
        maxAttempts: config.auth.maxFailedAttempts,
      });
    }

    if (user.status !== 'Active' || !membership || membership.status !== 'Active') {
      await auditService.recordEvent({
        tenantId: tenant.tenantId,
        actorId: user._id.toString(),
        actorName: user.name,
        actorRole: membership?.role === 'admin' ? 'College Admin' : 'Faculty (Inactive)',
        action: 'Auth Throttled',
        entityType: 'TenantMembership',
        entityId: user._id.toString(),
        beforeSummary: membership?.status ?? user.status,
        afterSummary: 'Sign-In Denied',
        reason: 'Inactive user or tenant membership attempted sign-in',
        correlationId: meta.correlationId,
        outcome: 'denied',
      });
      throw new UnauthorizedError(GENERIC_AUTH_ERROR);
    }

    await authRepository.resetLoginFailuresAndTouchLastLogin(user._id);

    const ttlHours = input.rememberDevice
      ? config.auth.rememberTtlHours
      : config.auth.sessionTtlHours;
    const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000);

    const { rawToken, session } = await authRepository.createSession({
      userId: user._id,
      tenantId: tenant.tenantId,
      role: membership.role,
      rememberDevice: input.rememberDevice,
      expiresAt,
      userAgent: meta.userAgent,
      ipAddress: meta.ipAddress,
    });

    await auditService.recordEvent({
      tenantId: tenant.tenantId,
      actorId: user._id.toString(),
      actorName: user.name,
      actorRole: membership.role === 'admin' ? 'College Admin' : 'Faculty',
      action: 'Auth Sign-In',
      entityType: 'Session',
      entityId: session._id.toString(),
      beforeSummary: 'Signed Out',
      afterSummary: 'Active Session',
      reason: 'Authenticated via institutional portal',
      correlationId: meta.correlationId,
      outcome: 'success',
    });

    return {
      rawSessionToken: rawToken,
      expiresAt,
      payload: {
        user: buildUserView({
          id: user._id.toString(),
          name: user.name,
          email: user.email,
          avatarUrl: user.avatarUrl,
          role: membership.role,
          title: membership.title,
          department: membership.department ?? undefined,
          facultyId: membership.facultyId ?? undefined,
          employeeId: membership.employeeId ?? undefined,
        }),
        tenant: toTenantConfigView(tenant),
        csrfToken: session.csrfToken,
      },
    };
  },

  getSessionContext(auth: AuthRequestContext): SessionResponsePayload {
    return {
      user: buildUserView({
        id: auth.user._id.toString(),
        name: auth.user.name,
        email: auth.user.email,
        avatarUrl: auth.user.avatarUrl,
        role: auth.membership.role,
        title: auth.membership.title,
        department: auth.membership.department ?? undefined,
        facultyId: auth.membership.facultyId ?? undefined,
        employeeId: auth.membership.employeeId ?? undefined,
      }),
      tenant: toTenantConfigView(auth.tenant),
      csrfToken: auth.session.csrfToken,
    };
  },

  async logout(
    auth: AuthRequestContext,
    correlationId: string,
    reason = 'User signed out',
  ): Promise<void> {
    await authRepository.revokeSessionById(auth.session._id, reason);

    await auditService.recordEvent({
      tenantId: auth.tenant.tenantId,
      actorId: auth.user._id.toString(),
      actorName: auth.user.name,
      actorRole: auth.membership.role === 'admin' ? 'College Admin' : 'Faculty',
      action: 'Auth Sign-Out',
      entityType: 'Session',
      entityId: auth.session._id.toString(),
      beforeSummary: 'Active Session',
      afterSummary: 'Session Invalidated',
      reason,
      correlationId,
      outcome: 'success',
    });
  },

  async requestCredentialRecovery(
    input: RecoveryRequestDto,
    config: AppConfig,
    correlationId: string,
  ): Promise<{ message: string }> {
    const cleanEmail = input.email.trim().toLowerCase();
    const tenant = input.tenantId
      ? await tenantRepository.findByTenantId(input.tenantId)
      : await tenantRepository.findFirstActive();

    const genericMessage =
      'If an active institutional account matches that email, a time-limited recovery request has been logged for verification.';

    if (!tenant || tenant.status !== 'Active') {
      return { message: genericMessage };
    }

    const user = await authRepository.findUserByEmailWithPassword(cleanEmail);
    const membership = user
      ? await authRepository.findMembershipForUser({ tenantId: tenant.tenantId }, user._id)
      : null;

    if (user && user.status === 'Active' && membership && membership.status === 'Active') {
      const expiresAt = new Date(Date.now() + config.auth.recoveryTtlMinutes * 60 * 1000);
      await authRepository.createRecoveryToken({
        userId: user._id,
        tenantId: tenant.tenantId,
        email: cleanEmail,
        expiresAt,
      });

      await auditService.recordEvent({
        tenantId: tenant.tenantId,
        actorId: user._id.toString(),
        actorName: user.name,
        actorRole: 'Recovery Flow',
        action: 'Auth Sign-In',
        entityType: 'CredentialRecovery',
        entityId: user._id.toString(),
        beforeSummary: 'Password Recovery Requested',
        afterSummary: 'Single-Use Verification Token Issued',
        reason: 'Controlled credential recovery initiated',
        correlationId,
        outcome: 'success',
      });
    } else {
      await auditService.recordEvent({
        tenantId: tenant.tenantId,
        actorId: null,
        actorName: cleanEmail,
        actorRole: 'Recovery Flow',
        action: 'Auth Sign-In',
        entityType: 'CredentialRecovery',
        entityId: cleanEmail,
        beforeSummary: 'Recovery Attempt',
        afterSummary: 'No Active Account Match',
        reason: 'Recovery requested for unrecognized or inactive email',
        correlationId,
        outcome: 'failure',
      });
    }

    return { message: genericMessage };
  },

  async confirmCredentialRecovery(
    input: RecoveryConfirmDto,
    correlationId: string,
  ): Promise<{ message: string }> {
    const consumed = await authRepository.consumeRecoveryToken(input.token);
    if (!consumed) {
      throw new BadRequestError('Recovery token is invalid, expired, or has already been used');
    }

    const user = await authRepository.findUserById(consumed.userId);
    if (!user || user.status !== 'Active') {
      throw new BadRequestError('Account is unavailable for password recovery');
    }

    const newHash = await hashPassword(input.newPassword);
    await authRepository.updateUserPasswordHash(user._id, newHash);
    await authRepository.revokeAllUserSessions(user._id, 'Credential recovery completed');

    await auditService.recordEvent({
      tenantId: consumed.tenantId,
      actorId: user._id.toString(),
      actorName: user.name,
      actorRole: 'Recovery Flow',
      action: 'Auth Sign-In',
      entityType: 'CredentialRecovery',
      entityId: user._id.toString(),
      beforeSummary: 'Previous Password',
      afterSummary: 'Password Updated & Active Sessions Revoked',
      reason: 'Controlled credential recovery completed',
      correlationId,
      outcome: 'success',
    });

    return { message: 'Credentials updated successfully. Please sign in with your new password.' };
  },

  async listMemberships(tenantCtx: TenantContext): Promise<MembershipListItem[]> {
    const docs = await authRepository.listMembershipsByTenant(tenantCtx);
    return docs.map((doc) => ({
      userId: doc.userId._id.toString(),
      name: doc.userId.name,
      email: doc.userId.email,
      userStatus: doc.userId.status,
      role: doc.role,
      membershipStatus: doc.status,
      ...(doc.employeeId ? { employeeId: doc.employeeId } : {}),
      title: doc.title,
      ...(doc.department ? { department: doc.department } : {}),
      ...(doc.facultyId ? { facultyId: doc.facultyId } : {}),
      lastLoginAt: doc.userId.lastLoginAt ? doc.userId.lastLoginAt.toISOString() : null,
    }));
  },

  async updateMembership(
    tenantCtx: TenantContext,
    targetUserId: string,
    patch: UpdateMembershipDto,
    actor: { id: string; name: string; role: string },
    correlationId: string,
  ): Promise<MembershipListItem> {
    const existing = await authRepository.findMembershipForUser(tenantCtx, targetUserId);
    if (!existing) {
      throw new NotFoundError('Tenant membership not found');
    }

    const targetUser = await authRepository.findUserById(targetUserId);
    if (!targetUser) {
      throw new NotFoundError('User account not found');
    }

    const removingAdminPrivilege =
      existing.role === 'admin' &&
      existing.status === 'Active' &&
      ((patch.role !== undefined && patch.role !== 'admin') ||
        (patch.status !== undefined && patch.status !== 'Active'));

    if (removingAdminPrivilege) {
      const activeAdmins = await authRepository.countActiveAdmins(tenantCtx);
      if (activeAdmins <= 1) {
        throw new ConflictError(
          'Cannot deactivate or demote the last active administrator in this institution',
        );
      }
    }

    const updated = await authRepository.updateMembership(tenantCtx, targetUserId, {
      ...(patch.role !== undefined ? { role: patch.role } : {}),
      ...(patch.status !== undefined ? { status: patch.status } : {}),
    });

    if (!updated) {
      throw new NotFoundError('Tenant membership not found');
    }

    // Revoke existing sessions whenever role or status changes (Architecture Sec 4)
    if (
      (patch.role !== undefined && patch.role !== existing.role) ||
      (patch.status !== undefined && patch.status !== existing.status)
    ) {
      await authRepository.revokeAllUserSessionsInTenant(
        tenantCtx,
        targetUserId,
        'Membership role or status changed',
      );
    }

    await auditService.recordEvent({
      tenantId: tenantCtx.tenantId,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role === 'admin' ? 'College Admin' : actor.role,
      action:
        updated.status === 'Deactivated'
          ? 'Faculty Deactivated'
          : updated.status === 'Active' && existing.status !== 'Active'
            ? 'Faculty Reactivated'
            : 'Faculty Updated',
      entityType: 'TenantMembership',
      entityId: targetUserId,
      beforeSummary: `Role ${existing.role} · Status ${existing.status}`,
      afterSummary: `Role ${updated.role} · Status ${updated.status}`,
      reason: patch.reason,
      correlationId,
      outcome: 'success',
    });

    return {
      userId: targetUser._id.toString(),
      name: targetUser.name,
      email: targetUser.email,
      userStatus: targetUser.status,
      role: updated.role,
      membershipStatus: updated.status,
      ...(updated.employeeId ? { employeeId: updated.employeeId } : {}),
      title: updated.title,
      ...(updated.department ? { department: updated.department } : {}),
      ...(updated.facultyId ? { facultyId: updated.facultyId } : {}),
      lastLoginAt: targetUser.lastLoginAt ? targetUser.lastLoginAt.toISOString() : null,
    };
  },
};
