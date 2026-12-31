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
import { calculateAttendanceMarks } from '@/modules/reports/reports.service.js';
import { StudentModel } from '@/modules/students/student.model.js';
import { SupportTicketModel } from '@/modules/support/supportTicket.model.js';
import { TenantModel } from '@/modules/tenant/tenant.model.js';

function getCookies(res: request.Response): string[] {
  const raw = res.headers['set-cookie'];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') return [raw];
  return [];
}

describe('Attendance Percentage & Automatic Marks Calculation', () => {
  describe('Unit tests: calculateAttendanceMarks grading logic', () => {
    it('handles zero conducted lectures with 0% and no generated marks', () => {
      const zero = calculateAttendanceMarks(0, 0);
      expect(zero.totalLectures).toBe(0);
      expect(zero.attendedLectures).toBe(0);
      expect(zero.absentLectures).toBe(0);
      expect(zero.exactPercentage).toBe(0);
      expect(zero.formattedPercentage).toBe('0%');
      expect(zero.marks).toBeNull();
      expect(zero.hasMarks).toBe(false);
    });

    it('awards exact grading marks for boundary and intermediate percentages without pre-rounding', () => {
      // Test cases 1..7 from specification
      expect(calculateAttendanceMarks(0, 5)).toMatchObject({
        exactPercentage: 0,
        marks: 0,
        hasMarks: true,
      });
      expect(calculateAttendanceMarks(1, 5)).toMatchObject({
        exactPercentage: 20,
        marks: 1,
        hasMarks: true,
      });
      expect(calculateAttendanceMarks(7, 20)).toMatchObject({
        exactPercentage: 35,
        marks: 1,
        hasMarks: true,
      });
      expect(calculateAttendanceMarks(2, 5)).toMatchObject({
        exactPercentage: 40,
        marks: 2,
        hasMarks: true,
      });
      expect(calculateAttendanceMarks(3, 5)).toMatchObject({
        exactPercentage: 60,
        marks: 3,
        hasMarks: true,
      });
      expect(calculateAttendanceMarks(4, 5)).toMatchObject({
        exactPercentage: 80,
        marks: 4,
        hasMarks: true,
      });
      expect(calculateAttendanceMarks(5, 5)).toMatchObject({
        exactPercentage: 100,
        marks: 5,
        hasMarks: true,
      });

      // Unrounded edge boundaries (must NOT round 39.96% -> 40% or 99.9% -> 100%)
      expect(calculateAttendanceMarks(399, 1000).marks).toBe(1);
      expect(calculateAttendanceMarks(599, 1000).marks).toBe(2);
      expect(calculateAttendanceMarks(799, 1000).marks).toBe(3);
      expect(calculateAttendanceMarks(999, 1000).marks).toBe(4);
    });
  });

  describe('Integration tests: MongoDB aggregation, recalculation, RBAC & endpoints', () => {
    let mongoServer: MongoMemoryServer;
    let app: ReturnType<typeof createApp>;
    const rateLimiter = createLoginRateLimiter({ windowMs: 60_000, maxRequests: 200 });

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
      // Clear seeded attendance sessions so each test builds exact deterministic lecture sequences
      await LectureSessionModel.deleteMany({});
      await AttendanceRecordModel.deleteMany({});
    });

    async function signInAs(identifier: string, password: string) {
      const res = await request(app).post('/api/v1/auth/login').send({ identifier, password });
      expect(res.status).toBe(200);
      return {
        cookies: getCookies(res),
        csrfToken: res.body.data.csrfToken as string,
      };
    }

    const activeCse3aStudentIds = ['stu-01', 'stu-02', 'stu-04', 'stu-06', 'stu-07', 'stu-08'];

    async function recordLecture(
      auth: { cookies: string[]; csrfToken: string },
      assignmentId: string,
      date: string,
      idempotencyKey: string,
      presentIds: string[],
    ) {
      const presentSet = new Set(presentIds);
      return request(app)
        .post('/api/v1/attendance/sessions')
        .set('Cookie', auth.cookies)
        .set('X-CSRF-Token', auth.csrfToken)
        .send({
          assignmentId,
          date,
          idempotencyKey,
          rosterSnapshot: activeCse3aStudentIds.map((studentId) => ({
            studentId,
            outcome: presentSet.has(studentId) ? 'Present' : 'Absent',
          })),
        });
    }

    it('calculates 0%, 20%, 40%, 60%, 80%, 100%, and 35% accurately and updates automatically on add, correct, and delete', async () => {
      const faculty = await signInAs('prof.elena.vance@college.edu', 'campus2026');
      const admin = await signInAs('admin.james.thornton@college.edu', 'admin2026');

      // Initially (0 lectures conducted): 0% and marks=null
      const zeroRes = await request(app)
        .get('/api/v1/reports/attendance-marks?periodId=per-2026-fall&subjectId=sub-cs302')
        .set('Cookie', faculty.cookies);
      expect(zeroRes.status).toBe(200);
      const stu01Initial = zeroRes.body.data.rows.find(
        (r: { studentId: string }) => r.studentId === 'stu-01',
      );
      expect(stu01Initial).toMatchObject({
        totalLectures: 0,
        attendedLectures: 0,
        absentLectures: 0,
        exactPercentage: 0,
        formattedPercentage: '0%',
        marks: null,
        hasMarks: false,
      });

      // Record 5 lectures for sub-cs302 (asg-1):
      // stu-01: 0/5 = 0% (0 marks)
      // stu-02: 1/5 = 20% (1 mark)
      // stu-04: 2/5 = 40% (2 marks)
      // stu-06: 3/5 = 60% (3 marks)
      // stu-07: 4/5 = 80% (4 marks)
      // stu-08: 5/5 = 100% (5 marks)
      const lectureDates = [
        { date: '2026-10-01', present: ['stu-02', 'stu-04', 'stu-06', 'stu-07', 'stu-08'] },
        { date: '2026-10-02', present: ['stu-04', 'stu-06', 'stu-07', 'stu-08'] },
        { date: '2026-10-03', present: ['stu-06', 'stu-07', 'stu-08'] },
        { date: '2026-10-04', present: ['stu-07', 'stu-08'] },
        { date: '2026-10-05', present: ['stu-08'] },
      ];

      let lastSessionId = '';
      for (let i = 0; i < lectureDates.length; i++) {
        const entry = lectureDates[i];
        if (!entry) throw new Error('Missing lecture fixture');
        const res = await recordLecture(
          faculty,
          'asg-1',
          entry.date,
          `idem-cs302-${i}`,
          entry.present,
        );
        expect(res.status).toBe(201);
        lastSessionId = res.body.data.session.id;
      }

      // Case 10: Duplicate attendance cannot be recorded for same assignment & date
      const dupRes = await recordLecture(faculty, 'asg-1', '2026-10-05', 'idem-cs302-dup-check', [
        'stu-08',
      ]);
      expect(dupRes.status).toBe(409);

      // Verify marks for all 6 students (Cases 1..6)
      const after5Res = await request(app)
        .get('/api/v1/reports/attendance-marks?periodId=per-2026-fall&subjectId=sub-cs302')
        .set('Cookie', faculty.cookies);
      expect(after5Res.status).toBe(200);
      const byStudent = new Map<string, { exactPercentage: number; marks: number }>(
        after5Res.body.data.rows.map(
          (r: { studentId: string; exactPercentage: number; marks: number }) => [r.studentId, r],
        ),
      );
      expect(byStudent.get('stu-01')).toMatchObject({ exactPercentage: 0, marks: 0 });
      expect(byStudent.get('stu-02')).toMatchObject({ exactPercentage: 20, marks: 1 });
      expect(byStudent.get('stu-04')).toMatchObject({ exactPercentage: 40, marks: 2 });
      expect(byStudent.get('stu-06')).toMatchObject({ exactPercentage: 60, marks: 3 });
      expect(byStudent.get('stu-07')).toMatchObject({ exactPercentage: 80, marks: 4 });
      expect(byStudent.get('stu-08')).toMatchObject({ exactPercentage: 100, marks: 5 });

      // Case 8: Correcting attendance updates marks automatically (change stu-02 in lecture 5 Present -> 2/5 = 40% -> 2 marks)
      const corrRes = await request(app)
        .patch(`/api/v1/attendance/sessions/${lastSessionId}/correct`)
        .set('Cookie', faculty.cookies)
        .set('X-CSRF-Token', faculty.csrfToken)
        .send({
          studentId: 'stu-02',
          newOutcome: 'Present',
          reason: 'Student arrived with late lab slip verified',
        });
      expect(corrRes.status).toBe(200);

      const afterCorrRes = await request(app)
        .get('/api/v1/reports/attendance-marks?periodId=per-2026-fall&subjectId=sub-cs302')
        .set('Cookie', faculty.cookies);
      const stu02Corrected = afterCorrRes.body.data.rows.find(
        (r: { studentId: string }) => r.studentId === 'stu-02',
      );
      expect(stu02Corrected).toMatchObject({
        attendedLectures: 2,
        totalLectures: 5,
        exactPercentage: 40,
        marks: 2,
      });

      // Case 9: Adding a new lecture updates percentages (lecture 6 where stu-08 is Absent -> 5/6 = 83.33% -> 4 marks)
      const lec6 = await recordLecture(faculty, 'asg-1', '2026-10-06', 'idem-cs302-6', []);
      expect(lec6.status).toBe(201);
      const lec6Id = lec6.body.data.session.id;

      const after6Res = await request(app)
        .get('/api/v1/reports/attendance-marks?periodId=per-2026-fall&subjectId=sub-cs302')
        .set('Cookie', faculty.cookies);
      const stu08After6 = after6Res.body.data.rows.find(
        (r: { studentId: string }) => r.studentId === 'stu-08',
      );
      expect(stu08After6.totalLectures).toBe(6);
      expect(stu08After6.attendedLectures).toBe(5);
      expect(stu08After6.marks).toBe(4);

      // Deleting lecture 6 restores 5 lectures and brings stu-08 back to 100% / 5 marks
      const delRes = await request(app)
        .delete(`/api/v1/attendance/sessions/${lec6Id}`)
        .set('Cookie', faculty.cookies)
        .set('X-CSRF-Token', faculty.csrfToken)
        .send({ reason: 'Holiday declared - lecture cancelled' });
      expect(delRes.status).toBe(200);

      const afterDelRes = await request(app)
        .get('/api/v1/reports/attendance-marks?periodId=per-2026-fall&subjectId=sub-cs302')
        .set('Cookie', faculty.cookies);
      const stu08AfterDel = afterDelRes.body.data.rows.find(
        (r: { studentId: string }) => r.studentId === 'stu-08',
      );
      expect(stu08AfterDel).toMatchObject({
        totalLectures: 5,
        attendedLectures: 5,
        exactPercentage: 100,
        marks: 5,
      });

      // Case 11: Independent calculation per subject (asg-3 = sub-cs205 for same class cls-cse-3a)
      // Give stu-01 100% (1/1) in sub-cs205 while stu-01 remains 0% (0/5) in sub-cs302
      const cs205Res = await recordLecture(faculty, 'asg-3', '2026-10-07', 'idem-cs205-1', [
        'stu-01',
      ]);
      expect(cs205Res.status).toBe(201);

      const adminReportRes = await request(app)
        .get('/api/v1/reports/attendance-marks?periodId=per-2026-fall&studentId=stu-01')
        .set('Cookie', admin.cookies);
      expect(adminReportRes.status).toBe(200);
      const cs302Row = adminReportRes.body.data.rows.find(
        (r: { subjectId: string }) => r.subjectId === 'sub-cs302',
      );
      const cs205Row = adminReportRes.body.data.rows.find(
        (r: { subjectId: string }) => r.subjectId === 'sub-cs205',
      );
      expect(cs302Row).toMatchObject({ exactPercentage: 0, marks: 0, totalLectures: 5 });
      expect(cs205Row).toMatchObject({ exactPercentage: 100, marks: 5, totalLectures: 1 });

      // Case 7 (35% -> 1 mark): Record 14 more lectures in sub-cs205 (total 20 lectures), stu-01 Present in 6 more (total 7/20 = 35%)
      for (let idx = 2; idx <= 20; idx++) {
        const day = String(idx).padStart(2, '0');
        const present = idx <= 7 ? ['stu-01'] : ['stu-08'];
        const r = await recordLecture(
          faculty,
          'asg-3',
          `2026-11-${day}`,
          `idem-cs205-${idx}`,
          present,
        );
        expect(r.status).toBe(201);
      }

      const check35Res = await request(app)
        .get(
          '/api/v1/reports/attendance-marks?periodId=per-2026-fall&subjectId=sub-cs205&studentId=stu-01',
        )
        .set('Cookie', admin.cookies);
      expect(check35Res.status).toBe(200);
      expect(check35Res.body.data.rows[0]).toMatchObject({
        totalLectures: 20,
        attendedLectures: 7,
        absentLectures: 13,
        exactPercentage: 35,
        marks: 1,
      });

      // Security check: faculty cannot query unassigned subjects (sub-ece204 belongs to fac-3)
      const forbiddenRes = await request(app)
        .get('/api/v1/reports/attendance-marks?periodId=per-2026-fall&subjectId=sub-ece204')
        .set('Cookie', faculty.cookies);
      expect(forbiddenRes.status).toBe(403);
    }, 30_000);
  });
});
