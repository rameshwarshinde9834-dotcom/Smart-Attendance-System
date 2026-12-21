import { ForbiddenError } from '@/common/errors.js';

/**
 * Verified tenant context passed into tenant-scoped repository operations.
 * Must always originate from server-side authentication and membership verification.
 */
export interface TenantContext {
  tenantId: string;
  actorId?: string;
}

/**
 * Validates that a non-empty tenant context is present before executing tenant-scoped data access.
 */
export function requireTenantContext(context: TenantContext | null | undefined): TenantContext {
  const tenantId = context?.tenantId?.trim();
  if (!tenantId) {
    throw new ForbiddenError('Verified tenant context is required for tenant-scoped operations');
  }
  return {
    tenantId,
    ...(context?.actorId ? { actorId: context.actorId } : {}),
  };
}

/**
 * Enforces mandatory tenantId scoping on a database query filter.
 * Rejects attempts to query across a mismatched tenantId.
 */
export function scopeFilterByTenant<TFilter extends Record<string, unknown>>(
  context: TenantContext | null | undefined,
  filter: TFilter = {} as TFilter,
): TFilter & { tenantId: string } {
  const verified = requireTenantContext(context);

  if (
    'tenantId' in filter &&
    filter.tenantId !== undefined &&
    filter.tenantId !== verified.tenantId
  ) {
    throw new ForbiddenError('Cross-tenant query scope mismatch is prohibited');
  }

  return {
    ...filter,
    tenantId: verified.tenantId,
  };
}
