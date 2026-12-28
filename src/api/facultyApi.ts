import { apiRequest } from './client';
import type {
  CsvImportPreview,
  FacultyAssignment,
  FacultyMember,
} from '../types/attendance';
import type { FacultyCsvCandidate } from '../utils/attendanceMath';

export interface FacultyOverviewResponse {
  faculty: FacultyMember[];
  assignments: FacultyAssignment[];
}

export interface CreateFacultyInput {
  employeeId: string;
  name: string;
  email: string;
  department: string;
  title: string;
  mobile?: string;
  password?: string;
}

export async function fetchFacultyOverview(periodId?: string): Promise<FacultyOverviewResponse> {
  const query = periodId ? `?periodId=${encodeURIComponent(periodId)}` : '';
  return apiRequest<FacultyOverviewResponse>(`/faculty/overview${query}`);
}

export async function createFacultyApi(
  input: CreateFacultyInput,
): Promise<{ faculty: FacultyMember; temporaryPassword?: string }> {
  return apiRequest<{ faculty: FacultyMember; temporaryPassword?: string }>('/faculty', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function updateFacultyApi(
  id: string,
  patch: Partial<{
    name: string;
    email: string;
    department: string;
    title: string;
    mobile: string;
  }>,
): Promise<FacultyMember> {
  const data = await apiRequest<{ faculty: FacultyMember }>(
    `/faculty/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    },
  );
  return data.faculty;
}

export async function updateFacultyStatusApi(
  id: string,
  status: 'Active' | 'Deactivated',
  reason: string,
): Promise<FacultyMember> {
  const data = await apiRequest<{ faculty: FacultyMember }>(
    `/faculty/${encodeURIComponent(id)}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status, reason }),
    },
  );
  return data.faculty;
}

export async function previewFacultyCsvApi(
  csvText: string,
): Promise<CsvImportPreview<FacultyCsvCandidate>> {
  const data = await apiRequest<{ preview: CsvImportPreview<FacultyCsvCandidate> }>(
    '/faculty/import/preview',
    {
      method: 'POST',
      body: JSON.stringify({ csvText }),
    },
  );
  return data.preview;
}

export async function importFacultyCsvApi(payload: {
  csvText?: string;
  rows?: FacultyCsvCandidate[];
}): Promise<{
  created: number;
  skipped: number;
  failed: number;
  faculty: FacultyMember[];
}> {
  return apiRequest<{
    created: number;
    skipped: number;
    failed: number;
    faculty: FacultyMember[];
  }>('/faculty/import', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function createAssignmentApi(
  input: Omit<FacultyAssignment, 'id' | 'status' | 'effectiveDate'>,
): Promise<FacultyAssignment> {
  const data = await apiRequest<{ assignment: FacultyAssignment }>('/faculty/assignments', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.assignment;
}

export async function endAssignmentApi(id: string): Promise<FacultyAssignment> {
  const data = await apiRequest<{ assignment: FacultyAssignment }>(
    `/faculty/assignments/${encodeURIComponent(id)}/end`,
    {
      method: 'PATCH',
    },
  );
  return data.assignment;
}
