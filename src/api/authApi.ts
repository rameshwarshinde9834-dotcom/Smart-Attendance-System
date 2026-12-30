import { apiRequest, setCsrfToken, setSessionToken } from './client';
import type { AuditEvent, AuthenticatedUser, InstitutionConfig } from '../types/attendance';

export interface PublicInstitutionInfo {
  tenantId: string;
  name: string;
  campus: string;
  timezone: string;
}

export interface SessionResponse {
  user: AuthenticatedUser & { employeeId?: string };
  tenant: InstitutionConfig;
  csrfToken: string;
  sessionToken?: string;
}

export interface ServerAuditEventDto {
  id: string;
  tenantId: string;
  timestamp: string;
  actorId: string | null;
  actorName: string;
  actorRole: string;
  action: AuditEvent['action'];
  entityType: string;
  entityId: string;
  beforeSummary: string;
  afterSummary: string;
  reason: string;
  correlationId: string;
  outcome: 'success' | 'failure' | 'denied';
}

export interface TenantMembershipDto {
  userId: string;
  name: string;
  email: string;
  userStatus: string;
  role: 'admin' | 'faculty';
  membershipStatus: 'Active' | 'Suspended' | 'Deactivated';
  employeeId?: string;
  title: string;
  department?: string;
  facultyId?: string;
  lastLoginAt: string | null;
}

export async function fetchPublicTenant(): Promise<PublicInstitutionInfo> {
  const data = await apiRequest<{ institution: PublicInstitutionInfo }>('/tenants/public');
  return data.institution;
}

export async function fetchCurrentSession(): Promise<SessionResponse> {
  const data = await apiRequest<SessionResponse>('/auth/me');
  setCsrfToken(data.csrfToken);
  return data;
}

export async function loginWithCredentials(params: {
  identifier: string;
  password: string;
  rememberDevice: boolean;
}): Promise<SessionResponse> {
  const data = await apiRequest<SessionResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  setCsrfToken(data.csrfToken);
  if (data.sessionToken) {
    setSessionToken(data.sessionToken);
  }
  return data;
}

export async function logoutSession(): Promise<void> {
  try {
    await apiRequest<{ loggedOut: boolean }>('/auth/logout', { method: 'POST' });
  } finally {
    setCsrfToken(null);
    setSessionToken(null);
  }
}

export async function expireSelfSession(): Promise<void> {
  try {
    await apiRequest<{ expired: boolean }>('/auth/session/expire-self', { method: 'POST' });
  } finally {
    setCsrfToken(null);
    setSessionToken(null);
  }
}

export async function requestCredentialRecovery(email: string): Promise<{ message: string }> {
  return apiRequest<{ message: string }>('/auth/recovery/request', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function confirmCredentialRecovery(params: {
  token: string;
  newPassword: string;
}): Promise<{ message: string }> {
  return apiRequest<{ message: string }>('/auth/recovery/confirm', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function updateTenantConfigApi(patch: {
  attendanceThresholdPercent?: number;
  inactivityTimeoutMinutes?: number;
  creditTrackingEnabled?: boolean;
}): Promise<InstitutionConfig> {
  const data = await apiRequest<{ institution: InstitutionConfig }>('/tenants/current/config', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return data.institution;
}

export async function fetchAuthAuditEvents(limit = 50): Promise<AuditEvent[]> {
  const data = await apiRequest<{ events: ServerAuditEventDto[] }>(
    `/auth/audit-events?limit=${limit}`,
  );
  return data.events.map((evt) => ({
    id: evt.id,
    timestamp: evt.timestamp,
    actorName: evt.actorName,
    actorRole: evt.actorRole,
    action: evt.action,
    targetEntity: evt.entityType === 'TenantConfig' ? 'Institution Config' : evt.entityId,
    targetId: evt.entityId,
    beforeSummary: evt.beforeSummary,
    afterSummary: evt.afterSummary,
    reason: evt.reason,
    correlationId: evt.correlationId,
  }));
}

export async function fetchTenantMemberships(): Promise<TenantMembershipDto[]> {
  const data = await apiRequest<{ memberships: TenantMembershipDto[] }>('/auth/memberships');
  return data.memberships;
}

export async function updateTenantMembership(
  userId: string,
  patch: { role?: 'admin' | 'faculty'; status?: 'Active' | 'Suspended' | 'Deactivated'; reason: string },
): Promise<TenantMembershipDto> {
  const data = await apiRequest<{ membership: TenantMembershipDto }>(
    `/auth/memberships/${encodeURIComponent(userId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    },
  );
  return data.membership;
}
