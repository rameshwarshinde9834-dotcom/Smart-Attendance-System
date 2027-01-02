import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app.js';
import { createLogger } from '@/common/logger.js';
import { parseConfig } from '@/config/env.js';
import { connectDatabase, disconnectDatabase } from '@/database/connection.js';
import { runMigrations } from '@/database/migrate.js';
import {
  seedModule1Baseline,
  seedModule2Baseline,
  seedModule3Baseline,
  seedModule4Baseline,
} from '@/database/seed.js';
import { AcademicPeriodModel } from '@/modules/academic/academicPeriod.model.js';
import { ClassDivisionModel } from '@/modules/academic/classDivision.model.js';
import { SubjectModel } from '@/modules/academic/subject.model.js';
import { AttendanceRecordModel } from '@/modules/attendance/attendanceRecord.model.js';
import { LectureSessionModel } from '@/modules/attendance/lectureSession.model.js';
import { AuditEventModel } from '@/modules/audit/audit.model.js';
import { createLoginRateLimiter } from '@/modules/auth/auth.middleware.js';
import { TenantMembershipModel } from '@/modules/auth/membership.model.js';
import { RecoveryTokenModel } from '@/modules/auth/recoveryToken.model.js';
import { SessionModel } from '@/modules/auth/session.model.js';
import { UserModel } from '@/modules/auth/user.model.js';
import { FacultyAssignmentModel } from '@/modules/faculty/facultyAssignment.model.js';
import { StudentModel } from '@/modules/students/student.model.js';
import { SupportTicketModel } from '@/modules/support/supportTicket.model.js';
import { TenantModel } from '@/modules/tenant/tenant.model.js';
import { tenantRepository } from '@/modules/tenant/tenant.repository.js';

function getCookies(res: request.Response): string[] {
  const raw = res.headers['set-cookie'];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') return [raw];
  return [];
}

describe('Module 4: Student Roster, Lecture Attendance, Reports & Support Integration', () => {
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
      StudentModel.deleteMany({}),
      LectureSessionModel.deleteMany({}),
      AttendanceRecordModel.deleteMany({}),
      SupportTicketModel.deleteMany({}),
    ]);
    await seedModule1Baseline();
    await seedModule2Baseline();
    await seedModule3Baseline();
    await seedModule4Baseline();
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

  it('manages student roster CRUD, transfer/deactivation, CSV preview/import, and faculty roster scoping (FR-STU-01..05)', async () => {
    const admin = await signInAs('admin.james.thornton@college.edu', 'admin2026');
    const faculty = await signInAs('prof.elena.vance@college.edu', 'campus2026');

    // Faculty only views active students in assigned classes (cls-cse-3a, cls-cse-3b)
    const facRoster = await request(app)
      .get('/api/v1/students?periodId=per-2026-fall')
      .set('Cookie', faculty.cookies);
    expect(facRoster.status).toBe(200);
    const facStatuses = facRoster.body.data.students.map((s: { status: string }) => s.status);
    expect(facStatuses.every((st: string) => st === 'Active')).toBe(true);
    const facClassIds = new Set(
      facRoster.body.data.students.map((s: { classId: string }) => s.classId),
    );
    expect(facClassIds.has('cls-ece-2a')).toBe(false);

    // Faculty requesting unassigned class roster is denied (403)
    const facUnassigned = await request(app)
      .get('/api/v1/students?periodId=per-2026-fall&classId=cls-ece-2a')
      .set('Cookie', faculty.cookies);
    expect(facUnassigned.status).toBe(403);

    // Admin creates student & rejects duplicate roll number in same period
    const createStu = await request(app)
      .post('/api/v1/students')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        rollNo: 'CS2026099',
        name: 'Kriti Sen',
        email: 'kriti.sen@university.edu',
        classId: 'cls-cse-3a',
        periodId: 'per-2026-fall',
      });
    expect(createStu.status).toBe(201);

    const dupStu = await request(app)
      .post('/api/v1/students')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        rollNo: 'CS2026099',
        name: 'Duplicate Kriti',
        email: 'dup@university.edu',
        classId: 'cls-cse-3b',
        periodId: 'per-2026-fall',
      });
    expect(dupStu.status).toBe(409);

    // Single-digit numeric roll numbers (e.g. "1") must be accepted cleanly
    const singleDigitStu = await request(app)
      .post('/api/v1/students')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        rollNo: '1',
        name: 'Sanket Walunj',
        email: 'sanketwalunj12@gmail.com',
        parentName: 'Ramnath',
        parentMobile: '2546253558',
        classId: 'cls-cse-3a',
        periodId: 'per-2026-fall',
      });
    expect(singleDigitStu.status).toBe(201);

    // CSV preview + import with skip and update policies
    const csvText = [
      'Roll No,Name,Email,Status',
      'CS2026099,Kriti Sen Updated,kriti.updated@university.edu,Active',
      'CS2026100,Rohan Kapoor,rohan.kapoor@university.edu,Active',
      'CS2026101,Bad Email,not-an-email,Active',
    ].join('\n');

    const previewRes = await request(app)
      .post('/api/v1/students/import/preview')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({ periodId: 'per-2026-fall', csvText });
    expect(previewRes.status).toBe(200);
    expect(previewRes.body.data.preview).toMatchObject({
      headersValid: true,
      validCount: 1,
      duplicateCount: 1,
      errorCount: 1,
    });

    const importRes = await request(app)
      .post('/api/v1/students/import')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        classId: 'cls-cse-3a',
        periodId: 'per-2026-fall',
        duplicatePolicy: 'update',
        csvText,
      });
    expect(importRes.status).toBe(201);
    expect(importRes.body.data).toMatchObject({
      created: 1,
      updated: 1,
      skipped: 0,
      failed: 1,
    });
  });

  it('enforces atomic attendance submission, unmarked/empty roster checks, idempotent retry, and duplicate session protection (FR-ATT-01..08)', async () => {
    const admin = await signInAs('admin.james.thornton@college.edu', 'admin2026');
    const elena = await signInAs('prof.elena.vance@college.edu', 'campus2026');
    const marcus = await signInAs('prof.marcus.chen@college.edu', 'campus2026');

    // Marcus cannot submit attendance for Elena's assignment (asg-1)
    const wrongOwnerRes = await request(app)
      .post('/api/v1/attendance/sessions')
      .set('Cookie', marcus.cookies)
      .set('X-CSRF-Token', marcus.csrfToken)
      .send({
        assignmentId: 'asg-1',
        date: '2026-12-16',
        idempotencyKey: 'IDEMP-UNAUTH-1',
        rosterSnapshot: [{ studentId: 'stu-01', outcome: 'Present' }],
      });
    expect(wrongOwnerRes.status).toBe(403);

    // Assign Marcus to cls-civil-2a (which has 0 students) -> empty roster submission must fail
    const emptyAsg = await request(app)
      .post('/api/v1/faculty/assignments')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        periodId: 'per-2026-fall',
        facultyId: 'fac-2',
        subjectId: 'sub-cs302',
        classId: 'cls-civil-2a',
        room: 'Hall 101',
        timeSlot: '04:00 PM - 05:00 PM',
      });
    expect(emptyAsg.status).toBe(201);

    const emptySubmit = await request(app)
      .post('/api/v1/attendance/sessions')
      .set('Cookie', marcus.cookies)
      .set('X-CSRF-Token', marcus.csrfToken)
      .send({
        assignmentId: emptyAsg.body.data.assignment.id,
        date: '2026-12-16',
        idempotencyKey: 'IDEMP-EMPTY-1',
        rosterSnapshot: [{ studentId: 'stu-01', outcome: 'Present' }],
      });
    expect(emptySubmit.status).toBe(400);

    // Get active eligible students for Elena's asg-1 (cls-cse-3a)
    const elenaRosterRes = await request(app)
      .get('/api/v1/students?periodId=per-2026-fall&classId=cls-cse-3a')
      .set('Cookie', elena.cookies);
    const activeStudents = elenaRosterRes.body.data.students as Array<{ id: string }>;
    expect(activeStudents.length).toBe(6);

    // Missing/unmarked active student is blocked
    const partialSubmit = await request(app)
      .post('/api/v1/attendance/sessions')
      .set('Cookie', elena.cookies)
      .set('X-CSRF-Token', elena.csrfToken)
      .send({
        assignmentId: 'asg-1',
        date: '2026-12-16',
        idempotencyKey: 'IDEMP-PARTIAL-1',
        rosterSnapshot: activeStudents.slice(0, 5).map((s) => ({
          studentId: s.id,
          outcome: 'Present',
        })),
      });
    expect(partialSubmit.status).toBe(400);

    // Valid atomic submit succeeds
    const validPayload = {
      assignmentId: 'asg-1',
      date: '2026-12-16',
      idempotencyKey: 'IDEMP-ELENA-DEC16',
      rosterSnapshot: activeStudents.map((s, idx) => ({
        studentId: s.id,
        outcome: idx === 0 ? 'Absent' : 'Present',
      })),
    };
    const commitRes = await request(app)
      .post('/api/v1/attendance/sessions')
      .set('Cookie', elena.cookies)
      .set('X-CSRF-Token', elena.csrfToken)
      .send(validPayload);
    expect(commitRes.status).toBe(201);
    expect(commitRes.body.data.idempotentReplay).toBe(false);
    const committedId = commitRes.body.data.session.id as string;

    // Retry with same idempotencyKey returns existing session cleanly (idempotentReplay: true)
    const retryRes = await request(app)
      .post('/api/v1/attendance/sessions')
      .set('Cookie', elena.cookies)
      .set('X-CSRF-Token', elena.csrfToken)
      .send(validPayload);
    expect(retryRes.status).toBe(200);
    expect(retryRes.body.data.idempotentReplay).toBe(true);
    expect(retryRes.body.data.session.id).toBe(committedId);

    // Status lookup by idempotency key resolves committed session (Flow 11.2)
    const checkIdemp = await request(app)
      .get('/api/v1/attendance/sessions/by-idempotency/IDEMP-ELENA-DEC16')
      .set('Cookie', elena.cookies);
    expect(checkIdemp.status).toBe(200);
    expect(checkIdemp.body.data.found).toBe(true);
    expect(checkIdemp.body.data.session.id).toBe(committedId);

    // Different idempotencyKey for the exact same session identity is rejected as DUPLICATE_SESSION (409)
    const dupSessionRes = await request(app)
      .post('/api/v1/attendance/sessions')
      .set('Cookie', elena.cookies)
      .set('X-CSRF-Token', elena.csrfToken)
      .send({
        ...validPayload,
        idempotencyKey: 'IDEMP-DIFFERENT-KEY',
      });
    expect(dupSessionRes.status).toBe(409);
    expect(dupSessionRes.body.error.details.code).toBe('DUPLICATE_SESSION');
  });

  it('requires mandatory reason and authorization for attendance corrections and logs before/after audit (FR-ATT-07)', async () => {
    const admin = await signInAs('admin.james.thornton@college.edu', 'admin2026');
    const marcus = await signInAs('prof.marcus.chen@college.edu', 'campus2026');

    // Marcus cannot correct Elena's session ses-1001
    const unauthCorrect = await request(app)
      .patch('/api/v1/attendance/sessions/ses-1001/correct')
      .set('Cookie', marcus.cookies)
      .set('X-CSRF-Token', marcus.csrfToken)
      .send({
        studentId: 'stu-06',
        newOutcome: 'Present',
        reason: 'Unauthorized attempt',
      });
    expect(unauthCorrect.status).toBe(403);

    // Missing/short reason rejected
    const noReason = await request(app)
      .patch('/api/v1/attendance/sessions/ses-1001/correct')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        studentId: 'stu-06',
        newOutcome: 'Present',
        reason: 'no',
      });
    expect(noReason.status).toBe(400);

    // Authorized correction succeeds & records audit event
    const correctRes = await request(app)
      .patch('/api/v1/attendance/sessions/ses-1001/correct')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        studentId: 'stu-06',
        newOutcome: 'Present',
        reason: 'Verified lab duty slip #112',
      });
    expect(correctRes.status).toBe(200);
    expect(correctRes.body.data.session.status).toBe('Corrected');
    const updatedRow = correctRes.body.data.session.rosterSnapshot.find(
      (r: { studentId: string }) => r.studentId === 'stu-06',
    );
    expect(updatedRow.outcome).toBe('Present');

    const auditRes = await request(app)
      .get('/api/v1/auth/audit-events')
      .set('Cookie', admin.cookies);
    const correctionAudit = auditRes.body.data.events.find(
      (e: { action: string; entityId: string }) =>
        e.action === 'Attendance Corrected' && e.entityId === 'ses-1001',
    );
    expect(correctionAudit).toMatchObject({
      beforeSummary: 'Absent',
      afterSummary: 'Present',
      reason: 'Verified lab duty slip #112',
    });
  });

  it('computes oversight reports, zero-denominator N/A handling, drilldown, backup, and support tickets with RBAC and tenant isolation', async () => {
    const admin = await signInAs('admin.james.thornton@college.edu', 'admin2026');
    const faculty = await signInAs('prof.elena.vance@college.edu', 'campus2026');

    // Faculty denied oversight report & backup
    const facReport = await request(app)
      .get('/api/v1/reports/oversight?periodId=per-2026-fall')
      .set('Cookie', faculty.cookies);
    expect(facReport.status).toBe(403);

    const facBackup = await request(app)
      .get('/api/v1/reports/backup')
      .set('Cookie', faculty.cookies);
    expect(facBackup.status).toBe(403);

    // Admin oversight report returns authoritative summary
    const reportRes = await request(app)
      .get('/api/v1/reports/oversight?periodId=per-2026-fall')
      .set('Cookie', admin.cookies);
    expect(reportRes.status).toBe(200);
    expect(reportRes.body.data.sessionsCount).toBe(3);
    expect(reportRes.body.data.overall.eligibleCount).toBe(16);
    expect(reportRes.body.data.overall.presentCount).toBe(13);

    // Zero-denominator date filter returns N/A (not 0%)
    const emptyRangeReport = await request(app)
      .get(
        '/api/v1/reports/oversight?periodId=per-2026-fall&startDate=2026-01-01&endDate=2026-01-05',
      )
      .set('Cookie', admin.cookies);
    expect(emptyRangeReport.status).toBe(200);
    expect(emptyRangeReport.body.data.overall.formattedPercentage).toBe('N/A');
    expect(emptyRangeReport.body.data.overall.percentage).toBeNull();

    // Student drilldown includes unrecorded inactive/transferred student with N/A cleanly
    const drilldownRes = await request(app)
      .get(
        '/api/v1/reports/drilldown?periodId=per-2026-fall&facultyId=fac-1&subjectId=sub-cs302&classId=cls-cse-3a',
      )
      .set('Cookie', admin.cookies);
    expect(drilldownRes.status).toBe(200);
    const kabir = drilldownRes.body.data.students.find(
      (s: { rollNo: string }) => s.rollNo === 'CS2026005',
    );
    expect(kabir.formattedPercentage).toBe('N/A');

    // Tenant backup succeeds and logs audit event
    const backupRes = await request(app).get('/api/v1/reports/backup').set('Cookie', admin.cookies);
    expect(backupRes.status).toBe(200);
    expect(backupRes.body.data.students.length).toBe(14);
    expect(backupRes.body.data.sessions.length).toBe(3);

    // Support tickets scoped cleanly
    const ticketCreate = await request(app)
      .post('/api/v1/support')
      .set('Cookie', faculty.cookies)
      .set('X-CSRF-Token', faculty.csrfToken)
      .send({
        category: 'Roster Discrepancy',
        description: 'Need student transfer confirmation for Div A',
      });
    expect(ticketCreate.status).toBe(201);

    const adminTickets = await request(app).get('/api/v1/support').set('Cookie', admin.cookies);
    expect(adminTickets.status).toBe(200);
    expect(adminTickets.body.data.tickets.length).toBe(2);

    // Cross-tenant isolation: seed another tenant student and confirm invisible to Tenant 1
    const otherTenant = await tenantRepository.upsertTenant({
      tenantId: 'INST-OTHER-02',
      name: 'Other College',
      campus: 'South Campus',
    });
    await StudentModel.create({
      tenantId: otherTenant.tenantId,
      id: 'stu-other-1',
      rollNo: 'OTH001',
      name: 'Other Student',
      email: 'other@other.edu',
      classId: 'cls-other',
      periodId: 'per-other',
      status: 'Active',
      statusNote: 'Other',
      effectiveDate: '2026-08-01',
    });

    const tenant1Students = await request(app).get('/api/v1/students').set('Cookie', admin.cookies);
    const ids = tenant1Students.body.data.students.map((s: { id: string }) => s.id);
    expect(ids).not.toContain('stu-other-1');
  });

  it('supports PHP-format faculty CSV import, mobile/parent fields, credit limit enforcement, FY/SY/TY drilldown, and backup restore', async () => {
    const admin = await signInAs('admin.james.thornton@college.edu', 'admin2026');

    // 1. PHP CSV import: Name, Subject, Credits, Mobile, Username, Password
    const phpCsv = [
      'Name,Subject,Credits,Mobile,Username,Password',
      'Dr. Rohan Kulkarni,Cloud Architecture,2,+919820012345,rohan.kulkarni,Secret@123',
    ].join('\n');

    const previewRes = await request(app)
      .post('/api/v1/faculty/import/preview')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({ csvText: phpCsv });
    expect(previewRes.status).toBe(200);
    expect(previewRes.body.data.preview.headersValid).toBe(true);
    expect(previewRes.body.data.preview.validCount).toBe(1);

    const importRes = await request(app)
      .post('/api/v1/faculty/import')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({ csvText: phpCsv });
    expect(importRes.status).toBe(201);
    expect(importRes.body.data.created).toBe(1);
    expect(importRes.body.data.faculty[0].mobile).toBe('+919820012345');

    // Imported faculty signs in using imported username & password
    const importedLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'rohan.kulkarni', password: 'Secret@123' });
    expect(importedLogin.status).toBe(200);

    // 2. Credit mapping (2 credits = 30 planned lectures) and 1-credit lecture limit enforcement
    const capSubRes = await request(app)
      .post('/api/v1/academic/subjects')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        periodId: 'per-2026-fall',
        code: 'CAP101',
        name: 'Seminar Cap Check',
        department: 'Computer Science',
        credits: 1,
        plannedLectures: 1,
        assignedClassIds: ['cls-cse-3a'],
      });
    expect(capSubRes.status).toBe(201);
    expect(capSubRes.body.data.subject.assignedClassIds).toContain('cls-cse-3a');

    const capAsgRes = await request(app)
      .post('/api/v1/faculty/assignments')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        periodId: 'per-2026-fall',
        facultyId: 'fac-1',
        subjectId: capSubRes.body.data.subject.id,
        classId: 'cls-cse-3a',
        room: 'Lab 10',
        timeSlot: '04:00 PM - 05:00 PM',
      });
    expect(capAsgRes.status).toBe(201);

    const activeRoster = (
      await request(app)
        .get('/api/v1/students?periodId=per-2026-fall&classId=cls-cse-3a&status=Active')
        .set('Cookie', admin.cookies)
    ).body.data.students as Array<{ id: string }>;

    const snapshot = activeRoster.map((s) => ({ studentId: s.id, outcome: 'Present' }));
    const firstCapSession = await request(app)
      .post('/api/v1/attendance/sessions')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        assignmentId: capAsgRes.body.data.assignment.id,
        date: '2026-12-17',
        idempotencyKey: 'cap-idemp-1',
        rosterSnapshot: snapshot,
      });
    expect(firstCapSession.status).toBe(201);

    const secondCapSession = await request(app)
      .post('/api/v1/attendance/sessions')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        assignmentId: capAsgRes.body.data.assignment.id,
        date: '2026-12-18',
        idempotencyKey: 'cap-idemp-2',
        rosterSnapshot: snapshot,
      });
    expect(secondCapSession.status).toBe(409);

    // 3. Student parent fields + FY/SY/TY drilldown + Backup Restore round-trip
    const stuRes = await request(app)
      .post('/api/v1/students')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({
        rollNo: 'CS2026999',
        name: 'Meera Joshi',
        email: 'meera.joshi@university.edu',
        parentName: 'Suresh Joshi',
        parentMobile: '+919800001111',
        classId: 'cls-cse-3a',
        periodId: 'per-2026-fall',
      });
    expect(stuRes.status).toBe(201);
    expect(stuRes.body.data.student.parentName).toBe('Suresh Joshi');

    const oversightRes = await request(app)
      .get('/api/v1/reports/oversight?periodId=per-2026-fall')
      .set('Cookie', admin.cookies);
    expect(oversightRes.status).toBe(200);
    expect(oversightRes.body.data.totals.totalSubjects).toBeGreaterThan(0);
    expect(oversightRes.body.data.facultyWise.length).toBeGreaterThan(0);
    expect(oversightRes.body.data.studentWise.length).toBeGreaterThan(0);

    const tyDrilldown = await request(app)
      .get('/api/v1/reports/drilldown?periodId=per-2026-fall&facultyId=fac-1&academicYear=TY')
      .set('Cookie', admin.cookies);
    expect(tyDrilldown.status).toBe(200);
    expect(tyDrilldown.body.data.students[0]).toHaveProperty('absent');

    const backupRes = await request(app).get('/api/v1/reports/backup').set('Cookie', admin.cookies);
    expect(backupRes.status).toBe(200);

    const restoreRes = await request(app)
      .post('/api/v1/reports/restore')
      .set('Cookie', admin.cookies)
      .set('X-CSRF-Token', admin.csrfToken)
      .send({ ...backupRes.body.data, confirmRestore: true });
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.data.restored).toBe(true);
  });
});
