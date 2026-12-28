import type { Request, Response } from 'express';
import { asyncHandler } from '@/common/asyncHandler.js';
import { BadRequestError, UnauthorizedError } from '@/common/errors.js';
import { sendSuccess } from '@/common/httpResponse.js';
import {
  createAcademicPeriodSchema,
  createClassDivisionSchema,
  createSubjectSchema,
  updateAcademicPeriodStatusSchema,
  updateClassDivisionSchema,
  updateSubjectSchema,
} from '@/modules/academic/academic.schema.js';
import { academicService } from '@/modules/academic/academic.service.js';
import type { ActiveStatus } from '@/modules/academic/classDivision.model.js';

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

function parseActiveStatusQuery(value: unknown): ActiveStatus | undefined {
  if (value === undefined) return undefined;
  if (value === 'Active' || value === 'Inactive') return value;
  throw new BadRequestError('status filter must be "Active" or "Inactive"');
}

export const academicController = {
  getSetupOverview: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const periodId = typeof req.query.periodId === 'string' ? req.query.periodId : undefined;
    const overview = await academicService.getSetupOverview(req.auth.tenantContext, { periodId });
    sendSuccess(res, overview);
  }),

  listPeriods: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const periods = await academicService.listPeriods(req.auth.tenantContext);
    sendSuccess(res, { periods });
  }),

  createPeriod: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const dto = createAcademicPeriodSchema.parse(req.body);
    const period = await academicService.createPeriod(
      req.auth.tenantContext,
      dto,
      getActor(req),
      getRequestId(res),
    );
    sendSuccess(res, { period }, 201);
  }),

  updatePeriodStatus: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const periodId = req.params.id?.trim();
    if (!periodId) throw new BadRequestError('Academic period id is required');

    const dto = updateAcademicPeriodStatusSchema.parse(req.body);
    const period = await academicService.updatePeriodStatus(
      req.auth.tenantContext,
      periodId,
      dto.status,
      getActor(req),
      getRequestId(res),
    );
    sendSuccess(res, { period });
  }),

  listClasses: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const periodId = typeof req.query.periodId === 'string' ? req.query.periodId : undefined;
    const status = parseActiveStatusQuery(req.query.status);
    const classes = await academicService.listClasses(req.auth.tenantContext, {
      periodId,
      status,
    });
    sendSuccess(res, { classes });
  }),

  createClass: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const dto = createClassDivisionSchema.parse(req.body);
    const classDivision = await academicService.createClass(
      req.auth.tenantContext,
      dto,
      getActor(req),
      getRequestId(res),
    );
    sendSuccess(res, { classDivision }, 201);
  }),

  updateClass: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const classId = req.params.id?.trim();
    if (!classId) throw new BadRequestError('Class division id is required');

    const dto = updateClassDivisionSchema.parse(req.body);
    const classDivision = await academicService.updateClass(
      req.auth.tenantContext,
      classId,
      dto,
      getActor(req),
      getRequestId(res),
    );
    sendSuccess(res, { classDivision });
  }),

  listSubjects: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const periodId = typeof req.query.periodId === 'string' ? req.query.periodId : undefined;
    const status = parseActiveStatusQuery(req.query.status);
    const subjects = await academicService.listSubjects(req.auth.tenantContext, {
      periodId,
      status,
    });
    sendSuccess(res, { subjects });
  }),

  createSubject: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const dto = createSubjectSchema.parse(req.body);
    const subject = await academicService.createSubject(
      req.auth.tenantContext,
      dto,
      getActor(req),
      getRequestId(res),
    );
    sendSuccess(res, { subject }, 201);
  }),

  updateSubject: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const subjectId = req.params.id?.trim();
    if (!subjectId) throw new BadRequestError('Subject id is required');

    const dto = updateSubjectSchema.parse(req.body);
    const subject = await academicService.updateSubject(
      req.auth.tenantContext,
      subjectId,
      dto,
      getActor(req),
      getRequestId(res),
    );
    sendSuccess(res, { subject });
  }),
};
