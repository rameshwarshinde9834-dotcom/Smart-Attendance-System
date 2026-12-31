export type UserRole = 'admin' | 'faculty';

export type AdminRoute =
  | 'overview'
  | 'faculty'
  | 'subjects'
  | 'academic-setup'
  | 'students'
  | 'reports'
  | 'audit';

export type FacultyRoute =
  | 'dashboard'
  | 'take-attendance'
  | 'history'
  | 'attendance-marks';

export type AppRoute = AdminRoute | FacultyRoute;

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  title: string;
  department?: string;
  avatarUrl: string;
  facultyId?: string;
}

export interface InstitutionConfig {
  tenantId: string;
  name: string;
  campus: string;
  timezone: string;
  attendanceThresholdPercent: number;
  inactivityTimeoutMinutes: number;
  creditTrackingEnabled: boolean;
}

export type AcademicPeriodStatus = 'Active' | 'Draft' | 'Closed' | 'Archived';

export interface AcademicPeriod {
  id: string;
  name: string;
  code: string;
  startDate: string;
  endDate: string;
  status: AcademicPeriodStatus;
}

export type ActiveStatus = 'Active' | 'Inactive';

export interface ClassDivision {
  id: string;
  periodId: string;
  name: string;
  division: string;
  department: string;
  academicYear: string;
  yearLevel?: 'FY' | 'SY' | 'TY';
  coordinatorName: string;
  status: ActiveStatus;
}

export interface Subject {
  id: string;
  periodId: string;
  code: string;
  name: string;
  department: string;
  credits: number;
  plannedLectures: number;
  assignedClassIds?: string[];
  status: ActiveStatus;
}

export type FacultyAccountStatus = 'Active' | 'Deactivated';

export interface FacultyMember {
  id: string;
  employeeId: string;
  name: string;
  email: string;
  department: string;
  title: string;
  mobile?: string;
  status: FacultyAccountStatus;
  avatarUrl?: string;
}

export interface FacultyAssignment {
  id: string;
  periodId: string;
  facultyId: string;
  subjectId: string;
  classId: string;
  room: string;
  timeSlot: string;
  status: 'Active' | 'Ended';
  effectiveDate: string;
}

export type StudentStatus = 'Active' | 'Transferred' | 'Inactive';

export interface Student {
  id: string;
  rollNo: string;
  name: string;
  email: string;
  parentName?: string;
  parentMobile?: string;
  classId: string;
  periodId: string;
  status: StudentStatus;
  statusNote: string;
  effectiveDate: string;
}

export type AttendanceOutcome = 'Present' | 'Absent';

export interface SessionAttendanceRow {
  studentId: string;
  rollNo: string;
  studentName: string;
  studentStatusAtTime: StudentStatus;
  outcome: AttendanceOutcome;
}

export type SessionStatus = 'Saved' | 'Corrected' | 'Pending Review';

export interface LectureSession {
  id: string;
  sessionKey: string;
  idempotencyKey: string;
  periodId: string;
  assignmentId: string;
  facultyId: string;
  facultyName: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  classId: string;
  className: string;
  date: string;
  timeSlot: string;
  room: string;
  status: SessionStatus;
  submittedAt: string;
  updatedAt: string;
  rosterSnapshot: SessionAttendanceRow[];
}

export type AuditActionType =
  | 'Attendance Submitted'
  | 'Attendance Corrected'
  | 'Faculty Created'
  | 'Faculty Updated'
  | 'Faculty Deactivated'
  | 'Faculty Reactivated'
  | 'Faculty Assigned'
  | 'Roster Imported'
  | 'Student Updated'
  | 'Academic Setup Changed'
  | 'Report Exported'
  | 'Auth Sign-In'
  | 'Auth Sign-Out'
  | 'Auth Throttled';

export interface AuditEvent {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: string;
  action: AuditActionType;
  targetEntity: string;
  targetId: string;
  beforeSummary: string;
  afterSummary: string;
  reason: string;
  correlationId: string;
}

export interface SupportTicket {
  id: string;
  createdAt: string;
  role: UserRole;
  actorName: string;
  category: string;
  description: string;
  status: 'Open' | 'Resolved';
}

export interface AttendanceCalculation {
  presentCount: number;
  eligibleCount: number;
  percentage: number | null;
  formattedPercentage: string;
}

export interface ParsedCsvRow<T> {
  rowNumber: number;
  raw: string[];
  parsed?: T;
  status: 'valid' | 'duplicate' | 'error';
  message: string;
}

export interface CsvImportPreview<T> {
  headersValid: boolean;
  missingHeaders: string[];
  rows: ParsedCsvRow<T>[];
  validCount: number;
  duplicateCount: number;
  errorCount: number;
}
