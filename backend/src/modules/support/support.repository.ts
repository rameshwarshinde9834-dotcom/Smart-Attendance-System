import type { TenantContext } from '@/common/tenantContext.js';
import { scopeFilterByTenant } from '@/common/tenantContext.js';
import { generateRecordId } from '@/modules/academic/academic.repository.js';
import type { MembershipRole } from '@/modules/auth/membership.model.js';
import {
  SupportTicketModel,
  type SupportTicketDocument,
} from '@/modules/support/supportTicket.model.js';

export const supportRepository = {
  async listByTenant(tenantCtx: TenantContext, actorId?: string): Promise<SupportTicketDocument[]> {
    const base: Record<string, unknown> = {};
    if (actorId) base.actorId = actorId;
    const filter = scopeFilterByTenant(tenantCtx, base);
    return SupportTicketModel.find(filter).sort({ createdAt: -1 }).exec();
  },

  async createTicket(
    tenantCtx: TenantContext,
    input: {
      id?: string;
      actorId: string;
      actorName: string;
      role: MembershipRole;
      category: string;
      description: string;
      status?: 'Open' | 'Resolved';
      createdAtIso: string;
    },
  ): Promise<SupportTicketDocument> {
    const scoped = scopeFilterByTenant(tenantCtx, {});
    return SupportTicketModel.create({
      tenantId: scoped.tenantId,
      id: input.id ?? generateRecordId('SUP'),
      actorId: input.actorId,
      actorName: input.actorName,
      role: input.role,
      category: input.category.trim(),
      description: input.description.trim(),
      status: input.status ?? 'Open',
      createdAtIso: input.createdAtIso,
    });
  },

  async upsertSeedTicket(
    tenantCtx: TenantContext,
    input: {
      id: string;
      actorId: string;
      actorName: string;
      role: MembershipRole;
      category: string;
      description: string;
      status: 'Open' | 'Resolved';
      createdAtIso: string;
    },
  ): Promise<void> {
    const scoped = scopeFilterByTenant(tenantCtx, { id: input.id });
    await SupportTicketModel.findOneAndUpdate(
      scoped,
      {
        $setOnInsert: {
          tenantId: scoped.tenantId,
          id: input.id,
          actorId: input.actorId,
          actorName: input.actorName,
          role: input.role,
          category: input.category,
          description: input.description,
          status: input.status,
          createdAtIso: input.createdAtIso,
        },
      },
      { upsert: true, new: true },
    ).exec();
  },
};
