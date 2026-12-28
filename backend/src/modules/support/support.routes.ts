import type { Request, Response } from 'express';
import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '@/common/asyncHandler.js';
import { UnauthorizedError } from '@/common/errors.js';
import { sendSuccess } from '@/common/httpResponse.js';
import type { AppConfig } from '@/config/env.js';
import { createRequireAuth, createRequireCsrf } from '@/modules/auth/auth.middleware.js';
import { supportRepository } from '@/modules/support/support.repository.js';

const createSupportTicketSchema = z.object({
  category: z.string().trim().min(2, 'Issue category is required').max(120),
  description: z
    .string()
    .trim()
    .min(5, 'Please provide a brief description (at least 5 characters)')
    .max(2000),
});

function toSupportView(doc: {
  id: string;
  createdAtIso: string;
  role: 'admin' | 'faculty';
  actorName: string;
  category: string;
  description: string;
  status: 'Open' | 'Resolved';
}) {
  return {
    id: doc.id,
    createdAt: doc.createdAtIso,
    role: doc.role,
    actorName: doc.actorName,
    category: doc.category,
    description: doc.description,
    status: doc.status,
  };
}

export function createSupportRouter(config: AppConfig): Router {
  const router = Router();
  const requireAuth = createRequireAuth(config);
  const requireCsrf = createRequireCsrf(config);

  router.get(
    '/',
    requireAuth,
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.auth) throw new UnauthorizedError('Authentication required');
      const actorFilter =
        req.auth.membership.role === 'faculty' ? req.auth.user._id.toString() : undefined;
      const docs = await supportRepository.listByTenant(req.auth.tenantContext, actorFilter);
      sendSuccess(res, { tickets: docs.map(toSupportView) });
    }),
  );

  router.post(
    '/',
    requireAuth,
    requireCsrf,
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.auth) throw new UnauthorizedError('Authentication required');
      const dto = createSupportTicketSchema.parse(req.body);
      const created = await supportRepository.createTicket(req.auth.tenantContext, {
        actorId: req.auth.user._id.toString(),
        actorName: req.auth.user.name,
        role: req.auth.membership.role,
        category: dto.category,
        description: dto.description,
        createdAtIso: new Date().toISOString(),
      });
      sendSuccess(res, { ticket: toSupportView(created) }, 201);
    }),
  );

  return router;
}
