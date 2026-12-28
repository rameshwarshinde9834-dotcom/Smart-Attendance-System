import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app.js';
import { createLogger } from '@/common/logger.js';
import { parseConfig } from '@/config/env.js';
import { connectDatabase, disconnectDatabase } from '@/database/connection.js';
import { runMigrations } from '@/database/migrate.js';
import { seedModule1Baseline, seedModule2Baseline, seedModule3Baseline } from '@/database/seed.js';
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
import { FacultyAssignmentModel } from '@/modules/faculty/facultyAssignment.model.js';
import { TenantModel } from '@/modules/tenant/tenant.model.js';
import { tenantRepository } from '@/modules/tenant/tenant.repository.js';

function getCookies(res: request.Response): string[] {
  const raw = res.headers['set-cookie'];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') return [raw];
  return [];
}

describe('Module 3: Faculty Management & Assignments Integration', () => {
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
      FacultyAssignmentModel.deleteMany({}),
    ]);
    await seedModule1Baseline();
    await seedModule2Baseline();
    await seedModule3Baseline();
  });

  async function signInAs(identifier: string, password: string) {
    const res = await request(app).post('/api/v1/auth/login').send({ identifier, password });
    expect(res.status).toBe(200);
    return {
      cookies: getCookies(res),
      csrfToken: res.body.data.csrfToken as string,
      user: res.body.data.user as { id: string; facultyId?: string; role: string },
    };
  }

  it('scopes faculty overview/assignments to own active records and blocks faculty from admin faculty endpoints (FR-AUTH-02, FR-SET-04)', async () => {
    const unauth = await request(app).get('/api/v1/faculty/overview');
    expect(unauth.status).toBe(401);

    const faculty = await signInAs('prof.elena.vance@college.edu', 'campus2026');
    const overviewRes = await request(app)
      .get('/api/v1/faculty/overview')
      .set('Cookie', faculty.cookies);
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.data.faculty).toHaveLength(1);
    expect(overviewRes.body.data.faculty[0].email).toBe('prof.elena.vance@college.edu');
    expect(
      overviewRes.body.data.assignments.every(
        (a: { facultyId: string; status: string }) =>
          a.facultyId === 'fac-1' && a.status === 'Active',
      ),
    ).toBe(true);

    // Faculty cannot list all faculty, provision faculty, or create assignments
    const listAll = await request(app).get('/api/v1/faculty').set('Cookie', faculty.cookies);
    expect(listAll.status).toBe(403);

    const createFac = await request(app)
      .post('/api/v1/faculty')
      .set('Cookie', faculty.cookies)
      .set('X-CSRF-Token', faculty.csrfToken)
      .send({
        employeeId: 'FAC-999',
        name: 'Unauthorized Attempt',
        email: 'unauth@college.edu',
        department: 'CS',
        title: 'Lecturer',
      });
    expect(createFac.status).toBe(403);

    const createAsg = await request(app)
      .post('/api/v1/faculty/assignments')
      .set('Cookie', faculty.cookies)
      .set('X-CSRF-Token', faculty.csrfToken)
      .send({
        periodId: 'per-2026-fall',
        facultyId: 'fac-1',
        subjectId: 'sub-ece204',
        classId: 'cls-ece-2a',
        room: 'Room 101',
        timeSlot: '08:00 AM',
      });
    expect(createAsg.status).toBe(403);
  });

  it('provisions a faculty account with login credentials, rejects duplicate identifiers, and updates profile preserving attribution (FR-FAC-01, FR-FAC-02)', async () => {
    const admin = await signInAs('admin.james.thornton@college.edu', 'admin2026');

    const createRes = await request(app)
      .post('/api/v1/faculty')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        employeeId: 'fac-201',
        name: 'Dr. Ananya Rao',
        email: 'ananya.rao@college.edu',
        department: 'Computer Science',
        title: 'Associate Professor',
      });

    expect(createRes.status).toBe(201);
    const createdFaculty = createRes.body.data.faculty;
    const tempPassword = createRes.body.data.temporaryPassword as string;
    expect(createdFaculty.employeeId).toBe('FAC-201');
    expect(tempPassword).toBeTruthy();

    // Provisioned faculty can authenticate immediately via email or employeeId
    const facLogin = await request(app).post('/api/v1/auth/login').send({
      identifier: 'FAC-201',
      password: tempPassword,
    });
    expect(facLogin.status).toBe(200);
    expect(facLogin.body.data.user.email).toBe('ananya.rao@college.edu');

    // Duplicate Employee ID rejected
    const dupEmpRes = await request(app)
      .post('/api/v1/faculty')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        employeeId: 'FAC-201',
        name: 'Someone Else',
        email: 'other.person@college.edu',
        department: 'CS',
        title: 'Lecturer',
      });
    expect(dupEmpRes.status).toBe(409);

    // Duplicate email rejected
    const dupEmailRes = await request(app)
      .post('/api/v1/faculty')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        employeeId: 'FAC-202',
        name: 'Someone Else',
        email: 'ananya.rao@college.edu',
        department: 'CS',
        title: 'Lecturer',
      });
    expect(dupEmailRes.status).toBe(409);

    // Update profile preserves id and employeeId
    const updateRes = await request(app)
      .patch(`/api/v1/faculty/${createdFaculty.id}`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        name: 'Dr. Ananya Rao-Sharma',
        department: 'Data Science',
        title: 'Professor',
      });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.faculty).toMatchObject({
      id: createdFaculty.id,
      employeeId: 'FAC-201',
      name: 'Dr. Ananya Rao-Sharma',
      department: 'Data Science',
      title: 'Professor',
    });
  });

  it('deactivates faculty with mandatory reason, immediately revokes active sessions, blocks login, and supports reactivation (FR-FAC-03)', async () => {
    const admin = await signInAs('admin.james.thornton@college.edu', 'admin2026');
    const priya = await signInAs('prof.priya.nair@college.edu', 'campus2026');

    // Missing/short reason rejected
    const badReasonRes = await request(app)
      .patch('/api/v1/faculty/fac-3/status')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({ status: 'Deactivated', reason: 'no' });
    expect(badReasonRes.status).toBe(400);

    // Deactivate Priya Nair
    const deactivateRes = await request(app)
      .patch('/api/v1/faculty/fac-3/status')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({ status: 'Deactivated', reason: 'Sabbatical leave approved' });
    expect(deactivateRes.status).toBe(200);
    expect(deactivateRes.body.data.faculty.status).toBe('Deactivated');

    // Active session immediately invalidated
    const meAfter = await request(app).get('/api/v1/auth/me').set('Cookie', priya.cookies);
    expect(meAfter.status).toBe(401);

    // New login rejected
    const loginAfter = await request(app).post('/api/v1/auth/login').send({
      identifier: 'prof.priya.nair@college.edu',
      password: 'campus2026',
    });
    expect(loginAfter.status).toBe(401);

    // Reactivate restores login
    const reactivateRes = await request(app)
      .patch('/api/v1/faculty/fac-3/status')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({ status: 'Active', reason: 'Returned from sabbatical' });
    expect(reactivateRes.status).toBe(200);

    const loginRestored = await request(app).post('/api/v1/auth/login').send({
      identifier: 'prof.priya.nair@college.edu',
      password: 'campus2026',
    });
    expect(loginRestored.status).toBe(200);
  });

  it('previews and imports faculty CSV rows while reporting missing headers, duplicates, and invalid rows without discarding valid rows (FR-FAC-04)', async () => {
    const admin = await signInAs('admin.james.thornton@college.edu', 'admin2026');

    // Missing headers
    const badHeaders = await request(app)
      .post('/api/v1/faculty/import/preview')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({ csvText: 'ColA,ColB\n1,2' });
    expect(badHeaders.status).toBe(200);
    expect(badHeaders.body.data.preview.headersValid).toBe(false);
    expect(badHeaders.body.data.preview.missingHeaders).toContain('Employee ID');

    // Mixed valid, duplicate (FAC-101), and invalid email rows
    const csvText = [
      'Employee ID,Name,Email,Department,Title',
      'EMP-1201,Dr. Vikram Sethi,v.sethi@college.edu,Computer Science,Assistant Professor',
      'FAC-101,Duplicate Elena,prof.elena.vance@college.edu,Computer Science,Professor',
      'EMP-1202,Bad Email User,not-an-email,Physics,Lecturer',
      'EMP-1203,Prof. Kavita Nair,k.nair@college.edu,Electronics & Comm.,Lecturer',
    ].join('\n');

    const previewRes = await request(app)
      .post('/api/v1/faculty/import/preview')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({ csvText });
    expect(previewRes.status).toBe(200);
    expect(previewRes.body.data.preview).toMatchObject({
      headersValid: true,
      validCount: 2,
      duplicateCount: 1,
      errorCount: 1,
    });

    const commitRes = await request(app)
      .post('/api/v1/faculty/import')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({ csvText });
    expect(commitRes.status).toBe(201);
    expect(commitRes.body.data).toMatchObject({
      created: 2,
      skipped: 1,
      failed: 1,
    });
  });

  it('enforces active faculty/subject/class/period rules on assignments, prevents duplicates, and preserves ended assignments (FR-SET-04)', async () => {
    const admin = await signInAs('admin.james.thornton@college.edu', 'admin2026');

    // Deactivated faculty cannot be assigned
    const inactiveFacAsg = await request(app)
      .post('/api/v1/faculty/assignments')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        periodId: 'per-2026-fall',
        facultyId: 'fac-4',
        subjectId: 'sub-cs302',
        classId: 'cls-cse-3b',
        room: 'Hall 101',
        timeSlot: '09:00 AM',
      });
    expect(inactiveFacAsg.status).toBe(409);

    // Inactive subject cannot be assigned
    const inactiveSubAsg = await request(app)
      .post('/api/v1/faculty/assignments')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        periodId: 'per-2026-spring',
        facultyId: 'fac-1',
        subjectId: 'sub-hist110',
        classId: 'cls-cse-1c-hist',
        room: 'Hall 101',
        timeSlot: '09:00 AM',
      });
    expect(inactiveSubAsg.status).toBe(409);

    // Duplicate active assignment rejected
    const dupAsg = await request(app)
      .post('/api/v1/faculty/assignments')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        periodId: 'per-2026-fall',
        facultyId: 'fac-1',
        subjectId: 'sub-cs302',
        classId: 'cls-cse-3a',
        room: 'Hall 999',
        timeSlot: '10:00 AM',
      });
    expect(dupAsg.status).toBe(409);

    // Create valid new assignment
    const createAsg = await request(app)
      .post('/api/v1/faculty/assignments')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        periodId: 'per-2026-fall',
        facultyId: 'fac-2',
        subjectId: 'sub-cs302',
        classId: 'cls-cse-3b',
        room: 'Hall 204',
        timeSlot: '02:00 PM - 03:30 PM',
      });
    expect(createAsg.status).toBe(201);
    const asgId = createAsg.body.data.assignment.id as string;

    // End assignment preserves record with status: Ended
    const endAsg = await request(app)
      .patch(`/api/v1/faculty/assignments/${asgId}/end`)
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken);
    expect(endAsg.status).toBe(200);
    expect(endAsg.body.data.assignment.status).toBe('Ended');

    // Audit trail captures Faculty Assigned
    const auditRes = await request(app)
      .get('/api/v1/auth/audit-events')
      .set('Cookie', admin.cookies);
    expect(auditRes.status).toBe(200);
    const asgEvents = auditRes.body.data.events.filter(
      (e: { entityType: string; entityId: string }) =>
        e.entityType === 'FacultyAssignment' && e.entityId === asgId,
    );
    expect(asgEvents.length).toBe(2);
  });

  it('enforces cross-tenant isolation for faculty accounts and assignments', async () => {
    const otherTenant = await tenantRepository.upsertTenant({
      tenantId: 'INST-OTHER-02',
      name: 'Other Institute',
      campus: 'East Campus',
    });
    const otherFacUser = await UserModel.create({
      email: 'fac@other.edu',
      passwordHash: await hashPassword('otherFac2026!'),
      name: 'Other Faculty',
      status: 'Active',
    });
    await TenantMembershipModel.create({
      tenantId: otherTenant.tenantId,
      userId: otherFacUser._id,
      role: 'faculty',
      status: 'Active',
      employeeId: 'OTH-101',
      title: 'Professor',
      department: 'CS',
      facultyId: 'fac-other-1',
    });

    const tenant1Admin = await signInAs('admin.james.thornton@college.edu', 'admin2026');

    const listRes = await request(app).get('/api/v1/faculty').set('Cookie', tenant1Admin.cookies);
    const emails = listRes.body.data.faculty.map((f: { email: string }) => f.email);
    expect(emails).not.toContain('fac@other.edu');

    const crossUpdate = await request(app)
      .patch('/api/v1/faculty/fac-other-1')
      .set('Cookie', tenant1Admin.cookies)
      .set('X-CSRF-Token', tenant1Admin.csrfToken)
      .send({ name: 'Cross Tenant Tamper' });
    expect(crossUpdate.status).toBe(404);
  });
});
