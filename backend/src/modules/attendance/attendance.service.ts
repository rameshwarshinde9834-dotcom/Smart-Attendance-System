import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '@/common/errors.js';
import type { TenantContext } from '@/common/tenantContext.js';
import { academicRepository } from '@/modules/academic/academic.repository.js';
import type { AuditActor } from '@/modules/academic/academic.service.js';
import {
  attendanceRepository,
  type AttendanceRowInput,
} from '@/modules/attendance/attendance.repository.js';
import type {
  CorrectAttendanceDto,
  SubmitLectureSessionDto,
} from '@/modules/attendance/attendance.schema.js';
import type {
  AttendanceOutcome,
  AttendanceRecordDocument,
} from '@/modules/attendance/attendanceRecord.model.js';
import type {
  LectureSessionDocument,
  LectureSessionStatus,
} from '@/modules/attendance/lectureSession.model.js';
import { auditService } from '@/modules/audit/audit.service.js';
import type { MembershipRole } from '@/modules/auth/membership.model.js';
import { facultyRepository } from '@/modules/faculty/faculty.repository.js';
import { studentRepository } from '@/modules/students/student.repository.js';
import { tenantRepository } from '@/modules/tenant/tenant.repository.js';

export interface LectureSessionView {
  id: string;
  sessionKey: string;
  idempotencyKey: string;
  periodId: string;
  assignmentId: string;
  facultyId: string;
  facultyName: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  classId: string;
  className: string;
  date: string;
  timeSlot: string;
  room: string;
  status: LectureSessionStatus;
  submittedAt: string;
  updatedAt: string;
  rosterSnapshot: AttendanceRowInput[];
}

export function buildSessionKey(
  periodId: string,
  classId: string,
  subjectId: string,
  date: string,
  timeSlot: string,
): string {
  return `${periodId}::${classId}::${subjectId}::${date}::${timeSlot}`;
}

function toSessionView(
  session: LectureSessionDocument,
  records: AttendanceRecordDocument[],
): LectureSessionView {
  return {
    id: session.id,
    sessionKey: session.sessionKey,
    idempotencyKey: session.idempotencyKey,
    periodId: session.periodId,
    assignmentId: session.assignmentId,
    facultyId: session.facultyId,
    facultyName: session.facultyName,
    subjectId: session.subjectId,
    subjectCode: session.subjectCode,
    subjectName: session.subjectName,
    classId: session.classId,
    className: session.className,
    date: session.date,
    timeSlot: session.timeSlot,
    room: session.room,
    status: session.status,
    submittedAt: session.submittedAt,
    updatedAt: session.updatedAtIso,
    rosterSnapshot: records.map((r) => ({
      studentId: r.studentId,
      rollNo: r.rollNo,
      studentName: r.studentName,
      studentStatusAtTime: r.studentStatusAtTime,
      outcome: r.outcome,
    })),
  };
}

function isMongoDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 11000
  );
}

export const attendanceService = {
  async hydrateSessions(
    tenantCtx: TenantContext,
    sessions: LectureSessionDocument[],
  ): Promise<LectureSessionView[]> {
    if (sessions.length === 0) return [];
    const sessionIds = sessions.map((s) => s.id);
    const records = await attendanceRepository.listRecordsForSessions(tenantCtx, sessionIds);

    const bySessionId = new Map<string, AttendanceRecordDocument[]>();
    for (const rec of records) {
      const list = bySessionId.get(rec.sessionId) ?? [];
      list.push(rec);
      bySessionId.set(rec.sessionId, list);
    }

    return sessions.map((ses) => toSessionView(ses, bySessionId.get(ses.id) ?? []));
  },

  async listSessions(
    tenantCtx: TenantContext,
    actorRole: MembershipRole,
    actorFacultyId?: string,
    filters: {
      periodId?: string;
      facultyId?: string;
      subjectId?: string;
      classId?: string;
      date?: string;
      startDate?: string;
      endDate?: string;
    } = {},
  ): Promise<LectureSessionView[]> {
    const effectiveFilters =
      actorRole === 'faculty'
        ? {
            ...filters,
            facultyId: actorFacultyId ?? '__none__',
          }
        : filters;

    const sessions = await attendanceRepository.listSessions(tenantCtx, effectiveFilters);
    return this.hydrateSessions(tenantCtx, sessions);
  },

  async getSessionById(
    tenantCtx: TenantContext,
    sessionId: string,
    actorRole: MembershipRole,
    actorFacultyId?: string,
  ): Promise<LectureSessionView> {
    const session = await attendanceRepository.findSessionById(tenantCtx, sessionId);
    if (!session) {
      throw new NotFoundError('Lecture session not found');
    }

    if (actorRole === 'faculty' && session.facultyId !== actorFacultyId) {
      throw new ForbiddenError('You are not authorized to view sessions outside your assignments');
    }

    const records = await attendanceRepository.listRecordsForSessions(tenantCtx, [session.id]);
    return toSessionView(session, records);
  },

  async getSessionByIdempotencyKey(
    tenantCtx: TenantContext,
    idempotencyKey: string,
    actorRole: MembershipRole,
    actorFacultyId?: string,
  ): Promise<LectureSessionView | null> {
    const session = await attendanceRepository.findSessionByIdempotencyKey(
      tenantCtx,
      idempotencyKey,
    );
    if (!session) {
      return null;
    }

    if (actorRole === 'faculty' && session.facultyId !== actorFacultyId) {
      throw new ForbiddenError('You are not authorized to view this session');
    }

    const records = await attendanceRepository.listRecordsForSessions(tenantCtx, [session.id]);
    return toSessionView(session, records);
  },

  async submitSession(
    tenantCtx: TenantContext,
    dto: SubmitLectureSessionDto,
    actor: AuditActor,
    actorFacultyId: string | undefined,
    correlationId: string,
  ): Promise<{ session: LectureSessionView; idempotentReplay: boolean }> {
    const assignment = await facultyRepository.findAssignmentById(tenantCtx, dto.assignmentId);
    if (!assignment || assignment.status !== 'Active') {
      throw new ForbiddenError('No active faculty assignment exists for this selection');
    }

    if (actor.role === 'faculty' && assignment.facultyId !== actorFacultyId) {
      throw new ForbiddenError('You are not assigned to this class and subject');
    }

    // 1. Check idempotency key first so safe retries return the already-committed session
    const idempExisting = await attendanceRepository.findSessionByIdempotencyKey(
      tenantCtx,
      dto.idempotencyKey,
    );
    if (idempExisting) {
      const records = await attendanceRepository.listRecordsForSessions(tenantCtx, [
        idempExisting.id,
      ]);
      return { session: toSessionView(idempExisting, records), idempotentReplay: true };
    }

    // 2. Verify active academic period, faculty, subject, and class division
    const [period, faculty, subject, classDiv, tenant] = await Promise.all([
      academicRepository.findPeriodById(tenantCtx, assignment.periodId),
      facultyRepository.findFacultyByFacultyId(tenantCtx, assignment.facultyId),
      academicRepository.findSubjectById(tenantCtx, assignment.subjectId),
      academicRepository.findClassById(tenantCtx, assignment.classId),
      tenantRepository.findByTenantId(tenantCtx.tenantId),
    ]);

    if (
      !period ||
      period.status !== 'Active' ||
      !faculty ||
      faculty.status !== 'Active' ||
      !subject ||
      subject.status !== 'Active' ||
      !classDiv ||
      classDiv.status !== 'Active'
    ) {
      throw new ConflictError(
        'Assignment, faculty, subject, class, or academic period is no longer active',
      );
    }

    // 3. Duplicate lecture session check by institution sessionKey (FR-ATT-04)
    const sessionKey = buildSessionKey(
      assignment.periodId,
      assignment.classId,
      assignment.subjectId,
      dto.date,
      assignment.timeSlot,
    );
    const duplicate = await attendanceRepository.findSessionBySessionKey(tenantCtx, sessionKey);
    if (duplicate) {
      const records = await attendanceRepository.listRecordsForSessions(tenantCtx, [duplicate.id]);
      throw new ConflictError(
        `An attendance session for ${subject.code} (${classDiv.name} - ${classDiv.division}) on ${dto.date} (${assignment.timeSlot}) has already been recorded.`,
        {
          code: 'DUPLICATE_SESSION',
          session: toSessionView(duplicate, records),
        },
      );
    }

    // 3b. Enforce planned lecture credit limit when creditTrackingEnabled is active
    if (tenant?.config.creditTrackingEnabled && subject.plannedLectures > 0) {
      const existingForSubjectClass = await attendanceRepository.listSessions(tenantCtx, {
        periodId: assignment.periodId,
        subjectId: assignment.subjectId,
        classId: assignment.classId,
      });
      if (existingForSubjectClass.length >= subject.plannedLectures) {
        throw new ConflictError(
          `Lecture limit reached for ${subject.code} (${existingForSubjectClass.length}/${subject.plannedLectures} planned lectures conducted).`,
          {
            code: 'LECTURE_LIMIT_REACHED',
            plannedLectures: subject.plannedLectures,
            conductedLectures: existingForSubjectClass.length,
          },
        );
      }
    }

    // 4. Validate active eligible roster (FR-STU-05, FR-ATT-02, FR-ATT-03)
    const activeRoster = await studentRepository.listStudents(tenantCtx, {
      periodId: assignment.periodId,
      classId: assignment.classId,
      status: 'Active',
    });

    if (activeRoster.length === 0) {
      throw new BadRequestError(
        'Cannot submit attendance: the assigned class has zero active students in the roster.',
      );
    }

    const submittedOutcomeMap = new Map<string, AttendanceOutcome>();
    for (const item of dto.rosterSnapshot) {
      if (submittedOutcomeMap.has(item.studentId)) {
        throw new BadRequestError(`Duplicate attendance entry for student ${item.studentId}`);
      }
      submittedOutcomeMap.set(item.studentId, item.outcome);
    }

    const missingStudents = activeRoster.filter((st) => !submittedOutcomeMap.has(st.id));
    if (missingStudents.length > 0) {
      throw new BadRequestError(
        `${missingStudents.length} eligible student(s) remain unmarked. Every active student must be marked Present or Absent.`,
        { unmarkedStudentIds: missingStudents.map((s) => s.id) },
      );
    }

    const activeIdSet = new Set(activeRoster.map((st) => st.id));
    for (const submittedId of submittedOutcomeMap.keys()) {
      if (!activeIdSet.has(submittedId)) {
        throw new BadRequestError(
          `Student "${submittedId}" is not in the active eligible roster for this class.`,
        );
      }
    }

    const snapshotRows: AttendanceRowInput[] = activeRoster.map((st) => ({
      studentId: st.id,
      rollNo: st.rollNo,
      studentName: st.name,
      studentStatusAtTime: st.status,
      outcome: submittedOutcomeMap.get(st.id)!,
    }));

    const nowIso = new Date().toISOString();

    let committed: Awaited<ReturnType<typeof attendanceRepository.commitSessionAtomic>>;
    try {
      committed = await attendanceRepository.commitSessionAtomic(tenantCtx, {
        sessionKey,
        idempotencyKey: dto.idempotencyKey,
        periodId: assignment.periodId,
        assignmentId: assignment.id,
        facultyId: faculty.facultyId ?? assignment.facultyId,
        facultyName: faculty.userId.name,
        subjectId: subject.id,
        subjectCode: subject.code,
        subjectName: subject.name,
        classId: classDiv.id,
        className: `${classDiv.name} - ${classDiv.division}`,
        date: dto.date,
        timeSlot: assignment.timeSlot,
        room: assignment.room,
        status: 'Saved',
        submittedAt: nowIso,
        updatedAtIso: nowIso,
        rosterSnapshot: snapshotRows,
      });
    } catch (error) {
      if (isMongoDuplicateKeyError(error)) {
        const retryExisting = await attendanceRepository.findSessionByIdempotencyKey(
          tenantCtx,
          dto.idempotencyKey,
        );
        if (retryExisting) {
          const records = await attendanceRepository.listRecordsForSessions(tenantCtx, [
            retryExisting.id,
          ]);
          return { session: toSessionView(retryExisting, records), idempotentReplay: true };
        }
        const dupExisting = await attendanceRepository.findSessionBySessionKey(
          tenantCtx,
          sessionKey,
        );
        if (dupExisting) {
          const records = await attendanceRepository.listRecordsForSessions(tenantCtx, [
            dupExisting.id,
          ]);
          throw new ConflictError(
            `An attendance session for ${subject.code} (${classDiv.name} - ${classDiv.division}) on ${dto.date} (${assignment.timeSlot}) has already been recorded.`,
            {
              code: 'DUPLICATE_SESSION',
              session: toSessionView(dupExisting, records),
            },
          );
        }
      }
      throw error;
    }

    const presentCount = snapshotRows.filter((r) => r.outcome === 'Present').length;
    await auditService.recordEvent({
      tenantId: tenantCtx.tenantId,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role === 'admin' ? 'College Admin' : 'Faculty',
      action: 'Attendance Submitted',
      entityType: 'LectureSession',
      entityId: committed.session.id,
      beforeSummary: 'Unrecorded',
      afterSummary: `${presentCount}/${snapshotRows.length} Present`,
      reason: `Lecture attendance committed (${assignment.timeSlot})`,
      correlationId,
      outcome: 'success',
    });

    return {
      session: toSessionView(committed.session, committed.records),
      idempotentReplay: false,
    };
  },

  async correctOutcome(
    tenantCtx: TenantContext,
    sessionId: string,
    dto: CorrectAttendanceDto,
    actor: AuditActor,
    actorFacultyId: string | undefined,
    correlationId: string,
  ): Promise<LectureSessionView> {
    const existingSession = await attendanceRepository.findSessionById(tenantCtx, sessionId);
    if (!existingSession) {
      throw new NotFoundError('Lecture session not found');
    }

    if (actor.role === 'faculty' && existingSession.facultyId !== actorFacultyId) {
      throw new ForbiddenError(
        'You are not authorized to correct attendance outside your assigned sessions',
      );
    }

    const existingRecord = await attendanceRepository.findRecord(
      tenantCtx,
      sessionId,
      dto.studentId,
    );
    if (!existingRecord) {
      throw new NotFoundError('Student record not found in this lecture session snapshot');
    }

    const previousOutcome = existingRecord.outcome;
    const nowIso = new Date().toISOString();

    const updated = await attendanceRepository.updateOutcomeAndMarkCorrected(
      tenantCtx,
      sessionId,
      dto.studentId,
      dto.newOutcome,
      nowIso,
    );

    if (!updated) {
      throw new NotFoundError('Lecture session or student attendance record not found');
    }

    await auditService.recordEvent({
      tenantId: tenantCtx.tenantId,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role === 'admin' ? 'College Admin' : 'Faculty',
      action: 'Attendance Corrected',
      entityType: 'LectureSession',
      entityId: existingSession.id,
      beforeSummary: previousOutcome,
      afterSummary: dto.newOutcome,
      reason: dto.reason,
      correlationId,
      outcome: 'success',
    });

    return toSessionView(updated.session, updated.records);
  },

  async deleteSession(
    tenantCtx: TenantContext,
    sessionId: string,
    actor: AuditActor,
    actorFacultyId: string | undefined,
    correlationId: string,
    reason?: string,
  ): Promise<{ id: string; deletedRecordsCount: number }> {
    const existingSession = await attendanceRepository.findSessionById(tenantCtx, sessionId);
    if (!existingSession) {
      throw new NotFoundError('Lecture session not found');
    }

    if (actor.role === 'faculty' && existingSession.facultyId !== actorFacultyId) {
      throw new ForbiddenError(
        'You are not authorized to delete or cancel lectures outside your assigned sessions',
      );
    }

    const deleted = await attendanceRepository.deleteSessionAtomic(tenantCtx, sessionId);
    if (!deleted) {
      throw new NotFoundError('Lecture session not found');
    }

    await auditService.recordEvent({
      tenantId: tenantCtx.tenantId,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role === 'admin' ? 'College Admin' : 'Faculty',
      action: 'Lecture Cancelled',
      entityType: 'LectureSession',
      entityId: existingSession.id,
      beforeSummary: `${existingSession.subjectCode} (${existingSession.className}) on ${existingSession.date}`,
      afterSummary: `Deleted (${deleted.deletedRecordsCount} student records removed)`,
      reason:
        reason && reason.trim().length > 0
          ? reason.trim()
          : 'Lecture session deleted/cancelled; student attendance recalculated',
      correlationId,
      outcome: 'success',
    });

    return {
      id: existingSession.id,
      deletedRecordsCount: deleted.deletedRecordsCount,
    };
  },
};
