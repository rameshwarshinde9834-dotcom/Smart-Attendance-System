# Backend Modules Convention

Business modules will be added individually under `src/modules/<module-name>/` in subsequent phases.

Recommended per-module structure (create only the layers each module actually requires):

```text
src/modules/<module-name>/
  <module>.routes.ts       # Express router registered in src/routes/index.ts
  <module>.controller.ts   # HTTP request/response handling & schema validation
  <module>.service.ts      # Business rules and cross-repository coordination
  <module>.repository.ts   # Tenant-scoped Mongoose persistence (uses scopeFilterByTenant)
  <module>.model.ts        # Mongoose schema & compound indexes (with tenantId)
  <module>.schema.ts       # Zod request/response validation schemas
```

Module boundaries:
- Each module owns its data models and exposes a service interface to other modules.
- All tenant-owned persistence must enforce `TenantContext` via `@/common/tenantContext.js`.
