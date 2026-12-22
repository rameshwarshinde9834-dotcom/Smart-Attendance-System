import { NotFoundError } from '@/common/errors.js';
import type { TenantContext } from '@/common/tenantContext.js';
import { auditService } from '@/modules/audit/audit.service.js';
import type { TenantDocument } from '@/modules/tenant/tenant.model.js';
import {
  tenantRepository,
  type UpdateTenantConfigInput,
} from '@/modules/tenant/tenant.repository.js';

export interface PublicTenantInfo {
  tenantId: string;
  name: string;
  campus: string;
  timezone: string;
}

export interface TenantConfigView {
  tenantId: string;
  name: string;
  campus: string;
  timezone: string;
  attendanceThresholdPercent: number;
  inactivityTimeoutMinutes: number;
  creditTrackingEnabled: boolean;
}

export function toTenantConfigView(doc: TenantDocument): TenantConfigView {
  return {
    tenantId: doc.tenantId,
    name: doc.name,
    campus: doc.campus,
    timezone: doc.timezone,
    attendanceThresholdPercent: doc.config.attendanceThresholdPercent,
    inactivityTimeoutMinutes: doc.config.inactivityTimeoutMinutes,
    creditTrackingEnabled: doc.config.creditTrackingEnabled,
  };
}

export const tenantService = {
  async getPublicInfo(tenantId?: string): Promise<PublicTenantInfo> {
    const tenant = tenantId
      ? await tenantRepository.findByTenantId(tenantId)
      : await tenantRepository.findFirstActive();

    if (!tenant || tenant.status !== 'Active') {
      return {
        tenantId: 'INST-UNIV-01',
        name: 'College Attendance Platform',
        campus: 'University Campus',
        timezone: 'UTC+05:30 (IST)',
      };
    }

    return {
      tenantId: tenant.tenantId,
      name: tenant.name,
      campus: tenant.campus,
      timezone: tenant.timezone,
    };
  },

  async getCurrentTenant(tenantCtx: TenantContext): Promise<TenantConfigView> {
    const tenant = await tenantRepository.findByTenantId(tenantCtx.tenantId);
    if (!tenant) {
      throw new NotFoundError('Tenant institution not found');
    }
    return toTenantConfigView(tenant);
  },

  async updateCurrentConfig(
    tenantCtx: TenantContext,
    actor: { id: string; name: string; role: string },
    patch: UpdateTenantConfigInput,
    correlationId: string,
  ): Promise<TenantConfigView> {
    const existing = await tenantRepository.findByTenantId(tenantCtx.tenantId);
    if (!existing) {
      throw new NotFoundError('Tenant institution not found');
    }

    const updated = await tenantRepository.updateConfig(tenantCtx, patch);
    if (!updated) {
      throw new NotFoundError('Tenant institution not found');
    }

    await auditService.recordEvent({
      tenantId: updated.tenantId,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role === 'admin' ? 'College Admin' : actor.role,
      action: 'Academic Setup Changed',
      entityType: 'TenantConfig',
      entityId: updated.tenantId,
      beforeSummary: `Threshold ${existing.config.attendanceThresholdPercent}% · Timeout ${existing.config.inactivityTimeoutMinutes}m · CreditTracking ${existing.config.creditTrackingEnabled}`,
      afterSummary: `Threshold ${updated.config.attendanceThresholdPercent}% · Timeout ${updated.config.inactivityTimeoutMinutes}m · CreditTracking ${updated.config.creditTrackingEnabled}`,
      reason: 'Updated institution policy settings',
      correlationId,
      outcome: 'success',
    });

    return toTenantConfigView(updated);
  },
};
