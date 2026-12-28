import { apiRequest } from './client';
import type { CsvImportPreview, Student, StudentStatus } from '../types/attendance';
import type { StudentCsvCandidate } from '../utils/attendanceMath';

export async function fetchStudents(params?: {
  periodId?: string;
  classId?: string;
  status?: StudentStatus;
}): Promise<Student[]> {
  const query = new URLSearchParams();
  if (params?.periodId) query.set('periodId', params.periodId);
  if (params?.classId) query.set('classId', params.classId);
  if (params?.status) query.set('status', params.status);
  const qs = query.toString();
  const data = await apiRequest<{ students: Student[] }>(`/students${qs ? `?${qs}` : ''}`);
  return data.students;
}

export async function createStudentApi(
  input: Omit<Student, 'id' | 'effectiveDate'>,
): Promise<Student> {
  const data = await apiRequest<{ student: Student }>('/students', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.student;
}

export async function updateStudentApi(
  id: string,
  patch: Partial<{
    name: string;
    email: string;
    parentName: string;
    parentMobile: string;
    classId: string;
    status: StudentStatus;
    statusNote: string;
    reason: string;
  }>,
): Promise<Student> {
  const data = await apiRequest<{ student: Student }>(`/students/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return data.student;
}

export async function previewStudentCsvApi(
  periodId: string,
  csvText: string,
): Promise<CsvImportPreview<StudentCsvCandidate>> {
  const data = await apiRequest<{ preview: CsvImportPreview<StudentCsvCandidate> }>(
    '/students/import/preview',
    {
      method: 'POST',
      body: JSON.stringify({ periodId, csvText }),
    },
  );
  return data.preview;
}

export async function importStudentsApi(payload: {
  classId: string;
  periodId: string;
  duplicatePolicy: 'skip' | 'update';
  csvText?: string;
  rows?: StudentCsvCandidate[];
}): Promise<{
  created: number;
  updated: number;
  skipped: number;
  failed: number;
  students: Student[];
}> {
  return apiRequest<{
    created: number;
    updated: number;
    skipped: number;
    failed: number;
    students: Student[];
  }>('/students/import', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
