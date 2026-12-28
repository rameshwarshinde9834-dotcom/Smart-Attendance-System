import type { Request, Response } from 'express';
import { asyncHandler } from '@/common/asyncHandler.js';
import { BadRequestError, UnauthorizedError } from '@/common/errors.js';
import { sendSuccess } from '@/common/httpResponse.js';
import type { StudentStatus } from '@/modules/students/student.model.js';
import {
  createStudentSchema,
  importStudentCommitSchema,
  previewStudentCsvSchema,
  updateStudentSchema,
} from '@/modules/students/student.schema.js';
import { studentService } from '@/modules/students/student.service.js';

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

function parseStudentStatus(value: unknown): StudentStatus | undefined {
  if (value === undefined) return undefined;
  if (value === 'Active' || value === 'Transferred' || value === 'Inactive') return value;
  throw new BadRequestError('status filter must be "Active", "Transferred", or "Inactive"');
}

export const studentController = {
  listStudents: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const periodId = typeof req.query.periodId === 'string' ? req.query.periodId : undefined;
    const classId = typeof req.query.classId === 'string' ? req.query.classId : undefined;
    const status = parseStudentStatus(req.query.status);

    const students = await studentService.listStudents(
      req.auth.tenantContext,
      req.auth.membership.role,
      req.auth.membership.facultyId ?? undefined,
      { periodId, classId, status },
    );
    sendSuccess(res, { students });
  }),

  createStudent: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const dto = createStudentSchema.parse(req.body);
    const student = await studentService.createStudent(
      req.auth.tenantContext,
      dto,
      getActor(req),
      getRequestId(res),
    );
    sendSuccess(res, { student }, 201);
  }),

  updateStudent: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const studentId = req.params.id?.trim();
    if (!studentId) throw new BadRequestError('Student id is required');

    const dto = updateStudentSchema.parse(req.body);
    const student = await studentService.updateStudent(
      req.auth.tenantContext,
      studentId,
      dto,
      getActor(req),
      getRequestId(res),
    );
    sendSuccess(res, { student });
  }),

  previewCsv: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const dto = previewStudentCsvSchema.parse(req.body);
    const preview = await studentService.previewStudentCsv(
      req.auth.tenantContext,
      dto.periodId,
      dto.csvText,
    );
    sendSuccess(res, { preview });
  }),

  importStudents: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) throw new UnauthorizedError('Authentication required');
    const dto = importStudentCommitSchema.parse(req.body);
    const result = await studentService.importStudents(
      req.auth.tenantContext,
      dto,
      getActor(req),
      getRequestId(res),
    );
    sendSuccess(res, result, 201);
  }),
};
