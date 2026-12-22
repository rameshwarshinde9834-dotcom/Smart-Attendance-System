import { z } from 'zod';

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Email or Employee ID is required'),
  password: z.string().min(1, 'Password is required'),
  tenantId: z.string().trim().min(1).optional(),
  rememberDevice: z.boolean().optional().default(false),
});

export const recoveryRequestSchema = z.object({
  email: z.string().trim().email('Please enter a valid institutional email address'),
  tenantId: z.string().trim().min(1).optional(),
});

export const recoveryConfirmSchema = z.object({
  token: z.string().trim().min(1, 'Recovery token is required'),
  newPassword: z
    .string()
    .min(8, 'New password must be at least 8 characters long')
    .max(128, 'Password cannot exceed 128 characters'),
});

export const updateMembershipSchema = z
  .object({
    role: z.enum(['admin', 'faculty']).optional(),
    status: z.enum(['Active', 'Suspended', 'Deactivated']).optional(),
    reason: z.string().trim().min(3, 'Audit reason must be at least 3 characters'),
  })
  .refine((data) => data.role !== undefined || data.status !== undefined, {
    message: 'At least one membership field (role or status) must be provided',
  });

export type LoginDto = z.infer<typeof loginSchema>;
export type RecoveryRequestDto = z.infer<typeof recoveryRequestSchema>;
export type RecoveryConfirmDto = z.infer<typeof recoveryConfirmSchema>;
export type UpdateMembershipDto = z.infer<typeof updateMembershipSchema>;
