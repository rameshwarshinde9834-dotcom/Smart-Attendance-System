import { z } from 'zod';

export const updateTenantConfigSchema = z
  .object({
    attendanceThresholdPercent: z.number().int().min(1).max(100).optional(),
    inactivityTimeoutMinutes: z.number().int().min(1).max(1440).optional(),
    creditTrackingEnabled: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.attendanceThresholdPercent !== undefined ||
      data.inactivityTimeoutMinutes !== undefined ||
      data.creditTrackingEnabled !== undefined,
    { message: 'At least one configuration field must be provided' },
  );

export type UpdateTenantConfigDto = z.infer<typeof updateTenantConfigSchema>;
