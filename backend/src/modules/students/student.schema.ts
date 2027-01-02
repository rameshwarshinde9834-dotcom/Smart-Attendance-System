import { z } from 'zod';

export const createStudentSchema = z.object({
  rollNo: z
    .string()
    .trim()
    .min(1, 'Roll number is required')
    .max(40, 'Roll number cannot exceed 40 characters')
    .transform((v) => v.toUpperCase()),
  name: z
    .string()
    .trim()
    .min(2, 'Student name must be at least 2 characters')
    .max(120, 'Student name cannot exceed 120 characters'),
  email: z
    .string()
    .trim()
    .email('Valid student email is required')
    .transform((v) => v.toLowerCase())
    .or(z.literal(''))
    .optional()
    .default(''),
  parentName: z.string().trim().max(120).optional().default(''),
  parentMobile: z.string().trim().max(30).optional().default(''),
  classId: z.string().trim().min(1, 'Class division is required'),
  periodId: z.string().trim().min(1, 'Academic period is required'),
  status: z.enum(['Active', 'Transferred', 'Inactive']).optional().default('Active'),
  statusNote: z.string().trim().max(300).optional().default('Regular enrollment'),
});

export const updateStudentSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Student name must be at least 2 characters')
      .max(120)
      .optional(),
    email: z
      .string()
      .trim()
      .email('Valid student email is required')
      .transform((v) => v.toLowerCase())
      .or(z.literal(''))
      .optional(),
    parentName: z.string().trim().max(120).optional(),
    parentMobile: z.string().trim().max(30).optional(),
    classId: z.string().trim().min(1).optional(),
    status: z.enum(['Active', 'Transferred', 'Inactive']).optional(),
    statusNote: z.string().trim().max(300).optional(),
    reason: z.string().trim().max(300).optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.email !== undefined ||
      data.parentName !== undefined ||
      data.parentMobile !== undefined ||
      data.classId !== undefined ||
      data.status !== undefined ||
      data.statusNote !== undefined,
    { message: 'At least one student field must be provided' },
  );

export const previewStudentCsvSchema = z.object({
  periodId: z.string().trim().min(1, 'Academic period is required'),
  csvText: z.string().trim().min(1, 'CSV content is required').max(300_000),
});

export const importStudentRowSchema = z.object({
  rollNo: z
    .string()
    .trim()
    .min(1, 'Roll number is required')
    .max(40, 'Roll number cannot exceed 40 characters')
    .transform((v) => v.toUpperCase()),
  name: z.string().trim().min(2, 'Student name must be at least 2 characters').max(120),
  email: z
    .string()
    .trim()
    .email()
    .transform((v) => v.toLowerCase())
    .or(z.literal(''))
    .optional()
    .default(''),
  parentName: z.string().trim().max(120).optional().default(''),
  parentMobile: z.string().trim().max(30).optional().default(''),
  status: z.enum(['Active', 'Transferred', 'Inactive']).optional().default('Active'),
});

export const importStudentCommitSchema = z
  .object({
    classId: z.string().trim().min(1, 'Class division is required'),
    periodId: z.string().trim().min(1, 'Academic period is required'),
    duplicatePolicy: z.enum(['skip', 'update']).optional().default('skip'),
    csvText: z.string().trim().min(1).max(300_000).optional(),
    rows: z.array(importStudentRowSchema).max(1000).optional(),
  })
  .refine((data) => data.csvText !== undefined || data.rows !== undefined, {
    message: 'Either csvText or rows must be provided',
  });

export type CreateStudentDto = z.infer<typeof createStudentSchema>;
export type UpdateStudentDto = z.infer<typeof updateStudentSchema>;
export type PreviewStudentCsvDto = z.infer<typeof previewStudentCsvSchema>;
export type ImportStudentRowDto = z.infer<typeof importStudentRowSchema>;
export type ImportStudentCommitDto = z.infer<typeof importStudentCommitSchema>;
