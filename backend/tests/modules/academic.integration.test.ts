import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app.js';
import { createLogger } from '@/common/logger.js';
import { parseConfig } from '@/config/env.js';
import { connectDatabase, disconnectDatabase } from '@/database/connection.js';
import { runMigrations } from '@/database/migrate.js';
import { seedModule1Baseline, seedModule2Baseline } from '@/database/seed.js';
import { AcademicPeriodModel } from '@/modules/academic/academicPeriod.model.js';
import { ClassDivisionModel } from '@/modules/academic/classDivision.model.js';
import { SubjectModel } from '@/modules/academic/subject.model.js';
import { AuditEventModel } from '@/modules/audit/audit.model.js';
import { createLoginRateLimiter } from '@/modules/auth/auth.middleware.js';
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

describe('Module 2: Academic Setup (Periods, Classes/Divisions, Subjects) Integration', () => {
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
      AcademicPeriodModel.deleteMany({}),
      ClassDivisionModel.deleteMany({}),
      SubjectModel.deleteMany({}),
    ]);
    await seedModule1Baseline();
    await seedModule2Baseline();
  });

  async function signInAs(identifier: string, password: string) {
    const res = await request(app).post('/api/v1/auth/login').send({ identifier, password });
    expect(res.status).toBe(200);
    return {
      cookies: getCookies(res),
      csrfToken: res.body.data.csrfToken as string,
    };
  }

  it('requires authentication and enforces admin RBAC + CSRF on all mutations', async () => {
    const unauthRes = await request(app).get('/api/v1/academic/setup');
    expect(unauthRes.status).toBe(401);

    const faculty = await signInAs('prof.elena.vance@college.edu', 'campus2026');
    const facultyRead = await request(app)
      .get('/api/v1/academic/setup')
      .set('Cookie', faculty.cookies);
    expect(facultyRead.status).toBe(200);
    expect(facultyRead.body.data.periods.length).toBe(3);

    // Faculty cannot mutate periods, classes, or subjects (FR-AUTH-02)
    const facultyCreatePeriod = await request(app)
      .post('/api/v1/academic/periods')
      .set('Cookie', faculty.cookies)
      .set('X-CSRF-Token', faculty.csrfToken)
      .send({
        name: 'Spring 2027',
        code: '2027-SPRING',
        startDate: '2027-01-10',
        endDate: '2027-05-25',
      });
    expect(facultyCreatePeriod.status).toBe(403);

    const facultyCreateClass = await request(app)
      .post('/api/v1/academic/classes')
      .set('Cookie', faculty.cookies)
      .set('X-CSRF-Token', faculty.csrfToken)
      .send({
        periodId: 'per-2026-fall',
        name: 'B.Tech AI',
        division: 'Div A',
        department: 'CS',
        academicYear: '2026 - 2027',
        coordinatorName: 'Dr. Elena Vance',
      });
    expect(facultyCreateClass.status).toBe(403);

    const facultyCreateSubject = await request(app)
      .post('/api/v1/academic/subjects')
      .set('Cookie', faculty.cookies)
      .set('X-CSRF-Token', faculty.csrfToken)
      .send({
        periodId: 'per-2026-fall',
        code: 'CS-701',
        name: 'Compilers',
        department: 'CS',
        credits: 4,
        plannedLectures: 40,
      });
    expect(facultyCreateSubject.status).toBe(403);

    // Admin without CSRF token is rejected
    const admin = await signInAs('admin.james.thornton@college.edu', 'admin2026');
    const missingCsrf = await request(app)
      .post('/api/v1/academic/periods')
      .set('Cookie', admin.cookies)
      .send({
        name: 'Spring 2027',
        code: '2027-SPRING',
        startDate: '2027-01-10',
        endDate: '2027-05-25',
      });
    expect(missingCsrf.status).toBe(403);
  });

  it('creates, validates, rejects overlaps/duplicates, and activates academic periods (FR-SET-01)', async () => {
    const admin = await signInAs('admin.james.thornton@college.edu', 'admin2026');

    // Invalid date range rejected
    const invalidDateRes = await request(app)
      .post('/api/v1/academic/periods')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        name: 'Invalid Term',
        code: '2027-BAD',
        startDate: '2027-05-25',
        endDate: '2027-01-10',
      });
    expect(invalidDateRes.status).toBe(400);

    // Overlapping date range against 2026-FALL (2026-08-01..2026-12-20) rejected
    const overlapRes = await request(app)
      .post('/api/v1/academic/periods')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        name: 'Overlapping Term',
        code: '2026-OVERLAP',
        startDate: '2026-11-01',
        endDate: '2027-02-01',
      });
    expect(overlapRes.status).toBe(409);

    // Duplicate period code rejected
    const dupCodeRes = await request(app)
      .post('/api/v1/academic/periods')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        name: 'Duplicate Code',
        code: '2026-FALL',
        startDate: '2027-01-10',
        endDate: '2027-05-25',
      });
    expect(dupCodeRes.status).toBe(409);

    // Create valid non-overlapping Draft period
    const createRes = await request(app)
      .post('/api/v1/academic/periods')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        name: 'Spring Semester 2026-27',
        code: '2027-SPRING',
        startDate: '2027-01-10',
        endDate: '2027-05-25',
        status: 'Draft',
      });
    expect(createRes.status).toBe(201);
    const createdId = createRes.body.data.period.id as string;
    expect(createRes.body.data.period.status).toBe('Draft');

    // Activating the new period closes the previously Active period (FR-SET-01)
    const activateRes = await request(app)
      .patch(`/api/v1/academic/periods/${createdId}/status`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({ status: 'Active' });
    expect(activateRes.status).toBe(200);
    expect(activateRes.body.data.period.status).toBe('Active');

    const periodsRes = await request(app)
      .get('/api/v1/academic/periods')
      .set('Cookie', admin.cookies);
    const oldFall = periodsRes.body.data.periods.find(
      (p: { id: string }) => p.id === 'per-2026-fall',
    );
    expect(oldFall.status).toBe('Closed');
  });

  it('prevents duplicate active class/division within a period and preserves deactivated classes (FR-SET-02, FR-SET-05)', async () => {
    const admin = await signInAs('admin.james.thornton@college.edu', 'admin2026');

    // Duplicate active class+division (case-insensitive) rejected
    const dupClassRes = await request(app)
      .post('/api/v1/academic/classes')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        periodId: 'per-2026-fall',
        name: 'b.tech cse 3rd year',
        division: 'div a',
        department: 'Computer Science',
        academicYear: '2026 - 2027',
        coordinatorName: 'Dr. Elena Vance',
      });
    expect(dupClassRes.status).toBe(409);

    // Archived period rejected
    const archivedRes = await request(app)
      .post('/api/v1/academic/classes')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        periodId: 'per-2025-fall',
        name: 'B.Tech CSE 1st Year',
        division: 'Div A',
        department: 'Computer Science',
        academicYear: '2025 - 2026',
        coordinatorName: 'Dr. Elena Vance',
      });
    expect(archivedRes.status).toBe(409);

    // Create new class division
    const createRes = await request(app)
      .post('/api/v1/academic/classes')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        periodId: 'per-2026-fall',
        name: 'B.Tech CSE 2nd Year',
        division: 'Div C',
        department: 'Computer Science',
        academicYear: '2026 - 2027',
        coordinatorName: 'Prof. Marcus Chen',
      });
    expect(createRes.status).toBe(201);
    const classId = createRes.body.data.classDivision.id as string;

    // Deactivate class division (preserves record)
    const deactivateRes = await request(app)
      .patch(`/api/v1/academic/classes/${classId}`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({ status: 'Inactive' });
    expect(deactivateRes.status).toBe(200);
    expect(deactivateRes.body.data.classDivision.status).toBe('Inactive');

    // Create another active class with the same name+division while the previous one is Inactive
    const recreateRes = await request(app)
      .post('/api/v1/academic/classes')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        periodId: 'per-2026-fall',
        name: 'B.Tech CSE 2nd Year',
        division: 'Div C',
        department: 'Computer Science',
        academicYear: '2026 - 2027',
        coordinatorName: 'Dr. Priya Nair',
      });
    expect(recreateRes.status).toBe(201);

    // Reactivating the first Inactive record must now be blocked because an Active duplicate exists
    const reactivateRes = await request(app)
      .patch(`/api/v1/academic/classes/${classId}`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({ status: 'Active' });
    expect(reactivateRes.status).toBe(409);
  });

  it('creates, validates, updates, and toggles subjects while recording audit trail (FR-SET-03, FR-ADM-03)', async () => {
    const admin = await signInAs('admin.james.thornton@college.edu', 'admin2026');

    // Duplicate subject code within same period rejected
    const dupSubRes = await request(app)
      .post('/api/v1/academic/subjects')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        periodId: 'per-2026-fall',
        code: 'cs-302',
        name: 'Duplicate Networks',
        department: 'Computer Science',
        credits: 4,
        plannedLectures: 40,
      });
    expect(dupSubRes.status).toBe(409);

    // Negative credits rejected
    const badCreditsRes = await request(app)
      .post('/api/v1/academic/subjects')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        periodId: 'per-2026-fall',
        code: 'CS-504',
        name: 'Distributed Systems',
        department: 'Computer Science',
        credits: -1,
        plannedLectures: 40,
      });
    expect(badCreditsRes.status).toBe(400);

    // Create valid subject
    const createSubRes = await request(app)
      .post('/api/v1/academic/subjects')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        periodId: 'per-2026-fall',
        code: 'cs-504',
        name: 'Distributed Systems',
        department: 'Computer Science',
        credits: 4,
        plannedLectures: 42,
      });
    expect(createSubRes.status).toBe(201);
    expect(createSubRes.body.data.subject.code).toBe('CS-504');
    const subjectId = createSubRes.body.data.subject.id as string;

    // Update & deactivate subject
    const patchSubRes = await request(app)
      .patch(`/api/v1/academic/subjects/${subjectId}`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({ plannedLectures: 46, status: 'Inactive' });
    expect(patchSubRes.status).toBe(200);
    expect(patchSubRes.body.data.subject).toMatchObject({
      plannedLectures: 46,
      status: 'Inactive',
    });

    // Audit events include Academic Setup Changed
    const auditRes = await request(app)
      .get('/api/v1/auth/audit-events')
      .set('Cookie', admin.cookies);
    expect(auditRes.status).toBe(200);
    const subjectEvents = auditRes.body.data.events.filter(
      (e: { entityType: string; entityId: string }) =>
        e.entityType === 'Subject' && e.entityId === subjectId,
    );
    expect(subjectEvents.length).toBe(2);
  });

  it('enforces cross-tenant isolation across academic periods, classes, and subjects', async () => {
    const otherTenant = await tenantRepository.upsertTenant({
      tenantId: 'INST-OTHER-02',
      name: 'Other Institute',
      campus: 'West Campus',
    });
    const otherAdmin = await UserModel.create({
      email: 'admin@other.edu',
      passwordHash: await hashPassword('otherAdmin2026!'),
      name: 'Other Admin',
      status: 'Active',
    });
    await TenantMembershipModel.create({
      tenantId: otherTenant.tenantId,
      userId: otherAdmin._id,
      role: 'admin',
      status: 'Active',
      title: 'Admin',
    });
    const otherPeriod = await AcademicPeriodModel.create({
      tenantId: otherTenant.tenantId,
      id: 'per-other-2026',
      name: 'Other Fall 2026',
      code: 'OTHER-2026',
      startDate: '2026-08-01',
      endDate: '2026-12-20',
      status: 'Active',
    });

    const tenant1Admin = await signInAs('admin.james.thornton@college.edu', 'admin2026');

    // Tenant 1 cannot see Tenant 2's period
    const listRes = await request(app)
      .get('/api/v1/academic/periods')
      .set('Cookie', tenant1Admin.cookies);
    const ids = listRes.body.data.periods.map((p: { id: string }) => p.id);
    expect(ids).not.toContain(otherPeriod.id);

    // Tenant 1 cannot create a class referencing Tenant 2's period
    const crossRefRes = await request(app)
      .post('/api/v1/academic/classes')
      .set('Cookie', tenant1Admin.cookies)
      .set('X-CSRF-Token', tenant1Admin.csrfToken)
      .send({
        periodId: otherPeriod.id,
        name: 'Cross Tenant Class',
        division: 'Div A',
        department: 'CS',
        academicYear: '2026 - 2027',
        coordinatorName: 'Test',
      });
    expect(crossRefRes.status).toBe(404);

    // Tenant 1 cannot mutate Tenant 2's period
    const crossPatchRes = await request(app)
      .patch(`/api/v1/academic/periods/${otherPeriod.id}/status`)
      .set('Cookie', tenant1Admin.cookies)
      .set('X-CSRF-Token', tenant1Admin.csrfToken)
      .send({ status: 'Closed' });
    expect(crossPatchRes.status).toBe(404);
  });
});
