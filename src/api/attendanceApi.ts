import { apiRequest } from './client';
import type { AttendanceOutcome, LectureSession } from '../types/attendance';

export async function fetchAttendanceSessions(params?: {
  periodId?: string;
  facultyId?: string;
  subjectId?: string;
  classId?: string;
}): Promise<LectureSession[]> {
  const query = new URLSearchParams();
  if (params?.periodId) query.set('periodId', params.periodId);
  if (params?.facultyId) query.set('facultyId', params.facultyId);
  if (params?.subjectId) query.set('subjectId', params.subjectId);
  if (params?.classId) query.set('classId', params.classId);
  const qs = query.toString();
  const data = await apiRequest<{ sessions: LectureSession[] }>(
    `/attendance/sessions${qs ? `?${qs}` : ''}`,
  );
  return data.sessions;
}

export async function fetchSessionByIdempotencyKeyApi(
  idempotencyKey: string,
): Promise<LectureSession | null> {
  const data = await apiRequest<{ found: boolean; session: LectureSession | null }>(
    `/attendance/sessions/by-idempotency/${encodeURIComponent(idempotencyKey)}`,
  );
  return data.found ? data.session : null;
}

export async function submitLectureSessionApi(params: {
  assignmentId: string;
  date: string;
  idempotencyKey: string;
  rosterSnapshot: Array<{ studentId: string; outcome: AttendanceOutcome }>;
}): Promise<{ session: LectureSession; idempotentReplay: boolean }> {
  return apiRequest<{ session: LectureSession; idempotentReplay: boolean }>(
    '/attendance/sessions',
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
  );
}

export async function correctAttendanceOutcomeApi(params: {
  sessionId: string;
  studentId: string;
  newOutcome: AttendanceOutcome;
  reason: string;
}): Promise<LectureSession> {
  const data = await apiRequest<{ session: LectureSession }>(
    `/attendance/sessions/${encodeURIComponent(params.sessionId)}/correct`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        studentId: params.studentId,
        newOutcome: params.newOutcome,
        reason: params.reason,
      }),
    },
  );
  return data.session;
}

export async function deleteLectureSessionApi(
  sessionId: string,
  reason?: string,
): Promise<{ id: string; deletedRecordsCount: number }> {
  return apiRequest<{ id: string; deletedRecordsCount: number }>(
    `/attendance/sessions/${encodeURIComponent(sessionId)}`,
    {
      method: 'DELETE',
      body: JSON.stringify(reason ? { reason } : {}),
    },
  );
}
