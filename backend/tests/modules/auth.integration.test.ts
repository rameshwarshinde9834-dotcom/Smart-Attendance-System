import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app.js';
import { createLogger } from '@/common/logger.js';
import { parseConfig } from '@/config/env.js';
import { connectDatabase, disconnectDatabase } from '@/database/connection.js';
import { runMigrations } from '@/database/migrate.js';
import { seedModule1Baseline } from '@/database/seed.js';
import { AuditEventModel } from '@/modules/audit/audit.model.js';
import { createLoginRateLimiter } from '@/modules/auth/auth.middleware.js';
import { authRepository } from '@/modules/auth/auth.repository.js';
import { TenantMembershipModel } from '@/modules/auth/membership.model.js';
import { hashPassword } from '@/modules/auth/password.js';
import { RecoveryTokenModel } from '@/modules/auth/recoveryToken.model.js';
import { SessionModel } from '@/modules/auth/session.model.js';
import { UserModel } from '@/modules/auth/user.model.js';
import { TenantModel } from '@/modules/tenant/tenant.model.js';
import { tenantRepository } from '@/modules/tenant/tenant.repository.js';

function getCookies(res: request.Response): string[] {
  const raw = res.headers['set-cookie'];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') return [raw];
  return [];
}

function extractCookieValue(cookies: string[], name: string): string {
  for (const cookieStr of cookies) {
    const [pair] = cookieStr.split(';');
    if (!pair) continue;
    const eqIndex = pair.indexOf('=');
    if (eqIndex === -1) continue;
    const k = pair.slice(0, eqIndex).trim();
    const v = pair.slice(eqIndex + 1).trim();
    if (k === name) return decodeURIComponent(v);
  }
  return '';
}

describe('Module 1: Authentication, Sessions, Tenant Config & RBAC Integration', () => {
  let mongoServer: MongoMemoryServer;
  let app: ReturnType<typeof createApp>;
  const rateLimiter = createLoginRateLimiter({ windowMs: 60_000, maxRequests: 100 });

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    const uri = mongoServer.getUri();
    const config = parseConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      MONGODB_URI: uri,
      AUTH_MAX_FAILED_ATTEMPTS: '5',
      AUTH_LOCKOUT_SECONDS: '30',
    });
    const logger = createLogger({
      level: 'silent',
      serviceName: config.appName,
      environment: config.nodeEnv,
    });

    await connectDatabase(config, logger);
    await runMigrations(mongoose.connection.db!);
    app = createApp({ config, logger, loginRateLimiter: rateLimiter });
  }, 60_000);

  afterAll(async () => {
    await disconnectDatabase();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  beforeEach(async () => {
    rateLimiter.reset();
    await Promise.all([
      TenantModel.deleteMany({}),
      UserModel.deleteMany({}),
      TenantMembershipModel.deleteMany({}),
      SessionModel.deleteMany({}),
      RecoveryTokenModel.deleteMany({}),
      AuditEventModel.deleteMany({}),
    ]);
    await seedModule1Baseline();
  });

  it('serves public institution metadata without authentication', async () => {
    const res = await request(app).get('/api/v1/tenants/public');
    expect(res.status).toBe(200);
    expect(res.body.data.institution).toMatchObject({
      tenantId: 'INST-UNIV-01',
      name: 'College Attendance Platform',
      campus: 'University Campus',
    });
  });

  it('authenticates admin and faculty (by email or employeeId), enforces HttpOnly cookie + CSRF, and restores /auth/me', async () => {
    const agent = request.agent(app);
    const loginRes = await agent.post('/api/v1/auth/login').send({
      identifier: 'prof.elena.vance@college.edu',
      password: 'campus2026',
    });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.user).toMatchObject({
      email: 'prof.elena.vance@college.edu',
      role: 'faculty',
      employeeId: 'FAC-101',
    });
    expect(loginRes.body.data.csrfToken).toBeTruthy();

    const setCookies = loginRes.headers['set-cookie'];
    expect(String(setCookies)).toContain('HttpOnly');

    const meRes = await agent.get('/api/v1/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe('prof.elena.vance@college.edu');

    // Employee ID login works too
    const empLoginRes = await request(app).post('/api/v1/auth/login').send({
      identifier: 'FAC-102',
      password: 'campus2026',
    });
    expect(empLoginRes.status).toBe(200);
    expect(empLoginRes.body.data.user.email).toBe('prof.marcus.chen@college.edu');
  });

  it('blocks empty credentials with 400 and returns generic 401 without user enumeration on invalid or deactivated accounts', async () => {
    const emptyRes = await request(app).post('/api/v1/auth/login').send({
      identifier: '',
      password: '',
    });
    expect(emptyRes.status).toBe(400);
    expect(emptyRes.body.error.code).toBe('VALIDATION_ERROR');

    const unknownRes = await request(app).post('/api/v1/auth/login').send({
      identifier: 'nobody@college.edu',
      password: 'wrongpassword',
    });
    const wrongPassRes = await request(app).post('/api/v1/auth/login').send({
      identifier: 'prof.elena.vance@college.edu',
      password: 'wrongpassword',
    });
    const deactivatedRes = await request(app).post('/api/v1/auth/login').send({
      identifier: 'prof.arjun.mehta@college.edu',
      password: 'campus2026',
    });

    expect(unknownRes.status).toBe(401);
    expect(wrongPassRes.status).toBe(401);
    expect(deactivatedRes.status).toBe(401);
    expect(unknownRes.body.error.message).toBe(wrongPassRes.body.error.message);
    expect(deactivatedRes.body.error.message).toBe(wrongPassRes.body.error.message);
  });

  it('throttles repeated failed sign-in attempts after 5 failures and blocks even valid password during lockout', async () => {
    for (let i = 1; i <= 4; i += 1) {
      const failRes = await request(app).post('/api/v1/auth/login').send({
        identifier: 'prof.elena.vance@college.edu',
        password: 'bad-password',
      });
      expect(failRes.status).toBe(401);
      expect(failRes.body.error.details.failedAttempts).toBe(i);
    }

    const fifthRes = await request(app).post('/api/v1/auth/login').send({
      identifier: 'prof.elena.vance@college.edu',
      password: 'bad-password',
    });
    expect(fifthRes.status).toBe(429);
    expect(fifthRes.body.error.code).toBe('TOO_MANY_REQUESTS');
    expect(fifthRes.headers['retry-after']).toBe('30');

    const blockedEvenIfCorrect = await request(app).post('/api/v1/auth/login').send({
      identifier: 'prof.elena.vance@college.edu',
      password: 'campus2026',
    });
    expect(blockedEvenIfCorrect.status).toBe(429);
  });

  it('enforces CSRF on state-changing requests and invalidates session completely on sign-out', async () => {
    const loginRes = await request(app).post('/api/v1/auth/login').send({
      identifier: 'admin.james.thornton@college.edu',
      password: 'admin2026',
    });
    const cookies = getCookies(loginRes);
    const csrfToken = loginRes.body.data.csrfToken as string;

    // Missing CSRF token must be denied
    const missingCsrfRes = await request(app).post('/api/v1/auth/logout').set('Cookie', cookies);
    expect(missingCsrfRes.status).toBe(403);
    expect(missingCsrfRes.body.error.code).toBe('FORBIDDEN');

    // Valid CSRF logs out and revokes server session
    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrfToken);
    expect(logoutRes.status).toBe(200);

    // Reusing old cookie is rejected
    const afterLogoutMe = await request(app).get('/api/v1/auth/me').set('Cookie', cookies);
    expect(afterLogoutMe.status).toBe(401);
  });

  it('expires inactive sessions according to tenant inactivityTimeoutMinutes policy', async () => {
    const loginRes = await request(app).post('/api/v1/auth/login').send({
      identifier: 'prof.elena.vance@college.edu',
      password: 'campus2026',
    });
    const cookies = getCookies(loginRes);
    const rawSession = extractCookieValue(cookies, 'sa_session');
    const session = await authRepository.findSessionByRawToken(rawSession);
    expect(session).not.toBeNull();

    // Move lastActivityAt back by 31 minutes (exceeding default 30-min policy)
    await SessionModel.updateOne(
      { _id: session!._id },
      { $set: { lastActivityAt: new Date(Date.now() - 31 * 60 * 1000) } },
    );

    const meRes = await request(app).get('/api/v1/auth/me').set('Cookie', cookies);
    expect(meRes.status).toBe(401);
    expect(meRes.body.error.details.reason).toBe('SESSION_EXPIRED');
  });

  it('enforces server-side RBAC: faculty cannot access admin endpoints or mutate tenant config', async () => {
    const facultyLogin = await request(app).post('/api/v1/auth/login').send({
      identifier: 'prof.elena.vance@college.edu',
      password: 'campus2026',
    });
    const cookies = getCookies(facultyLogin);
    const csrfToken = facultyLogin.body.data.csrfToken as string;

    const membershipsRes = await request(app)
      .get('/api/v1/auth/memberships')
      .set('Cookie', cookies);
    expect(membershipsRes.status).toBe(403);

    const auditRes = await request(app).get('/api/v1/auth/audit-events').set('Cookie', cookies);
    expect(auditRes.status).toBe(403);

    const configPatchRes = await request(app)
      .patch('/api/v1/tenants/current/config')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrfToken)
      .send({ attendanceThresholdPercent: 80 });
    expect(configPatchRes.status).toBe(403);
  });

  it('allows admin to update tenant policy config and records an audit event', async () => {
    const adminLogin = await request(app).post('/api/v1/auth/login').send({
      identifier: 'admin.james.thornton@college.edu',
      password: 'admin2026',
    });
    const cookies = getCookies(adminLogin);
    const csrfToken = adminLogin.body.data.csrfToken as string;

    const patchRes = await request(app)
      .patch('/api/v1/tenants/current/config')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrfToken)
      .send({
        attendanceThresholdPercent: 80,
        inactivityTimeoutMinutes: 45,
        creditTrackingEnabled: false,
      });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.institution).toMatchObject({
      attendanceThresholdPercent: 80,
      inactivityTimeoutMinutes: 45,
      creditTrackingEnabled: false,
    });

    const auditRes = await request(app).get('/api/v1/auth/audit-events').set('Cookie', cookies);
    expect(auditRes.status).toBe(200);
    const configEvent = auditRes.body.data.events.find(
      (e: { entityType: string }) => e.entityType === 'TenantConfig',
    );
    expect(configEvent).toBeDefined();
    expect(configEvent.afterSummary).toContain('Threshold 80%');
  });

  it('prevents removing the last active admin and revokes active sessions when a faculty member is deactivated', async () => {
    const adminLogin = await request(app).post('/api/v1/auth/login').send({
      identifier: 'admin.james.thornton@college.edu',
      password: 'admin2026',
    });
    const adminCookies = getCookies(adminLogin);
    const adminCsrf = adminLogin.body.data.csrfToken as string;
    const adminUserId = adminLogin.body.data.user.id as string;

    // Cannot demote or deactivate last active admin (FR-ADM-02)
    const demoteLastAdmin = await request(app)
      .patch(`/api/v1/auth/memberships/${adminUserId}`)
      .set('Cookie', adminCookies)
      .set('X-CSRF-Token', adminCsrf)
      .send({ status: 'Deactivated', reason: 'Attempt to remove last admin' });
    expect(demoteLastAdmin.status).toBe(409);

    // Faculty signs in and holds an active session
    const facultyLogin = await request(app).post('/api/v1/auth/login').send({
      identifier: 'prof.priya.nair@college.edu',
      password: 'campus2026',
    });
    const facultyCookies = getCookies(facultyLogin);
    const facultyUserId = facultyLogin.body.data.user.id as string;

    // Admin deactivates that faculty member
    const deactivateRes = await request(app)
      .patch(`/api/v1/auth/memberships/${facultyUserId}`)
      .set('Cookie', adminCookies)
      .set('X-CSRF-Token', adminCsrf)
      .send({ status: 'Deactivated', reason: 'End of semester contract' });
    expect(deactivateRes.status).toBe(200);
    expect(deactivateRes.body.data.membership.membershipStatus).toBe('Deactivated');

    // Faculty's previously valid session is immediately blocked
    const facultyMeAfter = await request(app).get('/api/v1/auth/me').set('Cookie', facultyCookies);
    expect(facultyMeAfter.status).toBe(401);
  });

  it('enforces cross-tenant isolation across memberships and audit logs', async () => {
    const otherTenant = await tenantRepository.upsertTenant({
      tenantId: 'INST-OTHER-02',
      name: 'Other College',
      campus: 'North Campus',
    });
    const otherUser = await UserModel.create({
      email: 'other.admin@other.edu',
      passwordHash: await hashPassword('otherpass123'),
      name: 'Other Admin',
      status: 'Active',
    });
    await TenantMembershipModel.create({
      tenantId: otherTenant.tenantId,
      userId: otherUser._id,
      role: 'admin',
      status: 'Active',
      title: 'Admin',
    });
    await AuditEventModel.create({
      tenantId: otherTenant.tenantId,
      actorId: otherUser._id.toString(),
      actorName: 'Other Admin',
      actorRole: 'College Admin',
      action: 'Auth Sign-In',
      entityType: 'Session',
      entityId: 'other-session',
      beforeSummary: 'Signed Out',
      afterSummary: 'Active Session',
      reason: 'Tenant 2 event',
      correlationId: 'corr-other',
      outcome: 'success',
    });

    const adminLogin = await request(app).post('/api/v1/auth/login').send({
      identifier: 'admin.james.thornton@college.edu',
      password: 'admin2026',
    });
    const cookies = getCookies(adminLogin);
    const csrfToken = adminLogin.body.data.csrfToken as string;

    const membershipsRes = await request(app)
      .get('/api/v1/auth/memberships')
      .set('Cookie', cookies);
    expect(membershipsRes.status).toBe(200);
    const emails = membershipsRes.body.data.memberships.map((m: { email: string }) => m.email);
    expect(emails).not.toContain('other.admin@other.edu');

    const auditRes = await request(app).get('/api/v1/auth/audit-events').set('Cookie', cookies);
    expect(auditRes.status).toBe(200);
    const tenantIds = auditRes.body.data.events.map((e: { tenantId: string }) => e.tenantId);
    expect(tenantIds.every((id: string) => id === 'INST-UNIV-01')).toBe(true);

    // Cross-tenant membership modification fails with 404
    const crossTenantPatch = await request(app)
      .patch(`/api/v1/auth/memberships/${otherUser._id.toString()}`)
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrfToken)
      .send({ status: 'Deactivated', reason: 'Cross-tenant attempt' });
    expect(crossTenantPatch.status).toBe(404);
  });

  it('supports controlled single-use credential recovery and revokes old sessions', async () => {
    const facultyLogin = await request(app).post('/api/v1/auth/login').send({
      identifier: 'prof.elena.vance@college.edu',
      password: 'campus2026',
    });
    const oldCookies = getCookies(facultyLogin);

    const reqUnknown = await request(app)
      .post('/api/v1/auth/recovery/request')
      .send({ email: 'unknown@college.edu' });
    const reqKnown = await request(app)
      .post('/api/v1/auth/recovery/request')
      .send({ email: 'prof.elena.vance@college.edu' });

    expect(reqUnknown.status).toBe(200);
    expect(reqKnown.status).toBe(200);
    expect(reqUnknown.body.data.message).toBe(reqKnown.body.data.message);

    // Issue a direct recovery token for deterministic confirmation test
    const user = await UserModel.findOne({ email: 'prof.elena.vance@college.edu' }).exec();
    const { rawToken } = await authRepository.createRecoveryToken({
      userId: user!._id,
      tenantId: 'INST-UNIV-01',
      email: user!.email,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });

    const confirmRes = await request(app).post('/api/v1/auth/recovery/confirm').send({
      token: rawToken,
      newPassword: 'newCampusPassword2026!',
    });
    expect(confirmRes.status).toBe(200);

    // Token reuse is rejected
    const reuseRes = await request(app).post('/api/v1/auth/recovery/confirm').send({
      token: rawToken,
      newPassword: 'anotherPassword2026!',
    });
    expect(reuseRes.status).toBe(400);

    // Old session is revoked
    const oldMeRes = await request(app).get('/api/v1/auth/me').set('Cookie', oldCookies);
    expect(oldMeRes.status).toBe(401);

    // New password authenticates cleanly
    const newLoginRes = await request(app).post('/api/v1/auth/login').send({
      identifier: 'prof.elena.vance@college.edu',
      password: 'newCampusPassword2026!',
    });
    expect(newLoginRes.status).toBe(200);
  });

  it('supports cross-origin Bearer session + X-CSRF-Token fallback when third-party cookies are blocked', async () => {
    const loginRes = await request(app).post('/api/v1/auth/login').send({
      identifier: 'admin.james.thornton@college.edu',
      password: 'admin2026',
    });
    expect(loginRes.status).toBe(200);
    const sessionToken = loginRes.body.data.sessionToken as string;
    const csrfToken = loginRes.body.data.csrfToken as string;
    expect(sessionToken).toBeTruthy();

    // Authenticate GET /auth/me using only Authorization Bearer (no cookies)
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${sessionToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.role).toBe('admin');

    // Mutation without X-CSRF-Token still fails with 403 even with valid Bearer token
    const missingCsrf = await request(app)
      .patch('/api/v1/tenants/current/config')
      .set('Authorization', `Bearer ${sessionToken}`)
      .send({ attendanceThresholdPercent: 80 });
    expect(missingCsrf.status).toBe(403);

    // Mutation with Bearer token + matching X-CSRF-Token succeeds cleanly
    const validMutation = await request(app)
      .patch('/api/v1/tenants/current/config')
      .set('Authorization', `Bearer ${sessionToken}`)
      .set('X-CSRF-Token', csrfToken)
      .send({ attendanceThresholdPercent: 80 });
    expect(validMutation.status).toBe(200);

    // Sign-out via Bearer revokes the session immediately
    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${sessionToken}`)
      .set('X-CSRF-Token', csrfToken);
    expect(logoutRes.status).toBe(200);

    const afterLogout = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${sessionToken}`);
    expect(afterLogout.status).toBe(401);
  });
});
