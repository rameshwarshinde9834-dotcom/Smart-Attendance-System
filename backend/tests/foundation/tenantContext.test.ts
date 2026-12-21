import { describe, expect, it } from 'vitest';
import { ForbiddenError } from '@/common/errors.js';
import { requireTenantContext, scopeFilterByTenant } from '@/common/tenantContext.js';

describe('Tenant isolation foundation helpers', () => {
  it('returns verified tenant context when tenantId is non-empty', () => {
    const ctx = requireTenantContext({ tenantId: ' tenant-abc ', actorId: 'user-1' });
    expect(ctx).toEqual({ tenantId: 'tenant-abc', actorId: 'user-1' });
  });

  it('rejects missing or blank tenant context', () => {
    expect(() => requireTenantContext(null)).toThrowError(ForbiddenError);
    expect(() => requireTenantContext(undefined)).toThrowError(ForbiddenError);
    expect(() => requireTenantContext({ tenantId: '   ' })).toThrowError(ForbiddenError);
  });

  it('injects tenantId into query filters', () => {
    const scoped = scopeFilterByTenant({ tenantId: 'tenant-1' }, { status: 'Active' });
    expect(scoped).toEqual({ status: 'Active', tenantId: 'tenant-1' });
  });

  it('rejects cross-tenant filter overrides', () => {
    expect(() =>
      scopeFilterByTenant({ tenantId: 'tenant-1' }, { tenantId: 'tenant-2', status: 'Active' }),
    ).toThrowError(ForbiddenError);
  });
});
