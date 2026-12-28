import { apiRequest } from './client';
import type {
  AcademicPeriod,
  AcademicPeriodStatus,
  ActiveStatus,
  ClassDivision,
  Subject,
} from '../types/attendance';

export interface AcademicSetupResponse {
  periods: AcademicPeriod[];
  classes: ClassDivision[];
  subjects: Subject[];
}

export async function fetchAcademicSetup(periodId?: string): Promise<AcademicSetupResponse> {
  const query = periodId ? `?periodId=${encodeURIComponent(periodId)}` : '';
  return apiRequest<AcademicSetupResponse>(`/academic/setup${query}`);
}

export async function createAcademicPeriodApi(
  input: Omit<AcademicPeriod, 'id'>,
): Promise<AcademicPeriod> {
  const data = await apiRequest<{ period: AcademicPeriod }>('/academic/periods', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.period;
}

export async function updateAcademicPeriodStatusApi(
  id: string,
  status: AcademicPeriodStatus,
): Promise<AcademicPeriod> {
  const data = await apiRequest<{ period: AcademicPeriod }>(
    `/academic/periods/${encodeURIComponent(id)}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    },
  );
  return data.period;
}

export async function createClassDivisionApi(
  input: Omit<ClassDivision, 'id'>,
): Promise<ClassDivision> {
  const data = await apiRequest<{ classDivision: ClassDivision }>('/academic/classes', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.classDivision;
}

export async function updateClassDivisionApi(
  id: string,
  patch: Partial<{
    name: string;
    division: string;
    department: string;
    academicYear: string;
    yearLevel: 'FY' | 'SY' | 'TY';
    coordinatorName: string;
    status: ActiveStatus;
  }>,
): Promise<ClassDivision> {
  const data = await apiRequest<{ classDivision: ClassDivision }>(
    `/academic/classes/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    },
  );
  return data.classDivision;
}

export async function createSubjectApi(input: Omit<Subject, 'id'>): Promise<Subject> {
  const data = await apiRequest<{ subject: Subject }>('/academic/subjects', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.subject;
}

export async function updateSubjectApi(
  id: string,
  patch: Partial<{
    code: string;
    name: string;
    department: string;
    credits: number;
    plannedLectures: number;
    assignedClassIds: string[];
    status: ActiveStatus;
  }>,
): Promise<Subject> {
  const data = await apiRequest<{ subject: Subject }>(
    `/academic/subjects/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    },
  );
  return data.subject;
}
