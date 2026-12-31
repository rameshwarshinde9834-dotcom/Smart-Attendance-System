import { apiRequest } from './client';
import type { LectureSession, SupportTicket } from '../types/attendance';

export interface OversightTotals {
  totalFaculty: number;
  activeFaculty: number;
  totalSubjects: number;
  activeSubjects: number;
  activeClasses: number;
  totalStudents: number;
  totalLecturesConducted: number;
  totalPlannedLectures: number;
  totalLecturesRemaining: number;
}

export interface OversightSummaryRowDto {
  key: string;
  facultyId: string;
  facultyName: string;
  department: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  credits: number;
  classId: string;
  className: string;
  yearLevel: 'FY' | 'SY' | 'TY';
  lecturesRecorded: number;
  lecturesConducted: number;
  plannedLectures: number;
  lecturesRemaining: number;
  presentTotal: number;
  absentTotal: number;
  eligibleTotal: number;
  percentage: number | null;
  formattedPercentage: string;
}

export interface FacultyWiseReportRow {
  facultyId: string;
  facultyName: string;
  department: string;
  lecturesConducted: number;
  plannedLectures: number;
  lecturesRemaining: number;
  presentTotal: number;
  absentTotal: number;
  eligibleTotal: number;
  academicYears: Array<'FY' | 'SY' | 'TY'>;
  percentage: number | null;
  formattedPercentage: string;
}

export interface SubjectWiseReportRow {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  department: string;
  credits: number;
  plannedLectures: number;
  lecturesConducted: number;
  lecturesRemaining: number;
  presentTotal: number;
  absentTotal: number;
  eligibleTotal: number;
  percentage: number | null;
  formattedPercentage: string;
}

export interface ClassWiseReportRow {
  classId: string;
  className: string;
  yearLevel: 'FY' | 'SY' | 'TY';
  department: string;
  lecturesConducted: number;
  presentTotal: number;
  absentTotal: number;
  eligibleTotal: number;
  percentage: number | null;
  formattedPercentage: string;
}

export interface DateWiseReportRow {
  date: string;
  sessionsCount: number;
  presentTotal: number;
  absentTotal: number;
  eligibleTotal: number;
  percentage: number | null;
  formattedPercentage: string;
}

export type AttendanceLevel = 'Excellent' | 'Good' | 'Average' | 'At Risk' | 'No Data';

export interface StudentWiseReportRow {
  studentId: string;
  rollNo: string;
  name: string;
  classId: string;
  className: string;
  yearLevel: 'FY' | 'SY' | 'TY';
  present: number;
  absent: number;
  eligible: number;
  percentage: number | null;
  formattedPercentage: string;
  marks?: number | null;
  hasMarks?: boolean;
  level?: AttendanceLevel;
  isLowAttendance?: boolean;
}

export interface OversightReportResponse {
  overall: {
    presentCount: number;
    eligibleCount: number;
    percentage: number | null;
    formattedPercentage: string;
  };
  summaryRows: OversightSummaryRowDto[];
  activeStudentsCount: number;
  pendingReviewCount: number;
  sessionsCount: number;
  totals: OversightTotals;
  facultyWise: FacultyWiseReportRow[];
  subjectWise: SubjectWiseReportRow[];
  classWise: ClassWiseReportRow[];
  dateWise: DateWiseReportRow[];
  studentWise: StudentWiseReportRow[];
  disclosure: {
    periodId: string;
    startDate: string | null;
    endDate: string | null;
    formula: string;
  };
}

export interface DrilldownReportResponse {
  students: Array<{
    studentId: string;
    rollNo: string;
    name: string;
    classId: string;
    present: number;
    absent: number;
    eligible: number;
    presentCount: number;
    eligibleCount: number;
    percentage: number | null;
    formattedPercentage: string;
    marks?: number | null;
    hasMarks?: boolean;
    level?: AttendanceLevel;
    isLowAttendance?: boolean;
  }>;
  sessions: LectureSession[];
  availableClasses: Array<{
    id: string;
    name: string;
    yearLevel: 'FY' | 'SY' | 'TY';
  }>;
}

export interface AttendanceAndMarksRow {
  key: string;
  studentId: string;
  rollNo: string;
  studentName: string;
  studentStatus: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  classId: string;
  className: string;
  division: string;
  totalLectures: number;
  attendedLectures: number;
  absentLectures: number;
  exactPercentage: number;
  formattedPercentage: string;
  marks: number | null;
  hasMarks: boolean;
  level: AttendanceLevel;
  isLowAttendance: boolean;
}

export interface StudentOverallMarksSummary {
  studentId: string;
  rollNo: string;
  studentName: string;
  studentStatus: string;
  classId: string;
  className: string;
  division: string;
  subjectsCount: number;
  totalLectures: number;
  attendedLectures: number;
  absentLectures: number;
  exactPercentage: number;
  formattedPercentage: string;
  marks: number | null;
  hasMarks: boolean;
  level: AttendanceLevel;
  isLowAttendance: boolean;
}

export interface AttendanceAndMarksResponse {
  rows: AttendanceAndMarksRow[];
  overallSummary: StudentOverallMarksSummary[];
  subjects: Array<{
    id: string;
    code: string;
    name: string;
    department: string;
    credits: number;
    plannedLectures: number;
    assignedClassIds: string[];
    status: string;
  }>;
  classes: Array<{
    id: string;
    name: string;
    division: string;
    department: string;
    academicYear: string;
    yearLevel: 'FY' | 'SY' | 'TY';
  }>;
  students: Array<{
    id: string;
    rollNo: string;
    name: string;
    classId: string;
    status: string;
  }>;
  stats: {
    totalRecords: number;
    totalStudents: number;
    totalLecturesConducted: number;
    averagePercentage: number;
    lowAttendanceCount: number;
    gradedCount: number;
    lowAttendanceThreshold: number;
  };
  gradingScale: Array<{
    range: string;
    min: number;
    maxExclusive: number;
    marks: number;
  }>;
}

export async function fetchAttendanceAndMarksApi(filters: {
  periodId?: string;
  subjectId?: string;
  classId?: string;
  division?: string;
  studentId?: string;
  search?: string;
  lowAttendanceOnly?: boolean;
  lowAttendanceThreshold?: number;
  startDate?: string;
  endDate?: string;
}): Promise<AttendanceAndMarksResponse> {
  const params = new URLSearchParams();
  if (filters.periodId) params.set('periodId', filters.periodId);
  if (filters.subjectId && filters.subjectId !== 'All') params.set('subjectId', filters.subjectId);
  if (filters.classId && filters.classId !== 'All') params.set('classId', filters.classId);
  if (filters.division && filters.division !== 'All') params.set('division', filters.division);
  if (filters.studentId && filters.studentId !== 'All') params.set('studentId', filters.studentId);
  if (filters.search?.trim()) params.set('search', filters.search.trim());
  if (filters.lowAttendanceOnly) params.set('lowAttendanceOnly', 'true');
  if (typeof filters.lowAttendanceThreshold === 'number') {
    params.set('lowAttendanceThreshold', String(filters.lowAttendanceThreshold));
  }
  if (filters.startDate) params.set('startDate', filters.startDate);
  if (filters.endDate) params.set('endDate', filters.endDate);
  const qs = params.toString();
  return apiRequest<AttendanceAndMarksResponse>(`/reports/attendance-marks${qs ? `?${qs}` : ''}`);
}

export async function fetchOversightReportApi(filters: {
  periodId?: string;
  department?: string;
  facultyId?: string;
  subjectId?: string;
  classId?: string;
  academicYear?: 'FY' | 'SY' | 'TY';
  date?: string;
  startDate?: string;
  endDate?: string;
}): Promise<OversightReportResponse> {
  const params = new URLSearchParams();
  if (filters.periodId) params.set('periodId', filters.periodId);
  if (filters.department && filters.department !== 'All') params.set('department', filters.department);
  if (filters.facultyId && filters.facultyId !== 'All') params.set('facultyId', filters.facultyId);
  if (filters.subjectId && filters.subjectId !== 'All') params.set('subjectId', filters.subjectId);
  if (filters.classId && filters.classId !== 'All') params.set('classId', filters.classId);
  if (filters.academicYear) params.set('academicYear', filters.academicYear);
  if (filters.date) params.set('date', filters.date);
  if (filters.startDate) params.set('startDate', filters.startDate);
  if (filters.endDate) params.set('endDate', filters.endDate);
  const qs = params.toString();
  return apiRequest<OversightReportResponse>(`/reports/oversight${qs ? `?${qs}` : ''}`);
}

export async function fetchDrilldownReportApi(paramsObj: {
  periodId: string;
  facultyId?: string;
  subjectId?: string;
  classId?: string;
  academicYear?: 'FY' | 'SY' | 'TY';
  startDate?: string;
  endDate?: string;
}): Promise<DrilldownReportResponse> {
  const params = new URLSearchParams();
  params.set('periodId', paramsObj.periodId);
  if (paramsObj.facultyId) params.set('facultyId', paramsObj.facultyId);
  if (paramsObj.subjectId) params.set('subjectId', paramsObj.subjectId);
  if (paramsObj.classId) params.set('classId', paramsObj.classId);
  if (paramsObj.academicYear) params.set('academicYear', paramsObj.academicYear);
  if (paramsObj.startDate) params.set('startDate', paramsObj.startDate);
  if (paramsObj.endDate) params.set('endDate', paramsObj.endDate);
  return apiRequest<DrilldownReportResponse>(`/reports/drilldown?${params.toString()}`);
}

export async function logReportExportApi(params: {
  reportType: string;
  rowCount: number;
  filterSummary: string;
}): Promise<void> {
  await apiRequest<{ logged: boolean }>('/reports/export-log', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function fetchTenantBackupApi(): Promise<Record<string, unknown>> {
  return apiRequest<Record<string, unknown>>('/reports/backup');
}

export async function restoreTenantBackupApi(
  backupPayload: Record<string, unknown>,
): Promise<{ restored: boolean; counts: Record<string, number> }> {
  return apiRequest<{ restored: boolean; counts: Record<string, number> }>('/reports/restore', {
    method: 'POST',
    body: JSON.stringify({ ...backupPayload, confirmRestore: true }),
  });
}

export async function fetchSupportTickets(): Promise<SupportTicket[]> {
  const data = await apiRequest<{ tickets: SupportTicket[] }>('/support');
  return data.tickets;
}

export async function createSupportTicketApi(
  category: string,
  description: string,
): Promise<SupportTicket> {
  const data = await apiRequest<{ ticket: SupportTicket }>('/support', {
    method: 'POST',
    body: JSON.stringify({ category, description }),
  });
  return data.ticket;
}
