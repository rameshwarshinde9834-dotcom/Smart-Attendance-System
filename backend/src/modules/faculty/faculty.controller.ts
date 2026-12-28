import type { Request, Response } from 'express';
import { asyncHandler } from '@/common/asyncHandler.js';
import { BadRequestError, UnauthorizedError } from '@/common/errors.js';
import { sendSuccess } from '@/common/httpResponse.js';
import {
  createAssignmentSchema,
  createFacultySchema,
  importFacultyCommitSchema,
  previewFacultyCsvSchema,
  updateFacultySchema,
  updateFacultyStatusSchema,
} from '@/modules/faculty/faculty.schema.js';
import { facultyService } from '@/modules/faculty/faculty.service.js';
import type { FacultyAssignmentStatus } from '@/modules/faculty/facultyAssignment.model.js';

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

function parseAssignmentStatus(value: unknown): FacultyAssignmentStatus | undefined {
  if (value === undefined) return undefined;
  if (value === 'Active' || value === 'Ended') return value;
  throw new BadRequestError('status filter must be "Active" or "Ended"');
}

export const facultyController = {
  getOverview: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const periodId = typeof req.query.periodId === 'string' ? req.query.periodId : undefined;
    const overview = await facultyService.getOverview(
      req.auth.tenantContext,
      req.auth.membership.role,
      req.auth.membership.facultyId ?? undefined,
      periodId,
    );
    sendSuccess(res, overview);
  }),

  listFaculty: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const faculty = await facultyService.listFaculty(req.auth.tenantContext);
    sendSuccess(res, { faculty });
  }),

  createFaculty: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const dto = createFacultySchema.parse(req.body);
    const result = await facultyService.createFaculty(
      req.auth.tenantContext,
      dto,
      getActor(req),
      getRequestId(res),
    );
    sendSuccess(res, result, 201);
  }),

  updateFaculty: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const facultyId = req.params.id?.trim();
    if (!facultyId) throw new BadRequestError('Faculty id is required');

    const dto = updateFacultySchema.parse(req.body);
    const faculty = await facultyService.updateFaculty(
      req.auth.tenantContext,
      facultyId,
      dto,
      getActor(req),
      getRequestId(res),
    );
    sendSuccess(res, { faculty });
  }),

  updateFacultyStatus: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const facultyId = req.params.id?.trim();
    if (!facultyId) throw new BadRequestError('Faculty id is required');

    const dto = updateFacultyStatusSchema.parse(req.body);
    const faculty = await facultyService.updateFacultyStatus(
      req.auth.tenantContext,
      facultyId,
      dto,
      getActor(req),
      getRequestId(res),
    );
    sendSuccess(res, { faculty });
  }),

  previewCsv: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const dto = previewFacultyCsvSchema.parse(req.body);
    const preview = await facultyService.previewFacultyCsv(req.auth.tenantContext, dto.csvText);
    sendSuccess(res, { preview });
  }),

  importFaculty: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const dto = importFacultyCommitSchema.parse(req.body);
    const result = await facultyService.importFaculty(
      req.auth.tenantContext,
      dto,
      getActor(req),
      getRequestId(res),
    );
    sendSuccess(res, result, 201);
  }),

  listAssignments: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const periodId = typeof req.query.periodId === 'string' ? req.query.periodId : undefined;
    const facultyId = typeof req.query.facultyId === 'string' ? req.query.facultyId : undefined;
    const status = parseAssignmentStatus(req.query.status);

    const assignments = await facultyService.listAssignments(
      req.auth.tenantContext,
      req.auth.membership.role,
      req.auth.membership.facultyId ?? undefined,
      { periodId, facultyId, status },
    );
    sendSuccess(res, { assignments });
  }),

  createAssignment: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const dto = createAssignmentSchema.parse(req.body);
    const assignment = await facultyService.createAssignment(
      req.auth.tenantContext,
      dto,
      getActor(req),
      getRequestId(res),
    );
    sendSuccess(res, { assignment }, 201);
  }),

  endAssignment: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const assignmentId = req.params.id?.trim();
    if (!assignmentId) throw new BadRequestError('Assignment id is required');

    const assignment = await facultyService.endAssignment(
      req.auth.tenantContext,
      assignmentId,
      getActor(req),
      getRequestId(res),
    );
    sendSuccess(res, { assignment });
  }),
};
