import type { TenantContext } from '@/common/tenantContext.js';
import { scopeFilterByTenant } from '@/common/tenantContext.js';
import { AuditEventModel, type AuditEventDocument } from '@/modules/audit/audit.model.js';

export interface AppendAuditEventInput {
  tenantId: string;
  actorId?: string | null;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  beforeSummary: string;
  afterSummary: string;
  reason: string;
  correlationId: string;
  outcome?: 'success' | 'failure' | 'denied';
}

export interface ListAuditEventsFilter {
  entityType?: string;
  action?: string;
  limit?: number;
}

/**
 * Append-only audit repository. Updates and deletes are intentionally omitted.
 */
export const auditRepository = {
  async append(input: AppendAuditEventInput): Promise<AuditEventDocument> {
    const doc = await AuditEventModel.create({
      tenantId: input.tenantId,
      actorId: input.actorId ?? null,
      actorName: input.actorName,
      actorRole: input.actorRole,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      beforeSummary: input.beforeSummary,
      afterSummary: input.afterSummary,
      reason: input.reason,
      correlationId: input.correlationId,
      outcome: input.outcome ?? 'success',
    });
    return doc;
  },

  async listByTenant(
    tenantCtx: TenantContext,
    filters: ListAuditEventsFilter = {},
  ): Promise<AuditEventDocument[]> {
    const baseFilter: Record<string, unknown> = {};
    if (filters.entityType) {
      baseFilter.entityType = filters.entityType;
    }
    if (filters.action) {
      baseFilter.action = filters.action;
    }

    const scopedFilter = scopeFilterByTenant(tenantCtx, baseFilter);
    const limit = Math.min(Math.max(filters.limit ?? 50, 1), 200);

    return AuditEventModel.find(scopedFilter).sort({ createdAt: -1 }).limit(limit).lean().exec();
  },
};
