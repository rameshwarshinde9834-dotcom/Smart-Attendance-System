import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  expireSelfSession,
  fetchAuthAuditEvents,
  fetchCurrentSession,
  fetchPublicTenant,
  loginWithCredentials,
  logoutSession,
  requestCredentialRecovery,
  updateTenantConfigApi,
} from '../api/authApi';
import { ApiError } from '../api/client';
import {
  INITIAL_ACADEMIC_PERIODS,
  INITIAL_ASSIGNMENTS,
  INITIAL_AUDIT_EVENTS,
  INITIAL_CLASSES,
  INITIAL_FACULTY,
  INITIAL_INSTITUTION_CONFIG,
  INITIAL_SESSIONS,
  INITIAL_STUDENTS,
  INITIAL_SUBJECTS,
  INITIAL_SUPPORT_TICKETS,
} from '../data/seedData';
import type {
  AcademicPeriod,
  AcademicPeriodStatus,
  ActiveStatus,
  AdminRoute,
  AppRoute,
  AuditActionType,
  AuditEvent,
  AuthenticatedUser,
  ClassDivision,
  FacultyAssignment,
  FacultyMember,
  FacultyRoute,
  InstitutionConfig,
  LectureSession,
  SessionAttendanceRow,
  Student,
  StudentStatus,
  Subject,
  SupportTicket,
  UserRole,
} from '../types/attendance';
import { buildSessionKey, generateCorrelationId } from '../utils/attendanceMath';

const STORAGE_KEY = 'smart_attendance_platform_state_v1';

interface PersistedState {
  institution: InstitutionConfig;
  periods: AcademicPeriod[];
  classes: ClassDivision[];
  subjects: Subject[];
  faculty: FacultyMember[];
  assignments: FacultyAssignment[];
  students: Student[];
  sessions: LectureSession[];
  auditEvents: AuditEvent[];
  supportTickets: SupportTicket[];
}

interface AuthSessionState {
  user: AuthenticatedUser | null;
  lastActivityAt: number;
  failedAttempts: number;
  lockedUntil: number | null;
}

interface ActionResult<T = undefined> {
  ok: boolean;
  error?: string;
  code?: 'DUPLICATE_SESSION' | 'NETWORK_UNCERTAIN' | 'VALIDATION' | 'UNAUTHORIZED';
  data?: T;
}

interface AttendanceContextValue {
  // State
  institution: InstitutionConfig;
  periods: AcademicPeriod[];
  activePeriod: AcademicPeriod | undefined;
  selectedPeriodId: string;
  setSelectedPeriodId: (id: string) => void;
  classes: ClassDivision[];
  subjects: Subject[];
  faculty: FacultyMember[];
  assignments: FacultyAssignment[];
  students: Student[];
  sessions: LectureSession[];
  auditEvents: AuditEvent[];
  supportTickets: SupportTicket[];

  // Auth & Navigation
  currentUser: AuthenticatedUser | null;
  authLoading: boolean;
  activeRoute: AppRoute;
  navigateTo: (route: AppRoute) => void;
  sessionExpiredNotice: boolean;
  dismissSessionExpiredNotice: () => void;
  failedAttempts: number;
  lockedUntil: number | null;
  signIn: (
    emailOrUsername: string,
    password: string,
    rememberDevice?: boolean,
  ) => Promise<ActionResult<AuthenticatedUser>>;
  signOut: () => Promise<void>;
  expireSessionNow: () => Promise<void>;
  recoverCredential: (email: string) => Promise<ActionResult<string>>;

  // Selected Attendance Session Context
  activeAssignmentId: string;
  setActiveAssignmentId: (id: string) => void;
  selectedSessionForDetailId: string | null;
  setSelectedSessionForDetailId: (id: string | null) => void;

  // Academic Setup mutations
  createAcademicPeriod: (input: Omit<AcademicPeriod, 'id'>) => ActionResult;
  updateAcademicPeriodStatus: (id: string, status: AcademicPeriodStatus) => ActionResult;
  createClassDivision: (input: Omit<ClassDivision, 'id'>) => ActionResult;
  updateClassDivision: (id: string, patch: Partial<ClassDivision>) => ActionResult;
  toggleClassStatus: (id: string) => ActionResult;
  createSubject: (input: Omit<Subject, 'id'>) => ActionResult;
  updateSubject: (id: string, patch: Partial<Subject>) => ActionResult;
  toggleSubjectStatus: (id: string) => ActionResult;

  // Faculty & Assignment mutations
  createFaculty: (input: Omit<FacultyMember, 'id' | 'status'>) => ActionResult;
  updateFaculty: (id: string, patch: Partial<FacultyMember>) => ActionResult;
  toggleFacultyStatus: (id: string, reason: string) => ActionResult;
  importFacultyRows: (
    rows: Array<{ employeeId: string; name: string; email: string; department: string; title: string }>,
  ) => ActionResult<{ created: number; skipped: number }>;
  createAssignment: (input: Omit<FacultyAssignment, 'id' | 'status' | 'effectiveDate'>) => ActionResult;
  endAssignment: (id: string) => ActionResult;

  // Student Roster mutations
  createStudent: (input: Omit<Student, 'id' | 'effectiveDate'>) => ActionResult;
  updateStudent: (id: string, patch: Partial<Student>, reason?: string) => ActionResult;
  importStudentRows: (
    classId: string,
    periodId: string,
    rows: Array<{ rollNo: string; name: string; email: string; status: StudentStatus }>,
    duplicatePolicy: 'skip' | 'update',
  ) => ActionResult<{ created: number; updated: number; skipped: number }>;

  // Attendance submission & correction
  submitLectureSession: (params: {
    assignmentId: string;
    date: string;
    idempotencyKey: string;
    rosterSnapshot: SessionAttendanceRow[];
    simulateNetworkUncertainty?: boolean;
  }) => ActionResult<LectureSession>;
  checkSessionByIdempotencyKey: (idempotencyKey: string) => LectureSession | undefined;
  correctAttendanceOutcome: (params: {
    sessionId: string;
    studentId: string;
    newOutcome: 'Present' | 'Absent';
    reason: string;
  }) => ActionResult<LectureSession>;

  // Reporting, Support, Settings & Backup
  logReportExport: (reportType: string, rowCount: number, filterSummary: string) => void;
  submitSupportTicket: (category: string, description: string) => ActionResult;
  updateInstitutionConfig: (patch: Partial<InstitutionConfig>) => Promise<ActionResult>;
  exportBackupJson: () => string;
  resetDemoData: () => void;
}

const AttendanceContext = createContext<AttendanceContextValue | null>(null);

function loadInitialPersistedState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PersistedState;
      if (parsed && Array.isArray(parsed.periods) && Array.isArray(parsed.students)) {
        return parsed;
      }
    }
  } catch {
    // Fallback cleanly to initial seed data
  }
  return {
    institution: INITIAL_INSTITUTION_CONFIG,
    periods: INITIAL_ACADEMIC_PERIODS,
    classes: INITIAL_CLASSES,
    subjects: INITIAL_SUBJECTS,
    faculty: INITIAL_FACULTY,
    assignments: INITIAL_ASSIGNMENTS,
    students: INITIAL_STUDENTS,
    sessions: INITIAL_SESSIONS,
    auditEvents: INITIAL_AUDIT_EVENTS,
    supportTickets: INITIAL_SUPPORT_TICKETS,
  };
}

const ADMIN_ROUTES: AdminRoute[] = [
  'overview',
  'academic-setup',
  'students',
  'faculty',
  'reports',
  'audit',
];

const FACULTY_ROUTES: FacultyRoute[] = ['dashboard', 'take-attendance', 'history'];

export function AttendanceProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<PersistedState>(loadInitialPersistedState);
  const [auth, setAuth] = useState<AuthSessionState>({
    user: null,
    lastActivityAt: Date.now(),
    failedAttempts: 0,
    lockedUntil: null,
  });
  const [authLoading, setAuthLoading] = useState(true);
  const [activeRoute, setActiveRoute] = useState<AppRoute>('overview');
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>('per-2026-fall');
  const [activeAssignmentId, setActiveAssignmentId] = useState<string>('asg-1');
  const [selectedSessionForDetailId, setSelectedSessionForDetailId] = useState<string | null>(null);
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState(false);

  const mergeServerAuditEvents = (serverEvents: AuditEvent[]) => {
    setState((prev) => {
      const existingIds = new Set(serverEvents.map((e) => e.id));
      const localOnly = prev.auditEvents.filter((e) => !existingIds.has(e.id));
      const merged = [...serverEvents, ...localOnly].sort(
        (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
      );
      return { ...prev, auditEvents: merged };
    });
  };

  // Restore server-managed session & institution metadata on mount
  useEffect(() => {
    let cancelled = false;

    const bootstrapAuth = async () => {
      try {
        const publicTenant = await fetchPublicTenant();
        if (!cancelled) {
          setState((prev) => ({
            ...prev,
            institution: {
              ...prev.institution,
              tenantId: publicTenant.tenantId,
              name: publicTenant.name,
              campus: publicTenant.campus,
              timezone: publicTenant.timezone,
            },
          }));
        }
      } catch {
        // Keep configured defaults if public tenant endpoint is unreachable
      }

      try {
        const session = await fetchCurrentSession();
        if (cancelled) return;
        setAuth({
          user: session.user,
          lastActivityAt: Date.now(),
          failedAttempts: 0,
          lockedUntil: null,
        });
        setState((prev) => ({
          ...prev,
          institution: session.tenant,
        }));
        setActiveRoute(session.user.role === 'admin' ? 'overview' : 'dashboard');

        if (session.user.role === 'admin') {
          try {
            const events = await fetchAuthAuditEvents();
            if (!cancelled) {
              mergeServerAuditEvents(events);
            }
          } catch {
            // Non-blocking audit sync
          }
        }
      } catch (err) {
        if (!cancelled && err instanceof ApiError) {
          const reason = (err.details as { reason?: string } | undefined)?.reason;
          if (reason === 'SESSION_EXPIRED') {
            setSessionExpiredNotice(true);
          }
        }
      } finally {
        if (!cancelled) {
          setAuthLoading(false);
        }
      }
    };

    void bootstrapAuth();

    return () => {
      cancelled = true;
    };
  }, []);

  // Sync to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota issues gracefully
    }
  }, [state]);

  // Configurable inactivity session check (PRD FR-AUTH-04)
  useEffect(() => {
    if (!auth.user) return;
    const timeoutMs = Math.max(1, state.institution.inactivityTimeoutMinutes) * 60 * 1000;
    const interval = window.setInterval(() => {
      if (Date.now() - auth.lastActivityAt > timeoutMs) {
        void expireSelfSession().catch(() => undefined);
        setAuth((prev) => ({ ...prev, user: null }));
        setSessionExpiredNotice(true);
      }
    }, 15000);
    return () => window.clearInterval(interval);
  }, [auth.user, auth.lastActivityAt, state.institution.inactivityTimeoutMinutes]);

  // Refresh activity timestamp on user interaction when signed in
  useEffect(() => {
    if (!auth.user) return;
    const bump = () => {
      setAuth((prev) => (prev.user ? { ...prev, lastActivityAt: Date.now() } : prev));
    };
    window.addEventListener('click', bump);
    window.addEventListener('keydown', bump);
    return () => {
      window.removeEventListener('click', bump);
      window.removeEventListener('keydown', bump);
    };
  }, [auth.user]);

  const activePeriod = useMemo(
    () => state.periods.find((p) => p.status === 'Active') ?? state.periods[0],
    [state.periods],
  );

  const appendAudit = (
    prev: PersistedState,
    entry: {
      actorName: string;
      actorRole: string;
      action: AuditActionType;
      targetEntity: string;
      targetId: string;
      beforeSummary: string;
      afterSummary: string;
      reason: string;
    },
  ): AuditEvent[] => {
    const nextEvent: AuditEvent = {
      id: `AUD-${Math.floor(10000 + Math.random() * 89999)}`,
      timestamp: new Date().toISOString(),
      correlationId: generateCorrelationId('AUD'),
      ...entry,
    };
    return [nextEvent, ...prev.auditEvents];
  };

  const navigateTo = (route: AppRoute) => {
    if (!auth.user) return;
    // Role-based access check (PRD FR-AUTH-02)
    if (auth.user.role === 'faculty' && ADMIN_ROUTES.includes(route as AdminRoute)) {
      return;
    }
    if (auth.user.role === 'admin' && FACULTY_ROUTES.includes(route as FacultyRoute)) {
      return;
    }
    setActiveRoute(route);
  };

  const signIn = async (
    emailOrUsername: string,
    password: string,
    rememberDevice = true,
  ): Promise<ActionResult<AuthenticatedUser>> => {
    const cleanIdentifier = emailOrUsername.trim();
    if (!cleanIdentifier || !password.trim()) {
      return {
        ok: false,
        code: 'VALIDATION',
        error: 'Email or Employee ID and password are required.',
      };
    }

    const now = Date.now();
    if (auth.lockedUntil && now < auth.lockedUntil) {
      const waitSec = Math.ceil((auth.lockedUntil - now) / 1000);
      return {
        ok: false,
        error: `Too many failed sign-in attempts. Please wait ${waitSec}s or use credential recovery.`,
      };
    }

    try {
      const session = await loginWithCredentials({
        identifier: cleanIdentifier,
        password,
        rememberDevice,
      });

      setAuth({
        user: session.user,
        lastActivityAt: Date.now(),
        failedAttempts: 0,
        lockedUntil: null,
      });
      setSessionExpiredNotice(false);
      setState((prev) => ({
        ...prev,
        institution: session.tenant,
      }));

      if (session.user.role === 'admin') {
        setActiveRoute('overview');
        try {
          const events = await fetchAuthAuditEvents();
          mergeServerAuditEvents(events);
        } catch {
          // Non-blocking audit sync
        }
      } else {
        setActiveRoute('dashboard');
        const firstAssignment = state.assignments.find(
          (a) => a.facultyId === session.user.facultyId && a.status === 'Active',
        );
        if (firstAssignment) {
          setActiveAssignmentId(firstAssignment.id);
        }
      }

      return { ok: true, data: session.user };
    } catch (err) {
      if (err instanceof ApiError) {
        const details = err.details as
          | { failedAttempts?: number; retryAfterSeconds?: number }
          | undefined;

        if (err.status === 429) {
          const retrySecs = details?.retryAfterSeconds ?? 30;
          setAuth((prev) => ({
            ...prev,
            failedAttempts: 0,
            lockedUntil: Date.now() + retrySecs * 1000,
          }));
        } else if (typeof details?.failedAttempts === 'number') {
          setAuth((prev) => ({
            ...prev,
            failedAttempts: details.failedAttempts ?? prev.failedAttempts,
          }));
        }

        return {
          ok: false,
          code: err.status === 401 ? 'UNAUTHORIZED' : 'VALIDATION',
          error: err.message,
        };
      }

      return {
        ok: false,
        error: 'Unable to sign in right now. Please try again.',
      };
    }
  };

  const signOut = async (): Promise<void> => {
    try {
      await logoutSession();
    } catch {
      // Clear local session state even if server session was already expired
    }
    setAuth({
      user: null,
      lastActivityAt: Date.now(),
      failedAttempts: 0,
      lockedUntil: null,
    });
  };

  const expireSessionNow = async (): Promise<void> => {
    try {
      await expireSelfSession();
    } catch {
      // Clear local session state regardless
    }
    setAuth((prev) => ({ ...prev, user: null }));
    setSessionExpiredNotice(true);
  };

  const dismissSessionExpiredNotice = () => setSessionExpiredNotice(false);

  const recoverCredential = async (email: string): Promise<ActionResult<string>> => {
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      return {
        ok: false,
        code: 'VALIDATION',
        error: 'Please enter your institutional email address.',
      };
    }

    try {
      const res = await requestCredentialRecovery(cleanEmail);
      return { ok: true, data: res.message };
    } catch (err) {
      return {
        ok: false,
        code: 'VALIDATION',
        error: err instanceof ApiError ? err.message : 'Unable to initiate credential recovery.',
      };
    }
  };

  const requireAdmin = <T = undefined>(): ActionResult<T> | null => {
    if (!auth.user || auth.user.role !== 'admin') {
      return { ok: false, code: 'UNAUTHORIZED', error: 'Administrator permission required.' };
    }
    return null;
  };

  const createAcademicPeriod = (input: Omit<AcademicPeriod, 'id'>): ActionResult => {
    const denied = requireAdmin();
    if (denied) return denied;

    const newPeriod: AcademicPeriod = {
      ...input,
      id: `per-${Date.now()}`,
      name: input.name.trim() || 'Untitled Period',
      code: input.code.trim().toUpperCase() || `TERM-${Date.now().toString().slice(-4)}`,
      startDate: input.startDate || '2026-08-01',
      endDate: input.endDate || '2026-12-31',
    };

    setState((prev) => ({
      ...prev,
      periods:
        newPeriod.status === 'Active'
          ? [newPeriod, ...prev.periods.map((p) => (p.status === 'Active' ? { ...p, status: 'Closed' as const } : p))]
          : [newPeriod, ...prev.periods],
      auditEvents: appendAudit(prev, {
        actorName: auth.user!.name,
        actorRole: 'College Admin',
        action: 'Academic Setup Changed',
        targetEntity: `${newPeriod.name} (${newPeriod.code})`,
        targetId: newPeriod.id,
        beforeSummary: 'None',
        afterSummary: `${newPeriod.status} (${newPeriod.startDate} – ${newPeriod.endDate})`,
        reason: 'Created new academic period',
      }),
    }));
    return { ok: true };
  };

  const updateAcademicPeriodStatus = (id: string, status: AcademicPeriodStatus): ActionResult => {
    const denied = requireAdmin();
    if (denied) return denied;
    const target = state.periods.find((p) => p.id === id);
    if (!target) return { ok: false, error: 'Academic period not found.' };

    setState((prev) => ({
      ...prev,
      periods: prev.periods.map((p) => {
        if (p.id === id) return { ...p, status };
        if (status === 'Active' && p.status === 'Active') return { ...p, status: 'Closed' };
        return p;
      }),
      auditEvents: appendAudit(prev, {
        actorName: auth.user!.name,
        actorRole: 'College Admin',
        action: 'Academic Setup Changed',
        targetEntity: target.name,
        targetId: target.id,
        beforeSummary: target.status,
        afterSummary: status,
        reason: `Academic period status changed to ${status}`,
      }),
    }));
    return { ok: true };
  };

  const createClassDivision = (input: Omit<ClassDivision, 'id'>): ActionResult => {
    const denied = requireAdmin();
    if (denied) return denied;

    const newClass: ClassDivision = {
      ...input,
      id: `cls-${Date.now()}`,
      name: input.name.trim() || 'Untitled Class',
      division: input.division.trim() || 'Div A',
      department: input.department.trim() || 'General',
      academicYear: input.academicYear.trim() || '2026 - 2027',
      coordinatorName: input.coordinatorName.trim() || 'Unassigned',
    };

    setState((prev) => ({
      ...prev,
      classes: [newClass, ...prev.classes],
      auditEvents: appendAudit(prev, {
        actorName: auth.user!.name,
        actorRole: 'College Admin',
        action: 'Academic Setup Changed',
        targetEntity: `${newClass.name} - ${newClass.division}`,
        targetId: newClass.id,
        beforeSummary: 'None',
        afterSummary: `${newClass.status} · ${newClass.department}`,
        reason: 'Created new class division',
      }),
    }));
    return { ok: true };
  };

  const updateClassDivision = (id: string, patch: Partial<ClassDivision>): ActionResult => {
    const denied = requireAdmin();
    if (denied) return denied;
    const existing = state.classes.find((c) => c.id === id);
    if (!existing) return { ok: false, error: 'Class not found.' };

    setState((prev) => ({
      ...prev,
      classes: prev.classes.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      auditEvents: appendAudit(prev, {
        actorName: auth.user!.name,
        actorRole: 'College Admin',
        action: 'Academic Setup Changed',
        targetEntity: `${existing.name} - ${existing.division}`,
        targetId: id,
        beforeSummary: `${existing.coordinatorName} (${existing.status})`,
        afterSummary: `${patch.coordinatorName ?? existing.coordinatorName} (${patch.status ?? existing.status})`,
        reason: 'Updated class division record',
      }),
    }));
    return { ok: true };
  };

  const toggleClassStatus = (id: string): ActionResult => {
    const existing = state.classes.find((c) => c.id === id);
    if (!existing) return { ok: false, error: 'Class not found.' };
    const nextStatus: ActiveStatus = existing.status === 'Active' ? 'Inactive' : 'Active';
    return updateClassDivision(id, { status: nextStatus });
  };

  const createSubject = (input: Omit<Subject, 'id'>): ActionResult => {
    const denied = requireAdmin();
    if (denied) return denied;

    const newSubject: Subject = {
      ...input,
      id: `sub-${Date.now()}`,
      code: input.code.trim().toUpperCase() || `SUB-${Date.now().toString().slice(-3)}`,
      name: input.name.trim() || 'Untitled Subject',
      department: input.department.trim() || 'General',
      credits: Number.isFinite(input.credits) ? input.credits : 0,
      plannedLectures: Number.isFinite(input.plannedLectures) ? input.plannedLectures : 0,
    };

    setState((prev) => ({
      ...prev,
      subjects: [newSubject, ...prev.subjects],
      auditEvents: appendAudit(prev, {
        actorName: auth.user!.name,
        actorRole: 'College Admin',
        action: 'Academic Setup Changed',
        targetEntity: `${newSubject.code}: ${newSubject.name}`,
        targetId: newSubject.id,
        beforeSummary: 'None',
        afterSummary: `${newSubject.credits} Credits / ${newSubject.plannedLectures} Lectures`,
        reason: 'Created subject record',
      }),
    }));
    return { ok: true };
  };

  const updateSubject = (id: string, patch: Partial<Subject>): ActionResult => {
    const denied = requireAdmin();
    if (denied) return denied;
    const existing = state.subjects.find((s) => s.id === id);
    if (!existing) return { ok: false, error: 'Subject not found.' };

    setState((prev) => ({
      ...prev,
      subjects: prev.subjects.map((s) => (s.id === id ? { ...s, ...patch } : s)),
      auditEvents: appendAudit(prev, {
        actorName: auth.user!.name,
        actorRole: 'College Admin',
        action: 'Academic Setup Changed',
        targetEntity: `${existing.code}: ${existing.name}`,
        targetId: id,
        beforeSummary: existing.status,
        afterSummary: patch.status ?? existing.status,
        reason: 'Updated subject configuration',
      }),
    }));
    return { ok: true };
  };

  const toggleSubjectStatus = (id: string): ActionResult => {
    const existing = state.subjects.find((s) => s.id === id);
    if (!existing) return { ok: false, error: 'Subject not found.' };
    const nextStatus: ActiveStatus = existing.status === 'Active' ? 'Inactive' : 'Active';
    return updateSubject(id, { status: nextStatus });
  };

  const createFaculty = (input: Omit<FacultyMember, 'id' | 'status'>): ActionResult => {
    const denied = requireAdmin();
    if (denied) return denied;
    const cleanEmail = input.email.trim().toLowerCase() || `faculty.${Date.now().toString().slice(-4)}@college.edu`;
    const cleanEmpId = input.employeeId.trim().toUpperCase() || `EMP-${Date.now().toString().slice(-4)}`;

    const newFac: FacultyMember = {
      id: `fac-${Date.now()}`,
      employeeId: cleanEmpId,
      name: input.name.trim() || 'New Faculty',
      email: cleanEmail,
      department: input.department.trim() || 'Computer Science',
      title: input.title.trim() || 'Assistant Professor',
      status: 'Active',
    };

    setState((prev) => ({
      ...prev,
      faculty: [newFac, ...prev.faculty],
      auditEvents: appendAudit(prev, {
        actorName: auth.user!.name,
        actorRole: 'College Admin',
        action: 'Faculty Created',
        targetEntity: `${newFac.name} (${newFac.employeeId})`,
        targetId: newFac.id,
        beforeSummary: 'None',
        afterSummary: `Active · ${newFac.department}`,
        reason: 'Provisioned new faculty account',
      }),
    }));
    return { ok: true };
  };

  const updateFaculty = (id: string, patch: Partial<FacultyMember>): ActionResult => {
    const denied = requireAdmin();
    if (denied) return denied;
    const existing = state.faculty.find((f) => f.id === id);
    if (!existing) return { ok: false, error: 'Faculty account not found.' };

    setState((prev) => ({
      ...prev,
      faculty: prev.faculty.map((f) => (f.id === id ? { ...f, ...patch } : f)),
      auditEvents: appendAudit(prev, {
        actorName: auth.user!.name,
        actorRole: 'College Admin',
        action: 'Faculty Updated',
        targetEntity: `${existing.name} (${existing.employeeId})`,
        targetId: id,
        beforeSummary: `${existing.department} · ${existing.title}`,
        afterSummary: `${patch.department ?? existing.department} · ${patch.title ?? existing.title}`,
        reason: 'Updated faculty profile',
      }),
    }));
    return { ok: true };
  };

  const toggleFacultyStatus = (id: string, reason: string): ActionResult => {
    const denied = requireAdmin();
    if (denied) return denied;
    const existing = state.faculty.find((f) => f.id === id);
    if (!existing) return { ok: false, error: 'Faculty account not found.' };

    const nextStatus = existing.status === 'Active' ? 'Deactivated' : 'Active';
    setState((prev) => ({
      ...prev,
      faculty: prev.faculty.map((f) => (f.id === id ? { ...f, status: nextStatus } : f)),
      auditEvents: appendAudit(prev, {
        actorName: auth.user!.name,
        actorRole: 'College Admin',
        action: nextStatus === 'Deactivated' ? 'Faculty Deactivated' : 'Faculty Reactivated',
        targetEntity: `${existing.name} (${existing.employeeId})`,
        targetId: id,
        beforeSummary: existing.status,
        afterSummary: nextStatus,
        reason: reason.trim() || 'Status updated',
      }),
    }));
    return { ok: true };
  };

  const importFacultyRows = (
    rows: Array<{ employeeId: string; name: string; email: string; department: string; title: string }>,
  ): ActionResult<{ created: number; skipped: number }> => {
    const denied = requireAdmin<{ created: number; skipped: number }>();
    if (denied) return denied;

    const existingEmails = new Set(state.faculty.map((f) => f.email.toLowerCase()));
    const existingEmpIds = new Set(state.faculty.map((f) => f.employeeId.toUpperCase()));
    const toAdd: FacultyMember[] = [];
    let skipped = 0;

    for (const r of rows) {
      if (
        existingEmails.has(r.email.toLowerCase()) ||
        existingEmpIds.has(r.employeeId.toUpperCase())
      ) {
        skipped++;
        continue;
      }
      existingEmails.add(r.email.toLowerCase());
      existingEmpIds.add(r.employeeId.toUpperCase());
      toAdd.push({
        id: `fac-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        employeeId: r.employeeId.toUpperCase(),
        name: r.name,
        email: r.email.toLowerCase(),
        department: r.department,
        title: r.title,
        status: 'Active',
      });
    }

    setState((prev) => ({
      ...prev,
      faculty: [...toAdd, ...prev.faculty],
      auditEvents: appendAudit(prev, {
        actorName: auth.user!.name,
        actorRole: 'College Admin',
        action: 'Faculty Created',
        targetEntity: `Bulk Faculty CSV Import`,
        targetId: 'BATCH-FAC',
        beforeSummary: `${prev.faculty.length} Faculty`,
        afterSummary: `${prev.faculty.length + toAdd.length} Faculty`,
        reason: `Imported ${toAdd.length} new faculty accounts (${skipped} duplicates skipped)`,
      }),
    }));
    return { ok: true, data: { created: toAdd.length, skipped } };
  };

  const createAssignment = (
    input: Omit<FacultyAssignment, 'id' | 'status' | 'effectiveDate'>,
  ): ActionResult => {
    const denied = requireAdmin();
    if (denied) return denied;
    const fac = state.faculty.find((f) => f.id === input.facultyId);
    const sub = state.subjects.find((s) => s.id === input.subjectId);
    const cls = state.classes.find((c) => c.id === input.classId);

    // PRD FR-SET-04: Only active faculty, subjects and classes can be assigned
    if (!fac || fac.status !== 'Active') {
      return { ok: false, error: 'Only active faculty members can receive new assignments.' };
    }
    if (!sub || sub.status !== 'Active') {
      return { ok: false, error: 'Only active subjects can be assigned.' };
    }
    if (!cls || cls.status !== 'Active') {
      return { ok: false, error: 'Only active classes can be assigned.' };
    }

    const dup = state.assignments.find(
      (a) =>
        a.status === 'Active' &&
        a.periodId === input.periodId &&
        a.facultyId === input.facultyId &&
        a.subjectId === input.subjectId &&
        a.classId === input.classId,
    );
    if (dup) {
      return { ok: false, error: 'This faculty member is already assigned to that subject and class.' };
    }

    const newAsg: FacultyAssignment = {
      ...input,
      id: `asg-${Date.now()}`,
      status: 'Active',
      effectiveDate: new Date().toISOString().slice(0, 10),
    };

    setState((prev) => ({
      ...prev,
      assignments: [newAsg, ...prev.assignments],
      auditEvents: appendAudit(prev, {
        actorName: auth.user!.name,
        actorRole: 'College Admin',
        action: 'Faculty Assigned',
        targetEntity: `${fac.name} → ${sub.code} (${cls.name} - ${cls.division})`,
        targetId: newAsg.id,
        beforeSummary: 'Unassigned',
        afterSummary: `Active (${newAsg.timeSlot})`,
        reason: 'Configured teaching assignment',
      }),
    }));
    return { ok: true };
  };

  const endAssignment = (id: string): ActionResult => {
    const denied = requireAdmin();
    if (denied) return denied;
    const existing = state.assignments.find((a) => a.id === id);
    if (!existing) return { ok: false, error: 'Assignment not found.' };

    setState((prev) => ({
      ...prev,
      assignments: prev.assignments.map((a) => (a.id === id ? { ...a, status: 'Ended' } : a)),
      auditEvents: appendAudit(prev, {
        actorName: auth.user!.name,
        actorRole: 'College Admin',
        action: 'Faculty Assigned',
        targetEntity: `Assignment ${id}`,
        targetId: id,
        beforeSummary: 'Active',
        afterSummary: 'Ended',
        reason: 'Teaching assignment ended; historical sessions preserved',
      }),
    }));
    return { ok: true };
  };

  const createStudent = (input: Omit<Student, 'id' | 'effectiveDate'>): ActionResult => {
    const denied = requireAdmin();
    if (denied) return denied;
    const rollNo = input.rollNo.trim().toUpperCase() || `STU-${Date.now().toString().slice(-4)}`;

    const newStudent: Student = {
      ...input,
      id: `stu-${Date.now()}`,
      rollNo,
      name: input.name.trim() || 'New Student',
      email: input.email.trim().toLowerCase() || `student.${Date.now().toString().slice(-4)}@college.edu`,
      effectiveDate: new Date().toISOString().slice(0, 10),
    };

    setState((prev) => ({
      ...prev,
      students: [newStudent, ...prev.students],
      auditEvents: appendAudit(prev, {
        actorName: auth.user!.name,
        actorRole: 'College Admin',
        action: 'Student Updated',
        targetEntity: `${newStudent.name} (${newStudent.rollNo})`,
        targetId: newStudent.id,
        beforeSummary: 'None',
        afterSummary: `${newStudent.status}`,
        reason: 'Added student to class roster',
      }),
    }));
    return { ok: true };
  };

  const updateStudent = (id: string, patch: Partial<Student>, reason = 'Updated student roster details'): ActionResult => {
    const denied = requireAdmin();
    if (denied) return denied;
    const existing = state.students.find((s) => s.id === id);
    if (!existing) return { ok: false, error: 'Student not found.' };

    const effectiveDate = patch.status || patch.classId ? new Date().toISOString().slice(0, 10) : existing.effectiveDate;

    setState((prev) => ({
      ...prev,
      students: prev.students.map((s) =>
        s.id === id ? { ...s, ...patch, effectiveDate } : s,
      ),
      auditEvents: appendAudit(prev, {
        actorName: auth.user!.name,
        actorRole: 'College Admin',
        action: 'Student Updated',
        targetEntity: `${existing.name} (${existing.rollNo})`,
        targetId: id,
        beforeSummary: `${existing.status}`,
        afterSummary: `${patch.status ?? existing.status}`,
        reason,
      }),
    }));
    return { ok: true };
  };

  const importStudentRows = (
    classId: string,
    periodId: string,
    rows: Array<{ rollNo: string; name: string; email: string; status: StudentStatus }>,
    duplicatePolicy: 'skip' | 'update',
  ): ActionResult<{ created: number; updated: number; skipped: number }> => {
    const denied = requireAdmin<{ created: number; updated: number; skipped: number }>();
    if (denied) return denied;

    const targetClass = state.classes.find((c) => c.id === classId);
    let created = 0;
    let updated = 0;
    let skipped = 0;
    const today = new Date().toISOString().slice(0, 10);

    setState((prev) => {
      const nextStudents = [...prev.students];
      for (const r of rows) {
        const idx = nextStudents.findIndex(
          (s) => s.periodId === periodId && s.rollNo.toUpperCase() === r.rollNo.toUpperCase(),
        );
        if (idx !== -1) {
          if (duplicatePolicy === 'update') {
            nextStudents[idx] = {
              ...nextStudents[idx],
              name: r.name,
              email: r.email,
              classId,
              status: r.status,
              effectiveDate: today,
            };
            updated++;
          } else {
            skipped++;
          }
        } else {
          nextStudents.unshift({
            id: `stu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            rollNo: r.rollNo.toUpperCase(),
            name: r.name,
            email: r.email.toLowerCase(),
            classId,
            periodId,
            status: r.status,
            statusNote: 'CSV bulk import',
            effectiveDate: today,
          });
          created++;
        }
      }

      return {
        ...prev,
        students: nextStudents,
        auditEvents: appendAudit(prev, {
          actorName: auth.user!.name,
          actorRole: 'College Admin',
          action: 'Roster Imported',
          targetEntity: targetClass ? `${targetClass.name} - ${targetClass.division}` : classId,
          targetId: classId,
          beforeSummary: `${prev.students.filter((s) => s.classId === classId).length} Enrolled`,
          afterSummary: `${nextStudents.filter((s) => s.classId === classId).length} Enrolled`,
          reason: `CSV import: ${created} created, ${updated} updated, ${skipped} skipped`,
        }),
      };
    });

    return { ok: true, data: { created, updated, skipped } };
  };

  const checkSessionByIdempotencyKey = (idempotencyKey: string): LectureSession | undefined => {
    return state.sessions.find((s) => s.idempotencyKey === idempotencyKey);
  };

  const submitLectureSession = (params: {
    assignmentId: string;
    date: string;
    idempotencyKey: string;
    rosterSnapshot: SessionAttendanceRow[];
    simulateNetworkUncertainty?: boolean;
  }): ActionResult<LectureSession> => {
    if (!auth.user) {
      return { ok: false, code: 'UNAUTHORIZED', error: 'Authentication required.' };
    }

    const assignment = state.assignments.find((a) => a.id === params.assignmentId);
    if (!assignment || assignment.status !== 'Active') {
      return { ok: false, code: 'UNAUTHORIZED', error: 'No active faculty assignment exists for this selection.' };
    }

    const facultyMember = state.faculty.find((f) => f.id === assignment.facultyId);
    const subject = state.subjects.find((s) => s.id === assignment.subjectId);
    const cls = state.classes.find((c) => c.id === assignment.classId);
    const period = state.periods.find((p) => p.id === assignment.periodId);

    if (!facultyMember || facultyMember.status !== 'Active' || !subject || subject.status !== 'Active' || !cls || cls.status !== 'Active' || !period || period.status !== 'Active') {
      return {
        ok: false,
        code: 'VALIDATION',
        error: 'Assignment, subject, class, or academic period is no longer active.',
      };
    }

    if (auth.user.role === 'faculty' && auth.user.facultyId !== assignment.facultyId) {
      return { ok: false, code: 'UNAUTHORIZED', error: 'You are not assigned to this class and subject.' };
    }

    // 1. Idempotency check (retry returns existing session without duplicate)
    const idempExisting = state.sessions.find((s) => s.idempotencyKey === params.idempotencyKey);
    if (idempExisting) {
      return { ok: true, data: idempExisting };
    }

    // 2. Duplicate-session check by institution-approved session key (FR-ATT-04)
    const sessionKey = buildSessionKey(
      assignment.periodId,
      assignment.classId,
      assignment.subjectId,
      params.date,
      assignment.timeSlot,
    );
    const duplicate = state.sessions.find((s) => s.sessionKey === sessionKey);
    if (duplicate) {
      return {
        ok: false,
        code: 'DUPLICATE_SESSION',
        error: `An attendance session for ${subject.code} (${cls.name} - ${cls.division}) on ${params.date} (${assignment.timeSlot}) has already been recorded.`,
        data: duplicate,
      };
    }

    // 3. Simulated network uncertainty (Flow 11.2 / FR-ATT-08)
    // Persist or simulate pre-commit drop cleanly: here we commit on the "server" 50% or keep uncommitted so Check Status/Retry demonstrates recovery!
    const nowIso = new Date().toISOString();
    const newSession: LectureSession = {
      id: `ses-${Date.now()}`,
      sessionKey,
      idempotencyKey: params.idempotencyKey,
      periodId: assignment.periodId,
      assignmentId: assignment.id,
      facultyId: facultyMember.id,
      facultyName: facultyMember.name,
      subjectId: subject.id,
      subjectCode: subject.code,
      subjectName: subject.name,
      classId: cls.id,
      className: `${cls.name} - ${cls.division}`,
      date: params.date,
      timeSlot: assignment.timeSlot,
      room: assignment.room,
      status: 'Saved',
      submittedAt: nowIso,
      updatedAt: nowIso,
      rosterSnapshot: params.rosterSnapshot,
    };

    if (params.simulateNetworkUncertainty) {
      // Simulate server committed before response dropped (Edge case: Server commits but response is lost -> retry resolves cleanly!)
      setState((prev) => ({
        ...prev,
        sessions: [newSession, ...prev.sessions],
        auditEvents: appendAudit(prev, {
          actorName: auth.user!.name,
          actorRole: auth.user!.role === 'admin' ? 'College Admin' : 'Faculty',
          action: 'Attendance Submitted',
          targetEntity: `${subject.code} · ${cls.name} - ${cls.division} (${params.date})`,
          targetId: newSession.id,
          beforeSummary: 'Unrecorded',
          afterSummary: `${params.rosterSnapshot.filter((r) => r.outcome === 'Present').length}/${params.rosterSnapshot.length} Present`,
          reason: `Committed session ${params.idempotencyKey}`,
        }),
      }));
      return {
        ok: false,
        code: 'NETWORK_UNCERTAIN',
        error: 'Save status not confirmed due to campus network interruption. Click "Check Status / Retry" to verify without duplicating.',
      };
    }

    setState((prev) => ({
      ...prev,
      sessions: [newSession, ...prev.sessions],
      auditEvents: appendAudit(prev, {
        actorName: auth.user!.name,
        actorRole: auth.user!.role === 'admin' ? 'College Admin' : 'Faculty',
        action: 'Attendance Submitted',
        targetEntity: `${subject.code} · ${cls.name} - ${cls.division} (${params.date})`,
        targetId: newSession.id,
        beforeSummary: 'Unrecorded',
        afterSummary: `${params.rosterSnapshot.filter((r) => r.outcome === 'Present').length}/${params.rosterSnapshot.length} Present`,
        reason: `Lecture attendance committed (${assignment.timeSlot})`,
      }),
    }));

    return { ok: true, data: newSession };
  };

  const correctAttendanceOutcome = (params: {
    sessionId: string;
    studentId: string;
    newOutcome: 'Present' | 'Absent';
    reason: string;
  }): ActionResult<LectureSession> => {
    if (!auth.user) {
      return { ok: false, code: 'UNAUTHORIZED', error: 'Authentication required.' };
    }
    const cleanReason = params.reason.trim() || 'Not specified';

    const session = state.sessions.find((s) => s.id === params.sessionId);
    if (!session) {
      return { ok: false, error: 'Lecture session not found.' };
    }

    // Faculty can only correct their own sessions; Admin can correct any within institution
    if (auth.user.role === 'faculty' && auth.user.facultyId !== session.facultyId) {
      return {
        ok: false,
        code: 'UNAUTHORIZED',
        error: 'You are not authorized to correct sessions outside your assignments.',
      };
    }

    const row = session.rosterSnapshot.find((r) => r.studentId === params.studentId);
    if (!row) {
      return { ok: false, error: 'Student not found in session snapshot.' };
    }

    const previousOutcome = row.outcome;
    const nowIso = new Date().toISOString();
    const updatedSession: LectureSession = {
      ...session,
      status: 'Corrected',
      updatedAt: nowIso,
      rosterSnapshot: session.rosterSnapshot.map((r) =>
        r.studentId === params.studentId ? { ...r, outcome: params.newOutcome } : r,
      ),
    };

    setState((prev) => ({
      ...prev,
      sessions: prev.sessions.map((s) => (s.id === session.id ? updatedSession : s)),
      auditEvents: appendAudit(prev, {
        actorName: auth.user!.name,
        actorRole: auth.user!.role === 'admin' ? 'College Admin' : 'Faculty',
        action: 'Attendance Corrected',
        targetEntity: `${session.subjectCode} · ${row.studentName} (${row.rollNo})`,
        targetId: session.id,
        beforeSummary: previousOutcome,
        afterSummary: params.newOutcome,
        reason: cleanReason,
      }),
    }));

    return { ok: true, data: updatedSession };
  };

  const logReportExport = (reportType: string, rowCount: number, filterSummary: string) => {
    if (!auth.user) return;
    setState((prev) => ({
      ...prev,
      auditEvents: appendAudit(prev, {
        actorName: auth.user!.name,
        actorRole: auth.user!.role === 'admin' ? 'College Admin' : 'Faculty',
        action: 'Report Exported',
        targetEntity: `${reportType} (${rowCount} rows)`,
        targetId: 'EXPORT-CSV',
        beforeSummary: 'On-screen view',
        afterSummary: 'CSV Downloaded',
        reason: filterSummary,
      }),
    }));
  };

  const submitSupportTicket = (category: string, description: string): ActionResult => {
    if (!auth.user) return { ok: false, error: 'Sign in required.' };
    const ticket: SupportTicket = {
      id: `SUP-${Math.floor(100 + Math.random() * 899)}`,
      createdAt: new Date().toISOString(),
      role: auth.user.role,
      actorName: auth.user.name,
      category,
      description: description.trim(),
      status: 'Open',
    };
    setState((prev) => ({
      ...prev,
      supportTickets: [ticket, ...prev.supportTickets],
    }));
    return { ok: true };
  };

  const updateInstitutionConfig = async (
    patch: Partial<InstitutionConfig>,
  ): Promise<ActionResult> => {
    const denied = requireAdmin();
    if (denied) return denied;

    try {
      const updated = await updateTenantConfigApi({
        attendanceThresholdPercent: patch.attendanceThresholdPercent,
        inactivityTimeoutMinutes: patch.inactivityTimeoutMinutes,
        creditTrackingEnabled: patch.creditTrackingEnabled,
      });

      setState((prev) => ({
        ...prev,
        institution: updated,
      }));

      try {
        const events = await fetchAuthAuditEvents();
        mergeServerAuditEvents(events);
      } catch {
        // Non-blocking audit sync
      }

      return { ok: true };
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuth((prev) => ({ ...prev, user: null }));
        setSessionExpiredNotice(true);
      }
      return {
        ok: false,
        code: err instanceof ApiError && err.status === 403 ? 'UNAUTHORIZED' : 'VALIDATION',
        error: err instanceof ApiError ? err.message : 'Unable to save institution settings.',
      };
    }
  };

  const exportBackupJson = () => {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        schemaVersion: '1.0',
        ...state,
      },
      null,
      2,
    );
  };

  const resetDemoData = () => {
    localStorage.removeItem(STORAGE_KEY);
    setState({
      institution: INITIAL_INSTITUTION_CONFIG,
      periods: INITIAL_ACADEMIC_PERIODS,
      classes: INITIAL_CLASSES,
      subjects: INITIAL_SUBJECTS,
      faculty: INITIAL_FACULTY,
      assignments: INITIAL_ASSIGNMENTS,
      students: INITIAL_STUDENTS,
      sessions: INITIAL_SESSIONS,
      auditEvents: INITIAL_AUDIT_EVENTS,
      supportTickets: INITIAL_SUPPORT_TICKETS,
    });
  };

  return (
    <AttendanceContext.Provider
      value={{
        institution: state.institution,
        periods: state.periods,
        activePeriod,
        selectedPeriodId,
        setSelectedPeriodId,
        classes: state.classes,
        subjects: state.subjects,
        faculty: state.faculty,
        assignments: state.assignments,
        students: state.students,
        sessions: state.sessions,
        auditEvents: state.auditEvents,
        supportTickets: state.supportTickets,
        currentUser: auth.user,
        authLoading,
        activeRoute,
        navigateTo,
        sessionExpiredNotice,
        dismissSessionExpiredNotice,
        failedAttempts: auth.failedAttempts,
        lockedUntil: auth.lockedUntil,
        signIn,
        signOut,
        expireSessionNow,
        recoverCredential,
        activeAssignmentId,
        setActiveAssignmentId,
        selectedSessionForDetailId,
        setSelectedSessionForDetailId,
        createAcademicPeriod,
        updateAcademicPeriodStatus,
        createClassDivision,
        updateClassDivision,
        toggleClassStatus,
        createSubject,
        updateSubject,
        toggleSubjectStatus,
        createFaculty,
        updateFaculty,
        toggleFacultyStatus,
        importFacultyRows,
        createAssignment,
        endAssignment,
        createStudent,
        updateStudent,
        importStudentRows,
        submitLectureSession,
        checkSessionByIdempotencyKey,
        correctAttendanceOutcome,
        logReportExport,
        submitSupportTicket,
        updateInstitutionConfig,
        exportBackupJson,
        resetDemoData,
      }}
    >
      {children}
    </AttendanceContext.Provider>
  );
}

export function useAttendance() {
  const ctx = useContext(AttendanceContext);
  if (!ctx) {
    throw new Error('useAttendance must be used inside AttendanceProvider');
  }
  return ctx;
}
