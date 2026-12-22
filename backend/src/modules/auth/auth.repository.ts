import { createHash, randomBytes } from 'node:crypto';
import type mongoose from 'mongoose';
import type { TenantContext } from '@/common/tenantContext.js';
import { requireTenantContext, scopeFilterByTenant } from '@/common/tenantContext.js';
import {
  type MembershipRole,
  type MembershipStatus,
  TenantMembershipModel,
  type TenantMembershipDocument,
} from '@/modules/auth/membership.model.js';
import {
  RecoveryTokenModel,
  type RecoveryTokenDocument,
} from '@/modules/auth/recoveryToken.model.js';
import { SessionModel, type SessionDocument } from '@/modules/auth/session.model.js';
import { UserModel, type UserDocument } from '@/modules/auth/user.model.js';

export type PopulatedMembership = Omit<TenantMembershipDocument, 'userId'> & {
  userId: UserDocument;
};

export function hashOpaqueToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function generateOpaqueToken(byteLength = 32): string {
  return randomBytes(byteLength).toString('hex');
}

export const authRepository = {
  async findUserByEmailWithPassword(email: string): Promise<UserDocument | null> {
    return UserModel.findOne({ email: email.trim().toLowerCase() }).select('+passwordHash').exec();
  },

  async findUserById(userId: mongoose.Types.ObjectId | string): Promise<UserDocument | null> {
    return UserModel.findById(userId).exec();
  },

  async findUserByIdWithPassword(
    userId: mongoose.Types.ObjectId | string,
  ): Promise<UserDocument | null> {
    return UserModel.findById(userId).select('+passwordHash').exec();
  },

  async findMembershipByEmployeeId(
    tenantCtx: TenantContext,
    employeeId: string,
  ): Promise<TenantMembershipDocument | null> {
    const filter = scopeFilterByTenant(tenantCtx, {
      employeeId: employeeId.trim().toUpperCase(),
    });
    return TenantMembershipModel.findOne(filter).exec();
  },

  async findMembershipForUser(
    tenantCtx: TenantContext,
    userId: mongoose.Types.ObjectId | string,
  ): Promise<TenantMembershipDocument | null> {
    const filter = scopeFilterByTenant(tenantCtx, { userId });
    return TenantMembershipModel.findOne(filter).exec();
  },

  async findAnyMembershipForUser(
    userId: mongoose.Types.ObjectId | string,
  ): Promise<TenantMembershipDocument | null> {
    return TenantMembershipModel.findOne({ userId, status: 'Active' })
      .sort({ createdAt: 1 })
      .exec();
  },

  async listMembershipsByTenant(tenantCtx: TenantContext): Promise<PopulatedMembership[]> {
    const filter = scopeFilterByTenant(tenantCtx, {});
    return TenantMembershipModel.find(filter)
      .populate<{ userId: UserDocument }>('userId')
      .sort({ createdAt: 1 })
      .exec() as Promise<PopulatedMembership[]>;
  },

  async countActiveAdmins(tenantCtx: TenantContext): Promise<number> {
    const filter = scopeFilterByTenant(tenantCtx, {
      role: 'admin',
      status: 'Active',
    });
    return TenantMembershipModel.countDocuments(filter).exec();
  },

  async updateMembership(
    tenantCtx: TenantContext,
    userId: string,
    patch: { role?: MembershipRole; status?: MembershipStatus },
  ): Promise<TenantMembershipDocument | null> {
    const filter = scopeFilterByTenant(tenantCtx, { userId });
    return TenantMembershipModel.findOneAndUpdate(
      filter,
      { $set: patch },
      { new: true, runValidators: true },
    ).exec();
  },

  async recordFailedLoginAttempt(
    userId: mongoose.Types.ObjectId,
    maxAttempts: number,
    lockoutSeconds: number,
  ): Promise<{ failedLoginAttempts: number; lockoutUntil: Date | null }> {
    const user = await UserModel.findById(userId).exec();
    if (!user) {
      return { failedLoginAttempts: 0, lockoutUntil: null };
    }

    const nextAttempts = user.failedLoginAttempts + 1;
    const shouldLock = nextAttempts >= maxAttempts;
    const lockoutUntil = shouldLock ? new Date(Date.now() + lockoutSeconds * 1000) : null;

    await UserModel.updateOne(
      { _id: userId },
      {
        $set: {
          failedLoginAttempts: shouldLock ? 0 : nextAttempts,
          lockoutUntil,
        },
      },
    ).exec();

    return { failedLoginAttempts: shouldLock ? maxAttempts : nextAttempts, lockoutUntil };
  },

  async resetLoginFailuresAndTouchLastLogin(userId: mongoose.Types.ObjectId): Promise<void> {
    await UserModel.updateOne(
      { _id: userId },
      {
        $set: {
          failedLoginAttempts: 0,
          lockoutUntil: null,
          lastLoginAt: new Date(),
        },
      },
    ).exec();
  },

  async updateUserPasswordHash(
    userId: mongoose.Types.ObjectId,
    passwordHash: string,
  ): Promise<void> {
    await UserModel.updateOne(
      { _id: userId },
      {
        $set: {
          passwordHash,
          failedLoginAttempts: 0,
          lockoutUntil: null,
        },
      },
    ).exec();
  },

  async createSession(input: {
    userId: mongoose.Types.ObjectId;
    tenantId: string;
    role: MembershipRole;
    rememberDevice: boolean;
    expiresAt: Date;
    userAgent?: string;
    ipAddress?: string;
  }): Promise<{ rawToken: string; session: SessionDocument }> {
    const rawToken = generateOpaqueToken(32);
    const sessionIdHash = hashOpaqueToken(rawToken);
    const csrfToken = generateOpaqueToken(24);

    const session = await SessionModel.create({
      sessionIdHash,
      csrfToken,
      userId: input.userId,
      tenantId: input.tenantId.trim().toUpperCase(),
      role: input.role,
      rememberDevice: input.rememberDevice,
      expiresAt: input.expiresAt,
      lastActivityAt: new Date(),
      userAgent: input.userAgent ?? '',
      ipAddress: input.ipAddress ?? '',
    });

    return { rawToken, session };
  },

  async findSessionByRawToken(rawToken: string): Promise<SessionDocument | null> {
    const sessionIdHash = hashOpaqueToken(rawToken);
    return SessionModel.findOne({ sessionIdHash }).exec();
  },

  async touchSessionActivity(sessionId: mongoose.Types.ObjectId): Promise<void> {
    await SessionModel.updateOne(
      { _id: sessionId },
      { $set: { lastActivityAt: new Date() } },
    ).exec();
  },

  async revokeSessionById(sessionId: mongoose.Types.ObjectId, reason: string): Promise<void> {
    await SessionModel.updateOne(
      { _id: sessionId, revokedAt: null },
      { $set: { revokedAt: new Date(), revokeReason: reason } },
    ).exec();
  },

  async revokeAllUserSessionsInTenant(
    tenantCtx: TenantContext,
    userId: mongoose.Types.ObjectId | string,
    reason: string,
  ): Promise<void> {
    const { tenantId } = requireTenantContext(tenantCtx);
    await SessionModel.updateMany(
      { tenantId, userId, revokedAt: null },
      { $set: { revokedAt: new Date(), revokeReason: reason } },
    ).exec();
  },

  async revokeAllUserSessions(
    userId: mongoose.Types.ObjectId | string,
    reason: string,
  ): Promise<void> {
    await SessionModel.updateMany(
      { userId, revokedAt: null },
      { $set: { revokedAt: new Date(), revokeReason: reason } },
    ).exec();
  },

  async createRecoveryToken(input: {
    userId: mongoose.Types.ObjectId;
    tenantId: string;
    email: string;
    expiresAt: Date;
  }): Promise<{ rawToken: string; record: RecoveryTokenDocument }> {
    const rawToken = generateOpaqueToken(32);
    const tokenHash = hashOpaqueToken(rawToken);

    const record = await RecoveryTokenModel.create({
      tokenHash,
      userId: input.userId,
      tenantId: input.tenantId.trim().toUpperCase(),
      email: input.email.trim().toLowerCase(),
      expiresAt: input.expiresAt,
    });

    return { rawToken, record };
  },

  async consumeRecoveryToken(rawToken: string): Promise<RecoveryTokenDocument | null> {
    const tokenHash = hashOpaqueToken(rawToken);
    return RecoveryTokenModel.findOneAndUpdate(
      {
        tokenHash,
        usedAt: null,
        expiresAt: { $gt: new Date() },
      },
      { $set: { usedAt: new Date() } },
      { new: true },
    ).exec();
  },
};
