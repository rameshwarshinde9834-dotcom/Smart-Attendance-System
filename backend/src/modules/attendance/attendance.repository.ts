import mongoose from 'mongoose';
import type { TenantContext } from '@/common/tenantContext.js';
import { scopeFilterByTenant } from '@/common/tenantContext.js';
import { generateRecordId } from '@/modules/academic/academic.repository.js';
import {
  AttendanceRecordModel,
  type AttendanceOutcome,
  type AttendanceRecordDocument,
} from '@/modules/attendance/attendanceRecord.model.js';
import {
  LectureSessionModel,
  type LectureSessionDocument,
  type LectureSessionStatus,
} from '@/modules/attendance/lectureSession.model.js';
import type { StudentStatus } from '@/modules/students/student.model.js';

export interface AttendanceRowInput {
  studentId: string;
  rollNo: string;
  studentName: string;
  studentStatusAtTime: StudentStatus;
  outcome: AttendanceOutcome;
}

export interface CreateSessionInput {
  id?: string;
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
  status?: LectureSessionStatus;
  submittedAt: string;
  updatedAtIso: string;
  rosterSnapshot: AttendanceRowInput[];
}

function isUnsupportedTransactionError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : '';
  return (
    message.includes('Transaction numbers are only allowed on a replica set member') ||
    message.includes('sessions are not supported')
  );
}

export const attendanceRepository = {
  async listSessions(
    tenantCtx: TenantContext,
    filters: {
      periodId?: string;
      facultyId?: string;
      subjectId?: string;
      classId?: string;
      date?: string;
      startDate?: string;
      endDate?: string;
    } = {},
  ): Promise<LectureSessionDocument[]> {
    const base: Record<string, unknown> = {};
    if (filters.periodId) base.periodId = filters.periodId;
    if (filters.facultyId) base.facultyId = filters.facultyId;
    if (filters.subjectId) base.subjectId = filters.subjectId;
    if (filters.classId) base.classId = filters.classId;
    if (filters.date) {
      base.date = filters.date;
    } else if (filters.startDate || filters.endDate) {
      base.date = {
        ...(filters.startDate ? { $gte: filters.startDate } : {}),
        ...(filters.endDate ? { $lte: filters.endDate } : {}),
      };
    }

    const filter = scopeFilterByTenant(tenantCtx, base);
    return LectureSessionModel.find(filter).sort({ date: -1, submittedAt: -1 }).exec();
  },

  async findSessionById(
    tenantCtx: TenantContext,
    id: string,
  ): Promise<LectureSessionDocument | null> {
    const filter = scopeFilterByTenant(tenantCtx, { id });
    return LectureSessionModel.findOne(filter).exec();
  },

  async findSessionByIdempotencyKey(
    tenantCtx: TenantContext,
    idempotencyKey: string,
  ): Promise<LectureSessionDocument | null> {
    const filter = scopeFilterByTenant(tenantCtx, { idempotencyKey });
    return LectureSessionModel.findOne(filter).exec();
  },

  async findSessionBySessionKey(
    tenantCtx: TenantContext,
    sessionKey: string,
  ): Promise<LectureSessionDocument | null> {
    const filter = scopeFilterByTenant(tenantCtx, { sessionKey });
    return LectureSessionModel.findOne(filter).exec();
  },

  async listRecordsForSessions(
    tenantCtx: TenantContext,
    sessionIds: string[],
  ): Promise<AttendanceRecordDocument[]> {
    if (sessionIds.length === 0) return [];
    const filter = scopeFilterByTenant(tenantCtx, { sessionId: { $in: sessionIds } });
    return AttendanceRecordModel.find(filter).sort({ rollNo: 1 }).exec();
  },

  async findRecord(
    tenantCtx: TenantContext,
    sessionId: string,
    studentId: string,
  ): Promise<AttendanceRecordDocument | null> {
    const filter = scopeFilterByTenant(tenantCtx, { sessionId, studentId });
    return AttendanceRecordModel.findOne(filter).exec();
  },

  async commitSessionAtomic(
    tenantCtx: TenantContext,
    input: CreateSessionInput,
  ): Promise<{ session: LectureSessionDocument; records: AttendanceRecordDocument[] }> {
    const scoped = scopeFilterByTenant(tenantCtx, {});
    const sessionId = input.id ?? generateRecordId('ses');

    const sessionPayload = {
      tenantId: scoped.tenantId,
      id: sessionId,
      sessionKey: input.sessionKey,
      idempotencyKey: input.idempotencyKey,
      periodId: input.periodId,
      assignmentId: input.assignmentId,
      facultyId: input.facultyId,
      facultyName: input.facultyName,
      subjectId: input.subjectId,
      subjectCode: input.subjectCode,
      subjectName: input.subjectName,
      classId: input.classId,
      className: input.className,
      date: input.date,
      timeSlot: input.timeSlot,
      room: input.room,
      status: input.status ?? 'Saved',
      submittedAt: input.submittedAt,
      updatedAtIso: input.updatedAtIso,
    };

    const recordsPayload = input.rosterSnapshot.map((row) => ({
      tenantId: scoped.tenantId,
      sessionId,
      studentId: row.studentId,
      rollNo: row.rollNo,
      studentName: row.studentName,
      studentStatusAtTime: row.studentStatusAtTime,
      outcome: row.outcome,
      periodId: input.periodId,
      classId: input.classId,
      subjectId: input.subjectId,
      facultyId: input.facultyId,
      date: input.date,
    }));

    // Attempt replica-set transaction first; fall back to compensating rollback on standalone MongoDB
    const mongoSession = await mongoose.startSession();
    try {
      let createdSession: LectureSessionDocument | null = null;
      let createdRecords: AttendanceRecordDocument[] = [];

      await mongoSession.withTransaction(async () => {
        const [ses] = await LectureSessionModel.create([sessionPayload], {
          session: mongoSession,
        });
        createdSession = ses!;
        createdRecords = await AttendanceRecordModel.insertMany(recordsPayload, {
          session: mongoSession,
          ordered: true,
        });
      });

      if (createdSession) {
        return { session: createdSession, records: createdRecords };
      }
    } catch (err) {
      if (!isUnsupportedTransactionError(err)) {
        await mongoSession.endSession();
        throw err;
      }
    } finally {
      await mongoSession.endSession().catch(() => undefined);
    }

    // Standalone MongoDB fallback with compensating rollback
    const createdSession = await LectureSessionModel.create(sessionPayload);
    try {
      const createdRecords = await AttendanceRecordModel.insertMany(recordsPayload, {
        ordered: true,
      });
      return { session: createdSession, records: createdRecords };
    } catch (error) {
      await AttendanceRecordModel.deleteMany({
        tenantId: scoped.tenantId,
        sessionId,
      })
        .exec()
        .catch(() => undefined);
      await LectureSessionModel.deleteOne({
        tenantId: scoped.tenantId,
        id: sessionId,
      })
        .exec()
        .catch(() => undefined);
      throw error;
    }
  },

  async upsertSeedSession(tenantCtx: TenantContext, input: CreateSessionInput): Promise<void> {
    const scoped = scopeFilterByTenant(tenantCtx, { id: input.id });
    const existing = await LectureSessionModel.findOne(scoped).exec();
    if (existing) return;

    await this.commitSessionAtomic(tenantCtx, input);
  },

  async updateOutcomeAndMarkCorrected(
    tenantCtx: TenantContext,
    sessionId: string,
    studentId: string,
    newOutcome: AttendanceOutcome,
    updatedAtIso: string,
  ): Promise<{ session: LectureSessionDocument; records: AttendanceRecordDocument[] } | null> {
    const recordFilter = scopeFilterByTenant(tenantCtx, { sessionId, studentId });
    const updatedRecord = await AttendanceRecordModel.findOneAndUpdate(
      recordFilter,
      { $set: { outcome: newOutcome } },
      { new: true, runValidators: true },
    ).exec();

    if (!updatedRecord) {
      return null;
    }

    const sessionFilter = scopeFilterByTenant(tenantCtx, { id: sessionId });
    const updatedSession = await LectureSessionModel.findOneAndUpdate(
      sessionFilter,
      { $set: { status: 'Corrected', updatedAtIso } },
      { new: true, runValidators: true },
    ).exec();

    if (!updatedSession) {
      return null;
    }

    const records = await this.listRecordsForSessions(tenantCtx, [sessionId]);
    return { session: updatedSession, records };
  },

  async deleteSessionAtomic(
    tenantCtx: TenantContext,
    sessionId: string,
  ): Promise<{ deletedSession: LectureSessionDocument; deletedRecordsCount: number } | null> {
    const existing = await this.findSessionById(tenantCtx, sessionId);
    if (!existing) {
      return null;
    }

    const sessionFilter = scopeFilterByTenant(tenantCtx, { id: sessionId });
    const recordFilter = scopeFilterByTenant(tenantCtx, { sessionId });

    // Attempt replica-set transaction first; fall back to compensating sequential deletion on standalone MongoDB
    const mongoSession = await mongoose.startSession();
    try {
      let deletedRecordsCount = 0;
      let deletedSession: LectureSessionDocument | null = null;

      await mongoSession.withTransaction(async () => {
        const recRes = await AttendanceRecordModel.deleteMany(recordFilter, {
          session: mongoSession,
        }).exec();
        deletedRecordsCount = recRes.deletedCount ?? 0;

        deletedSession = await LectureSessionModel.findOneAndDelete(sessionFilter, {
          session: mongoSession,
        }).exec();
      });

      if (deletedSession) {
        return { deletedSession, deletedRecordsCount };
      }
    } catch (err) {
      if (!isUnsupportedTransactionError(err)) {
        await mongoSession.endSession();
        throw err;
      }
    } finally {
      await mongoSession.endSession().catch(() => undefined);
    }

    const recRes = await AttendanceRecordModel.deleteMany(recordFilter).exec();
    const deletedSession = await LectureSessionModel.findOneAndDelete(sessionFilter).exec();
    if (!deletedSession) {
      return null;
    }

    return {
      deletedSession,
      deletedRecordsCount: recRes.deletedCount ?? 0,
    };
  },
};
