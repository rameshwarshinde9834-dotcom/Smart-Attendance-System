import type { TenantContext } from '@/common/tenantContext.js';
import { requireTenantContext } from '@/common/tenantContext.js';
import { TenantModel, type TenantDocument } from '@/modules/tenant/tenant.model.js';

export interface CreateTenantInput {
  tenantId: string;
  name: string;
  campus: string;
  timezone?: string;
  status?: 'Active' | 'Suspended' | 'Closed';
  config?: {
    attendanceThresholdPercent?: number;
    inactivityTimeoutMinutes?: number;
    creditTrackingEnabled?: boolean;
  };
}

export interface UpdateTenantConfigInput {
  attendanceThresholdPercent?: number;
  inactivityTimeoutMinutes?: number;
  creditTrackingEnabled?: boolean;
}

export const tenantRepository = {
  async findByTenantId(tenantId: string): Promise<TenantDocument | null> {
    return TenantModel.findOne({ tenantId: tenantId.trim().toUpperCase() }).exec();
  },

  async findFirstActive(): Promise<TenantDocument | null> {
    return TenantModel.findOne({ status: 'Active' }).sort({ createdAt: 1 }).exec();
  },

  async upsertTenant(input: CreateTenantInput): Promise<TenantDocument> {
    const normalizedId = input.tenantId.trim().toUpperCase();
    return TenantModel.findOneAndUpdate(
      { tenantId: normalizedId },
      {
        $setOnInsert: {
          tenantId: normalizedId,
          name: input.name.trim(),
          campus: input.campus.trim(),
          timezone: input.timezone ?? 'UTC+05:30 (IST)',
          status: input.status ?? 'Active',
          config: {
            attendanceThresholdPercent: input.config?.attendanceThresholdPercent ?? 75,
            inactivityTimeoutMinutes: input.config?.inactivityTimeoutMinutes ?? 30,
            creditTrackingEnabled: input.config?.creditTrackingEnabled ?? true,
          },
        },
      },
      { upsert: true, new: true },
    ).exec();
  },

  async updateConfig(
    tenantCtx: TenantContext,
    patch: UpdateTenantConfigInput,
  ): Promise<TenantDocument | null> {
    const { tenantId } = requireTenantContext(tenantCtx);
    const updateFields: Record<string, unknown> = {};

    if (patch.attendanceThresholdPercent !== undefined) {
      updateFields['config.attendanceThresholdPercent'] = patch.attendanceThresholdPercent;
    }
    if (patch.inactivityTimeoutMinutes !== undefined) {
      updateFields['config.inactivityTimeoutMinutes'] = patch.inactivityTimeoutMinutes;
    }
    if (patch.creditTrackingEnabled !== undefined) {
      updateFields['config.creditTrackingEnabled'] = patch.creditTrackingEnabled;
    }

    return TenantModel.findOneAndUpdate(
      { tenantId },
      { $set: updateFields },
      { new: true, runValidators: true },
    ).exec();
  },
};
