import type { Request, Response } from 'express';
import { asyncHandler } from '@/common/asyncHandler.js';
import { BadRequestError, UnauthorizedError } from '@/common/errors.js';
import { sendSuccess } from '@/common/httpResponse.js';
import {
  correctAttendanceSchema,
  submitLectureSessionSchema,
} from '@/modules/attendance/attendance.schema.js';
import { attendanceService } from '@/modules/attendance/attendance.service.js';

function getRequestId(res: Response): string {
  return typeof res.locals.requestId === 'string' ? res.locals.requestId : 'req-unknown';
}

function getActor(req: Request) {
  if (!req.auth) {
    throw new UnauthorizedError('Authentication required');
  }
  return {
    id: req.auth.user._id.toString(),
    name: req.auth.user.name,
    role: req.auth.membership.role,
  };
}

export const attendanceController = {
  listSessions: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const periodId = typeof req.query.periodId === 'string' ? req.query.periodId : undefined;
    const facultyId = typeof req.query.facultyId === 'string' ? req.query.facultyId : undefined;
    const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId : undefined;
    const classId = typeof req.query.classId === 'string' ? req.query.classId : undefined;
    const date = typeof req.query.date === 'string' ? req.query.date : undefined;
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;

    const sessions = await attendanceService.listSessions(
      req.auth.tenantContext,
      req.auth.membership.role,
      req.auth.membership.facultyId ?? undefined,
      { periodId, facultyId, subjectId, classId, date, startDate, endDate },
    );
    sendSuccess(res, { sessions });
  }),

  getSessionById: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const sessionId = req.params.id?.trim();
    if (!sessionId) throw new BadRequestError('Session id is required');

    const session = await attendanceService.getSessionById(
      req.auth.tenantContext,
      sessionId,
      req.auth.membership.role,
      req.auth.membership.facultyId ?? undefined,
    );
    sendSuccess(res, { session });
  }),

  getByIdempotencyKey: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const key = req.params.key?.trim();
    if (!key) throw new BadRequestError('Idempotency key is required');

    const session = await attendanceService.getSessionByIdempotencyKey(
      req.auth.tenantContext,
      key,
      req.auth.membership.role,
      req.auth.membership.facultyId ?? undefined,
    );
    sendSuccess(res, { found: Boolean(session), session });
  }),

  submitSession: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const dto = submitLectureSessionSchema.parse(req.body);
    const result = await attendanceService.submitSession(
      req.auth.tenantContext,
      dto,
      getActor(req),
      req.auth.membership.facultyId ?? undefined,
      getRequestId(res),
    );
    sendSuccess(res, result, result.idempotentReplay ? 200 : 201);
  }),

  correctOutcome: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const sessionId = req.params.id?.trim();
    if (!sessionId) throw new BadRequestError('Session id is required');

    const dto = correctAttendanceSchema.parse(req.body);
    const session = await attendanceService.correctOutcome(
      req.auth.tenantContext,
      sessionId,
      dto,
      getActor(req),
      req.auth.membership.facultyId ?? undefined,
      getRequestId(res),
    );
    sendSuccess(res, { session });
  }),

  deleteSession: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const sessionId = req.params.id?.trim();
    if (!sessionId) throw new BadRequestError('Session id is required');

    const reasonRaw =
      typeof req.body?.reason === 'string'
        ? req.body.reason
        : typeof req.query.reason === 'string'
          ? req.query.reason
          : undefined;

    const result = await attendanceService.deleteSession(
      req.auth.tenantContext,
      sessionId,
      getActor(req),
      req.auth.membership.facultyId ?? undefined,
      getRequestId(res),
      reasonRaw,
    );
    sendSuccess(res, result);
  }),
};
