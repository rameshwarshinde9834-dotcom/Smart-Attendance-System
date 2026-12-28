import { z } from 'zod';

export const createFacultySchema = z.object({
  employeeId: z
    .string()
    .trim()
    .min(2, 'Employee ID is required')
    .max(32)
    .transform((v) => v.toUpperCase()),
  name: z.string().trim().min(2, 'Full name is required').max(120),
  email: z
    .string()
    .trim()
    .email('Valid institutional email is required')
    .transform((v) => v.toLowerCase()),
  department: z.string().trim().min(2, 'Department is required').max(120),
  title: z.string().trim().min(2, 'Title is required').max(120),
  mobile: z.string().trim().max(30).optional(),
  password: z.string().min(8, 'Initial password must be at least 8 characters').max(128).optional(),
});

export const updateFacultySchema = z
  .object({
    name: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120).optional(),
    email: z
      .string()
      .trim()
      .email('Valid institutional email is required')
      .transform((v) => v.toLowerCase())
      .optional(),
    department: z.string().trim().min(2, 'Department cannot be empty').max(120).optional(),
    title: z.string().trim().min(2, 'Title cannot be empty').max(120).optional(),
    mobile: z.string().trim().max(30).optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.email !== undefined ||
      data.department !== undefined ||
      data.title !== undefined ||
      data.mobile !== undefined,
    { message: 'At least one faculty field must be provided' },
  );

export const updateFacultyStatusSchema = z.object({
  status: z.enum(['Active', 'Deactivated']),
  reason: z.string().trim().min(3, 'Audit reason must be at least 3 characters').max(300),
});

export const previewFacultyCsvSchema = z.object({
  csvText: z.string().trim().min(1, 'CSV content is required').max(200_000),
});

export const importFacultyRowSchema = z.object({
  employeeId: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .transform((v) => v.toUpperCase()),
  name: z.string().trim().min(2).max(120),
  email: z
    .string()
    .trim()
    .email()
    .transform((v) => v.toLowerCase()),
  department: z.string().trim().min(2).max(120),
  title: z.string().trim().min(2).max(120).optional().default('Assistant Professor'),
  mobile: z.string().trim().max(30).optional(),
  subjectName: z.string().trim().max(150).optional(),
  credits: z.coerce.number().min(0).max(30).optional(),
  password: z.string().min(6).max(128).optional(),
});

export const importFacultyCommitSchema = z
  .object({
    csvText: z.string().trim().min(1).max(200_000).optional(),
    rows: z.array(importFacultyRowSchema).max(500).optional(),
  })
  .refine((data) => data.csvText !== undefined || data.rows !== undefined, {
    message: 'Either csvText or rows must be provided',
  });

export const createAssignmentSchema = z.object({
  periodId: z.string().trim().min(1, 'Academic period is required'),
  facultyId: z.string().trim().min(1, 'Faculty member is required'),
  subjectId: z.string().trim().min(1, 'Active subject is required'),
  classId: z.string().trim().min(1, 'Active class division is required'),
  room: z.string().trim().min(1, 'Room or hall is required').max(100),
  timeSlot: z.string().trim().min(1, 'Time slot is required').max(100),
});

export type CreateFacultyDto = z.infer<typeof createFacultySchema>;
export type UpdateFacultyDto = z.infer<typeof updateFacultySchema>;
export type UpdateFacultyStatusDto = z.infer<typeof updateFacultyStatusSchema>;
export type PreviewFacultyCsvDto = z.infer<typeof previewFacultyCsvSchema>;
export type ImportFacultyRowDto = z.infer<typeof importFacultyRowSchema>;
export type ImportFacultyCommitDto = z.infer<typeof importFacultyCommitSchema>;
export type CreateAssignmentDto = z.infer<typeof createAssignmentSchema>;
