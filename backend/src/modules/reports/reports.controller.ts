import type { Request, Response } from 'express';
import { z } from 'zod';
import { asyncHandler } from '@/common/asyncHandler.js';
import { UnauthorizedError } from '@/common/errors.js';
import { sendSuccess } from '@/common/httpResponse.js';
import { reportsService } from '@/modules/reports/reports.service.js';

const exportLogSchema = z.object({
  reportType: z.string().trim().min(2).max(120),
  rowCount: z.coerce.number().int().min(0),
  filterSummary: z.string().trim().min(1).max(400),
});

const drilldownQuerySchema = z.object({
  periodId: z.string().trim().min(1),
  facultyId: z.string().trim().min(1).optional(),
  subjectId: z.string().trim().min(1).optional(),
  classId: z.string().trim().min(1).optional(),
  academicYear: z.enum(['FY', 'SY', 'TY']).optional(),
  startDate: z.string().trim().optional(),
  endDate: z.string().trim().optional(),
});

const attendanceMarksQuerySchema = z.object({
  periodId: z.string().trim().min(1).optional(),
  subjectId: z.string().trim().min(1).optional(),
  classId: z.string().trim().min(1).optional(),
  division: z.string().trim().min(1).optional(),
  studentId: z.string().trim().min(1).optional(),
  search: z.string().trim().max(120).optional(),
  lowAttendanceOnly: z.enum(['true', 'false']).optional(),
  lowAttendanceThreshold: z.coerce.number().min(0).max(100).optional(),
  startDate: z.string().trim().optional(),
  endDate: z.string().trim().optional(),
});

const restoreBackupSchema = z.object({
  confirmRestore: z.boolean(),
  institution: z.object({ tenantId: z.string().optional() }).passthrough().optional(),
  periods: z.array(z.record(z.unknown())).optional(),
  classes: z.array(z.record(z.unknown())).optional(),
  subjects: z.array(z.record(z.unknown())).optional(),
  assignments: z.array(z.record(z.unknown())).optional(),
  students: z.array(z.record(z.unknown())).optional(),
  sessions: z.array(z.record(z.unknown())).optional(),
  supportTickets: z.array(z.record(z.unknown())).optional(),
});

function getRequestId(res: Response): string {
  return typeof res.locals.requestId === 'string' ? res.locals.requestId : 'req-unknown';
}

function getActor(req: Request) {
  if (!req.auth) throw new UnauthorizedError('Authentication required');
  return {
    id: req.auth.user._id.toString(),
    name: req.auth.user.name,
    role: req.auth.membership.role,
  };
}

export const reportsController = {
  getOversight: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const yearRaw = typeof req.query.academicYear === 'string' ? req.query.academicYear : undefined;
    const academicYear =
      yearRaw === 'FY' || yearRaw === 'SY' || yearRaw === 'TY' ? yearRaw : undefined;
    const report = await reportsService.getOversightReport(req.auth.tenantContext, {
      periodId: typeof req.query.periodId === 'string' ? req.query.periodId : undefined,
      department: typeof req.query.department === 'string' ? req.query.department : undefined,
      facultyId: typeof req.query.facultyId === 'string' ? req.query.facultyId : undefined,
      subjectId: typeof req.query.subjectId === 'string' ? req.query.subjectId : undefined,
      classId: typeof req.query.classId === 'string' ? req.query.classId : undefined,
      academicYear,
      date: typeof req.query.date === 'string' ? req.query.date : undefined,
      startDate: typeof req.query.startDate === 'string' ? req.query.startDate : undefined,
      endDate: typeof req.query.endDate === 'string' ? req.query.endDate : undefined,
    });
    sendSuccess(res, report);
  }),

  getDrilldown: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const query = drilldownQuerySchema.parse(req.query);
    const drilldown = await reportsService.getDrilldownReport(req.auth.tenantContext, query);
    sendSuccess(res, drilldown);
  }),

  getAttendanceAndMarks: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const query = attendanceMarksQuerySchema.parse(req.query);
    const role = req.auth.membership.role === 'admin' ? 'admin' : 'faculty';
    const result = await reportsService.getAttendanceAndMarksReport(
      req.auth.tenantContext,
      {
        role,
        facultyId: req.auth.membership.facultyId ?? undefined,
      },
      {
        periodId: query.periodId,
        subjectId: query.subjectId,
        classId: query.classId,
        division: query.division,
        studentId: query.studentId,
        search: query.search,
        lowAttendanceOnly: query.lowAttendanceOnly === 'true',
        lowAttendanceThreshold: query.lowAttendanceThreshold,
        startDate: query.startDate,
        endDate: query.endDate,
      },
    );
    sendSuccess(res, result);
  }),

  logExport: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const dto = exportLogSchema.parse(req.body);
    await reportsService.logExport(req.auth.tenantContext, getActor(req), dto, getRequestId(res));
    sendSuccess(res, { logged: true }, 201);
  }),

  exportBackup: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const backup = await reportsService.exportTenantBackup(
      req.auth.tenantContext,
      getActor(req),
      getRequestId(res),
    );
    sendSuccess(res, backup);
  }),

  restoreBackup: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const dto = restoreBackupSchema.parse(req.body);
    const result = await reportsService.restoreTenantBackup(
      req.auth.tenantContext,
      dto,
      getActor(req),
      getRequestId(res),
    );
    sendSuccess(res, result);
  }),
};
