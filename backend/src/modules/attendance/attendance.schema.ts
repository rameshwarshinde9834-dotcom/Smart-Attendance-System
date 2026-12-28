import { z } from 'zod';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoDate(value: string): boolean {
  if (!DATE_REGEX.test(value)) return false;
  const d = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(value);
}

export const submitLectureSessionSchema = z.object({
  assignmentId: z.string().trim().min(1, 'Teaching assignment is required'),
  date: z.string().trim().refine(isValidIsoDate, 'Lecture date must be a valid YYYY-MM-DD date'),
  idempotencyKey: z.string().trim().min(4, 'Idempotency key is required').max(128),
  rosterSnapshot: z
    .array(
      z.object({
        studentId: z.string().trim().min(1),
        outcome: z.enum(['Present', 'Absent']),
      }),
    )
    .min(1, 'Attendance roster cannot be empty'),
});

export const correctAttendanceSchema = z.object({
  studentId: z.string().trim().min(1, 'Student id is required'),
  newOutcome: z.enum(['Present', 'Absent']),
  reason: z
    .string()
    .trim()
    .min(3, 'A mandatory correction reason (at least 3 characters) is required')
    .max(300),
});

export type SubmitLectureSessionDto = z.infer<typeof submitLectureSessionSchema>;
export type CorrectAttendanceDto = z.infer<typeof correctAttendanceSchema>;
