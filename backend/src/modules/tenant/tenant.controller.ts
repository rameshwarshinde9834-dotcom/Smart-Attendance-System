import type { Request, Response } from 'express';
import { asyncHandler } from '@/common/asyncHandler.js';
import { UnauthorizedError } from '@/common/errors.js';
import { sendSuccess } from '@/common/httpResponse.js';
import { updateTenantConfigSchema } from '@/modules/tenant/tenant.schema.js';
import { tenantService } from '@/modules/tenant/tenant.service.js';

export const tenantController = {
  getPublicInfo: asyncHandler(async (req: Request, res: Response) => {
    const tenantId = typeof req.query.tenantId === 'string' ? req.query.tenantId : undefined;
    const info = await tenantService.getPublicInfo(tenantId);
    sendSuccess(res, { institution: info });
  }),

  getCurrent: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) {
      throw new UnauthorizedError('Authentication required');
    }
    const tenant = await tenantService.getCurrentTenant(req.auth.tenantContext);
    sendSuccess(res, {
      institution: tenant,
      role: req.auth.membership.role,
    });
  }),

  updateConfig: asyncHandler(async (req: Request, res: Response) => {
    if (!req.auth) {
      throw new UnauthorizedError('Authentication required');
    }
    const dto = updateTenantConfigSchema.parse(req.body);
    const correlationId =
      typeof res.locals.requestId === 'string' ? res.locals.requestId : 'req-unknown';

    const updated = await tenantService.updateCurrentConfig(
      req.auth.tenantContext,
      {
        id: req.auth.user._id.toString(),
        name: req.auth.user.name,
        role: req.auth.membership.role,
      },
      dto,
      correlationId,
    );

    sendSuccess(res, { institution: updated });
  }),
};
