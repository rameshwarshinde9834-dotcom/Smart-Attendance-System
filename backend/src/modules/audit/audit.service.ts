import { getLogger } from '@/common/logger.js';
import type { TenantContext } from '@/common/tenantContext.js';
import {
  auditRepository,
  type AppendAuditEventInput,
  type ListAuditEventsFilter,
} from '@/modules/audit/audit.repository.js';

export interface AuditEventView {
  id: string;
  tenantId: string;
  timestamp: string;
  actorId: string | null;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  beforeSummary: string;
  afterSummary: string;
  reason: string;
  correlationId: string;
  outcome: 'success' | 'failure' | 'denied';
}

function toAuditEventView(doc: {
  _id: { toString(): string };
  tenantId: string;
  createdAt: Date;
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
  outcome: 'success' | 'failure' | 'denied';
}): AuditEventView {
  return {
    id: doc._id.toString(),
    tenantId: doc.tenantId,
    timestamp: doc.createdAt.toISOString(),
    actorId: doc.actorId ?? null,
    actorName: doc.actorName,
    actorRole: doc.actorRole,
    action: doc.action,
    entityType: doc.entityType,
    entityId: doc.entityId,
    beforeSummary: doc.beforeSummary,
    afterSummary: doc.afterSummary,
    reason: doc.reason,
    correlationId: doc.correlationId,
    outcome: doc.outcome,
  };
}

export const auditService = {
  async recordEvent(input: AppendAuditEventInput): Promise<AuditEventView | null> {
    try {
      const created = await auditRepository.append(input);
      return toAuditEventView(created);
    } catch (error) {
      getLogger().error(
        { err: error, action: input.action, tenantId: input.tenantId },
        'Failed to persist audit event',
      );
      return null;
    }
  },

  async listEvents(
    tenantCtx: TenantContext,
    filters: ListAuditEventsFilter = {},
  ): Promise<AuditEventView[]> {
    const docs = await auditRepository.listByTenant(tenantCtx, filters);
    return docs.map(toAuditEventView);
  },
};
