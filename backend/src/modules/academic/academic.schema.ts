import { z } from 'zod';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoCalendarDate(value: string): boolean {
  if (!DATE_REGEX.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

const isoDateString = z
  .string()
  .trim()
  .refine(isValidIsoCalendarDate, 'Date must be a valid YYYY-MM-DD calendar date');

export const createAcademicPeriodSchema = z
  .object({
    name: z.string().trim().min(2, 'Period name is required').max(120),
    code: z
      .string()
      .trim()
      .min(2, 'Period code is required')
      .max(32)
      .transform((v) => v.toUpperCase()),
    startDate: isoDateString,
    endDate: isoDateString,
    status: z.enum(['Draft', 'Active']).optional().default('Draft'),
  })
  .refine((data) => data.startDate < data.endDate, {
    message: 'End date must be strictly after start date',
    path: ['endDate'],
  });

export const updateAcademicPeriodStatusSchema = z.object({
  status: z.enum(['Active', 'Draft', 'Closed', 'Archived']),
});

export const createClassDivisionSchema = z.object({
  periodId: z.string().trim().min(1, 'Academic period is required'),
  name: z.string().trim().min(2, 'Class name is required').max(120),
  division: z.string().trim().min(1, 'Division is required').max(40),
  department: z.string().trim().min(2, 'Department is required').max(120),
  academicYear: z.string().trim().min(4, 'Academic year is required').max(40),
  yearLevel: z.enum(['FY', 'SY', 'TY']).optional(),
  coordinatorName: z.string().trim().min(2, 'Coordinator name is required').max(120),
  status: z.enum(['Active', 'Inactive']).optional().default('Active'),
});

export const updateClassDivisionSchema = z
  .object({
    name: z.string().trim().min(2, 'Class name must be at least 2 characters').max(120).optional(),
    division: z.string().trim().min(1, 'Division cannot be empty').max(40).optional(),
    department: z.string().trim().min(2, 'Department cannot be empty').max(120).optional(),
    academicYear: z.string().trim().min(4, 'Academic year cannot be empty').max(40).optional(),
    yearLevel: z.enum(['FY', 'SY', 'TY']).optional(),
    coordinatorName: z
      .string()
      .trim()
      .min(2, 'Coordinator name cannot be empty')
      .max(120)
      .optional(),
    status: z.enum(['Active', 'Inactive']).optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.division !== undefined ||
      data.department !== undefined ||
      data.academicYear !== undefined ||
      data.yearLevel !== undefined ||
      data.coordinatorName !== undefined ||
      data.status !== undefined,
    { message: 'At least one class field must be provided' },
  );

export const createSubjectSchema = z
  .object({
    periodId: z.string().trim().min(1, 'Academic period is required'),
    code: z
      .string()
      .trim()
      .min(2, 'Subject code is required')
      .max(32)
      .transform((v) => v.toUpperCase()),
    name: z.string().trim().min(2, 'Subject name is required').max(150),
    department: z.string().trim().min(2, 'Department is required').max(120),
    credits: z.coerce.number().min(0, 'Credits cannot be negative').max(30),
    plannedLectures: z.coerce
      .number()
      .int('Planned lectures must be a whole number')
      .min(0, 'Planned lectures cannot be negative')
      .max(500)
      .optional(),
    assignedClassIds: z.array(z.string().trim().min(1)).optional().default([]),
    status: z.enum(['Active', 'Inactive']).optional().default('Active'),
  })
  .transform((data) => ({
    ...data,
    plannedLectures:
      data.plannedLectures !== undefined ? data.plannedLectures : Math.round(data.credits * 15),
  }));

export const updateSubjectSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(2, 'Subject code must be at least 2 characters')
      .max(32)
      .transform((v) => v.toUpperCase())
      .optional(),
    name: z
      .string()
      .trim()
      .min(2, 'Subject name must be at least 2 characters')
      .max(150)
      .optional(),
    department: z.string().trim().min(2, 'Department cannot be empty').max(120).optional(),
    credits: z.coerce.number().min(0, 'Credits cannot be negative').max(30).optional(),
    plannedLectures: z.coerce
      .number()
      .int('Planned lectures must be a whole number')
      .min(0, 'Planned lectures cannot be negative')
      .max(500)
      .optional(),
    assignedClassIds: z.array(z.string().trim().min(1)).optional(),
    status: z.enum(['Active', 'Inactive']).optional(),
  })
  .refine(
    (data) =>
      data.code !== undefined ||
      data.name !== undefined ||
      data.department !== undefined ||
      data.credits !== undefined ||
      data.plannedLectures !== undefined ||
      data.assignedClassIds !== undefined ||
      data.status !== undefined,
    { message: 'At least one subject field must be provided' },
  );

export type CreateAcademicPeriodDto = z.infer<typeof createAcademicPeriodSchema>;
export type UpdateAcademicPeriodStatusDto = z.infer<typeof updateAcademicPeriodStatusSchema>;
export type CreateClassDivisionDto = z.infer<typeof createClassDivisionSchema>;
export type UpdateClassDivisionDto = z.infer<typeof updateClassDivisionSchema>;
export type CreateSubjectDto = z.infer<typeof createSubjectSchema>;
export type UpdateSubjectDto = z.infer<typeof updateSubjectSchema>;
