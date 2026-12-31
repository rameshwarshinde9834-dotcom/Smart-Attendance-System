import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  createAcademicPeriodApi,
  createClassDivisionApi,
  createSubjectApi,
  fetchAcademicSetup,
  updateAcademicPeriodStatusApi,
  updateClassDivisionApi,
  updateSubjectApi,
} from '../api/academicApi';
import {
  correctAttendanceOutcomeApi,
  deleteLectureSessionApi,
  fetchAttendanceSessions,
  fetchSessionByIdempotencyKeyApi,
  submitLectureSessionApi,
} from '../api/attendanceApi';
import {
  createAssignmentApi,
  createFacultyApi,
  endAssignmentApi,
  fetchFacultyOverview,
  importFacultyCsvApi,
  updateFacultyApi,
  updateFacultyStatusApi,
} from '../api/facultyApi';
import {
  createSupportTicketApi,
  fetchSupportTickets,
  fetchTenantBackupApi,
  logReportExportApi,
  restoreTenantBackupApi,
} from '../api/reportsAndSupportApi';
import {
  createStudentApi,
  fetchStudents,
  importStudentsApi,
  updateStudentApi,
} from '../api/studentApi';
import {
  confirmCredentialRecovery,
  expireSelfSession,
  fetchAuthAuditEvents,
  fetchCurrentSession,
  fetchPublicTenant,
  loginWithCredentials,
  logoutSession,
  requestCredentialRecovery,
  updateTenantConfigApi,
} from '../api/authApi';
import { ApiError, setCsrfToken, setSessionToken } from '../api/client';
import type {
  AcademicPeriod,
  AcademicPeriodStatus,
  ActiveStatus,
  AdminRoute,
  AppRoute,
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
  confirmRecovery: (token: string, newPassword: string) => Promise<ActionResult<string>>;

  // Selected Attendance Session Context
  activeAssignmentId: string;
  setActiveAssignmentId: (id: string) => void;
  selectedSessionForDetailId: string | null;
  setSelectedSessionForDetailId: (id: string | null) => void;

  // Academic Setup mutations
  academicLoading: boolean;
  academicError: string | null;
  refreshAcademicSetup: () => Promise<void>;
  createAcademicPeriod: (input: Omit<AcademicPeriod, 'id'>) => Promise<ActionResult>;
  updateAcademicPeriodStatus: (
    id: string,
    status: AcademicPeriodStatus,
  ) => Promise<ActionResult>;
  createClassDivision: (input: Omit<ClassDivision, 'id'>) => Promise<ActionResult>;
  updateClassDivision: (id: string, patch: Partial<ClassDivision>) => Promise<ActionResult>;
  toggleClassStatus: (id: string) => Promise<ActionResult>;
  createSubject: (input: Omit<Subject, 'id'>) => Promise<ActionResult>;
  updateSubject: (id: string, patch: Partial<Subject>) => Promise<ActionResult>;
  toggleSubjectStatus: (id: string) => Promise<ActionResult>;

  // Faculty & Assignment mutations
  facultyLoading: boolean;
  facultyError: string | null;
  refreshFacultyData: () => Promise<void>;
  createFaculty: (
    input: Omit<FacultyMember, 'id' | 'status'> & { password?: string },
  ) => Promise<ActionResult<{ temporaryPassword?: string }>>;
  updateFaculty: (id: string, patch: Partial<FacultyMember>) => Promise<ActionResult>;
  toggleFacultyStatus: (id: string, reason: string) => Promise<ActionResult>;
  importFacultyRows: (
    input:
      | string
      | Array<{ employeeId: string; name: string; email: string; department: string; title: string }>,
  ) => Promise<ActionResult<{ created: number; skipped: number; failed: number }>>;
  createAssignment: (
    input: Omit<FacultyAssignment, 'id' | 'status' | 'effectiveDate'>,
  ) => Promise<ActionResult>;
  endAssignment: (id: string) => Promise<ActionResult>;

  // Student Roster mutations
  studentsLoading: boolean;
  studentsError: string | null;
  refreshStudents: () => Promise<void>;
  createStudent: (input: Omit<Student, 'id' | 'effectiveDate'>) => Promise<ActionResult>;
  updateStudent: (
    id: string,
    patch: Partial<Student>,
    reason?: string,
  ) => Promise<ActionResult>;
  importStudentRows: (
    classId: string,
    periodId: string,
    input:
      | string
      | Array<{ rollNo: string; name: string; email: string; status: StudentStatus }>,
    duplicatePolicy: 'skip' | 'update',
  ) => Promise<ActionResult<{ created: number; updated: number; skipped: number; failed: number }>>;

  // Attendance submission & correction
  submitLectureSession: (params: {
    assignmentId: string;
    date: string;
    idempotencyKey: string;
    rosterSnapshot: SessionAttendanceRow[];
    simulateNetworkUncertainty?: boolean;
  }) => Promise<ActionResult<LectureSession>>;
  checkSessionByIdempotencyKey: (idempotencyKey: string) => Promise<LectureSession | null>;
  correctAttendanceOutcome: (params: {
    sessionId: string;
    studentId: string;
    newOutcome: 'Present' | 'Absent';
    reason: string;
  }) => Promise<ActionResult<LectureSession>>;
  deleteLectureSession: (
    sessionId: string,
    reason?: string,
  ) => Promise<ActionResult<{ id: string; deletedRecordsCount: number }>>;

  // Reporting, Support, Settings & Backup
  logReportExport: (
    reportType: string,
    rowCount: number,
    filterSummary: string,
  ) => Promise<void>;
  submitSupportTicket: (category: string, description: string) => Promise<ActionResult>;
  updateInstitutionConfig: (patch: Partial<InstitutionConfig>) => Promise<ActionResult>;
  exportBackupJson: () => Promise<ActionResult<string>>;
  restoreBackupJson: (jsonText: string) => Promise<ActionResult<Record<string, number>>>;
  refreshWorkspaceData: () => Promise<void>;
}

const AttendanceContext = createContext<AttendanceContextValue | null>(null);

const DEFAULT_INSTITUTION_CONFIG: InstitutionConfig = {
  tenantId: 'INST-UNIV-01',
  name: 'College Attendance Platform',
  campus: 'University Campus',
  timezone: 'UTC+05:30 (IST)',
  attendanceThresholdPercent: 75,
  inactivityTimeoutMinutes: 30,
  creditTrackingEnabled: true,
};

function createEmptyWorkspaceState(): PersistedState {
  return {
    institution: DEFAULT_INSTITUTION_CONFIG,
    periods: [],
    classes: [],
    subjects: [],
    faculty: [],
    assignments: [],
    students: [],
    sessions: [],
    auditEvents: [],
    supportTickets: [],
  };
}

const ADMIN_ROUTES: AdminRoute[] = [
  'overview',
  'faculty',
  'subjects',
  'academic-setup',
  'students',
  'reports',
  'audit',
];

const FACULTY_ROUTES: FacultyRoute[] = [
  'dashboard',
  'take-attendance',
  'history',
  'attendance-marks',
];

function readRouteFromHash(role: UserRole): AppRoute {
  const hashRoute = window.location.hash.replace(/^#\/?/, '').trim() as AppRoute;
  const allowed = role === 'admin' ? ADMIN_ROUTES : FACULTY_ROUTES;
  if ((allowed as string[]).includes(hashRoute)) {
    return hashRoute;
  }
  return role === 'admin' ? 'overview' : 'dashboard';
}

function writeRouteToHash(route: AppRoute): void {
  const nextHash = `#/${route}`;
  if (window.location.hash !== nextHash) {
    window.location.hash = nextHash;
  }
}

export function AttendanceProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<PersistedState>(createEmptyWorkspaceState);
  const [auth, setAuth] = useState<AuthSessionState>({
    user: null,
    lastActivityAt: Date.now(),
    failedAttempts: 0,
    lockedUntil: null,
  });
  const [authLoading, setAuthLoading] = useState(true);
  const [academicLoading, setAcademicLoading] = useState(false);
  const [academicError, setAcademicError] = useState<string | null>(null);
  const [facultyLoading, setFacultyLoading] = useState(false);
  const [facultyError, setFacultyError] = useState<string | null>(null);
  const [studentsLoading, setStudentsLoading] = useState(false);
  const [studentsError, setStudentsError] = useState<string | null>(null);
  const [activeRoute, setActiveRoute] = useState<AppRoute>('overview');
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>('');
  const [activeAssignmentId, setActiveAssignmentId] = useState<string>('');
  const [selectedSessionForDetailId, setSelectedSessionForDetailId] = useState<string | null>(null);
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState(false);

  const clearProtectedState = () => {
    setState((prev) => ({
      ...createEmptyWorkspaceState(),
      institution: {
        ...DEFAULT_INSTITUTION_CONFIG,
        tenantId: prev.institution.tenantId,
        name: prev.institution.name,
        campus: prev.institution.campus,
        timezone: prev.institution.timezone,
      },
    }));
  };

  const handleApiSessionFailure = (err: unknown): boolean => {
    if (err instanceof ApiError && err.status === 401) {
      setCsrfToken(null);
      setSessionToken(null);
      setAuth((prev) => ({ ...prev, user: null }));
      clearProtectedState();
      const reason = (err.details as { reason?: string } | undefined)?.reason;
      if (reason === 'SESSION_EXPIRED') {
        setSessionExpiredNotice(true);
      }
      return true;
    }
    return false;
  };

  const syncAdminAuditEvents = async (): Promise<void> => {
    try {
      const events = await fetchAuthAuditEvents(200);
      setState((prev) => ({
        ...prev,
        auditEvents: events,
      }));
    } catch {
      // Non-blocking audit sync
    }
  };

  const refreshAcademicSetup = async (): Promise<void> => {
    setAcademicLoading(true);
    setAcademicError(null);
    try {
      const setup = await fetchAcademicSetup();
      setState((prev) => ({
        ...prev,
        periods: setup.periods,
        classes: setup.classes,
        subjects: setup.subjects,
      }));
      const activeOrFirst =
        setup.periods.find((p) => p.status === 'Active') ?? setup.periods[0];
      if (activeOrFirst) {
        setSelectedPeriodId((prevId) =>
          setup.periods.some((p) => p.id === prevId) ? prevId : activeOrFirst.id,
        );
      }
    } catch (err) {
      if (!handleApiSessionFailure(err)) {
        setAcademicError(
          err instanceof ApiError ? err.message : 'Unable to load academic setup data.',
        );
      }
    } finally {
      setAcademicLoading(false);
    }
  };

  const refreshFacultyData = async (): Promise<void> => {
    setFacultyLoading(true);
    setFacultyError(null);
    try {
      const overview = await fetchFacultyOverview();
      setState((prev) => ({
        ...prev,
        faculty: overview.faculty,
        assignments: overview.assignments,
      }));
      const firstActive = overview.assignments.find((a) => a.status === 'Active');
      if (firstActive) {
        setActiveAssignmentId((prevId) =>
          overview.assignments.some((a) => a.id === prevId && a.status === 'Active')
            ? prevId
            : firstActive.id,
        );
      }
    } catch (err) {
      if (!handleApiSessionFailure(err)) {
        setFacultyError(
          err instanceof ApiError ? err.message : 'Unable to load faculty and assignments.',
        );
      }
    } finally {
      setFacultyLoading(false);
    }
  };

  const refreshStudents = async (): Promise<void> => {
    setStudentsLoading(true);
    setStudentsError(null);
    try {
      const studentList = await fetchStudents();
      setState((prev) => ({
        ...prev,
        students: studentList,
      }));
    } catch (err) {
      if (!handleApiSessionFailure(err)) {
        setStudentsError(
          err instanceof ApiError ? err.message : 'Unable to load student roster.',
        );
      }
    } finally {
      setStudentsLoading(false);
    }
  };

  const refreshSessionsAndSupport = async (): Promise<void> => {
    try {
      const [sessionsList, ticketsList] = await Promise.all([
        fetchAttendanceSessions(),
        fetchSupportTickets(),
      ]);
      setState((prev) => ({
        ...prev,
        sessions: sessionsList,
        supportTickets: ticketsList,
      }));
    } catch (err) {
      handleApiSessionFailure(err);
    }
  };

  const refreshWorkspaceData = async (roleOverride?: 'admin' | 'faculty'): Promise<void> => {
    const role = roleOverride ?? auth.user?.role;
    const tasks: Array<Promise<void>> = [
      refreshAcademicSetup(),
      refreshFacultyData(),
      refreshStudents(),
      refreshSessionsAndSupport(),
    ];
    if (role === 'admin') {
      tasks.push(syncAdminAuditEvents());
    }
    await Promise.all(tasks);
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
        const resolvedRoute = readRouteFromHash(session.user.role);
        setActiveRoute(resolvedRoute);
        writeRouteToHash(resolvedRoute);

        if (!cancelled) {
          await refreshWorkspaceData(session.user.role);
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

  // Configurable inactivity session check (PRD FR-AUTH-04)
  useEffect(() => {
    if (!auth.user) return;
    const timeoutMs = Math.max(1, state.institution.inactivityTimeoutMinutes) * 60 * 1000;
    const interval = window.setInterval(() => {
      if (Date.now() - auth.lastActivityAt > timeoutMs) {
        void expireSelfSession().catch(() => undefined);
        setAuth((prev) => ({ ...prev, user: null }));
        clearProtectedState();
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

  useEffect(() => {
    if (!auth.user) return;
    const onHashChange = () => {
      const resolved = readRouteFromHash(auth.user!.role);
      setActiveRoute(resolved);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [auth.user]);

  const activePeriod = useMemo(
    () => state.periods.find((p) => p.status === 'Active') ?? state.periods[0],
    [state.periods],
  );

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
    writeRouteToHash(route);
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

      const defaultRoute = session.user.role === 'admin' ? 'overview' : 'dashboard';
      setActiveRoute(defaultRoute);
      writeRouteToHash(defaultRoute);
      await refreshWorkspaceData(session.user.role);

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
    clearProtectedState();
  };

  const expireSessionNow = async (): Promise<void> => {
    try {
      await expireSelfSession();
    } catch {
      // Clear local session state regardless
    }
    setAuth((prev) => ({ ...prev, user: null }));
    clearProtectedState();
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

  const confirmRecovery = async (
    token: string,
    newPassword: string,
  ): Promise<ActionResult<string>> => {
    if (!token.trim() || newPassword.length < 8) {
      return {
        ok: false,
        code: 'VALIDATION',
        error: 'Recovery token and a new password (at least 8 characters) are required.',
      };
    }
    try {
      const res = await confirmCredentialRecovery({ token: token.trim(), newPassword });
      return { ok: true, data: res.message };
    } catch (err) {
      return {
        ok: false,
        code: 'VALIDATION',
        error: err instanceof ApiError ? err.message : 'Unable to confirm credential recovery.',
      };
    }
  };

  const requireAdmin = <T = undefined>(): ActionResult<T> | null => {
    if (!auth.user || auth.user.role !== 'admin') {
      return { ok: false, code: 'UNAUTHORIZED', error: 'Administrator permission required.' };
    }
    return null;
  };

  const createAcademicPeriod = async (
    input: Omit<AcademicPeriod, 'id'>,
  ): Promise<ActionResult> => {
    const denied = requireAdmin();
    if (denied) return denied;

    try {
      const created = await createAcademicPeriodApi({
        name: input.name.trim(),
        code: input.code.trim().toUpperCase(),
        startDate: input.startDate,
        endDate: input.endDate,
        status: input.status,
      });

      setState((prev) => ({
        ...prev,
        periods:
          created.status === 'Active'
            ? [
                created,
                ...prev.periods.map((p) =>
                  p.status === 'Active' ? { ...p, status: 'Closed' as const } : p,
                ),
              ]
            : [created, ...prev.periods],
      }));
      if (created.status === 'Active') {
        setSelectedPeriodId(created.id);
      }
      await syncAdminAuditEvents();
      return { ok: true };
    } catch (err) {
      handleApiSessionFailure(err);
      return {
        ok: false,
        code: err instanceof ApiError && err.status === 403 ? 'UNAUTHORIZED' : 'VALIDATION',
        error: err instanceof ApiError ? err.message : 'Unable to create academic period.',
      };
    }
  };

  const updateAcademicPeriodStatus = async (
    id: string,
    status: AcademicPeriodStatus,
  ): Promise<ActionResult> => {
    const denied = requireAdmin();
    if (denied) return denied;

    try {
      const updated = await updateAcademicPeriodStatusApi(id, status);
      setState((prev) => ({
        ...prev,
        periods: prev.periods.map((p) => {
          if (p.id === id) return updated;
          if (updated.status === 'Active' && p.status === 'Active') {
            return { ...p, status: 'Closed' as const };
          }
          return p;
        }),
      }));
      await syncAdminAuditEvents();
      return { ok: true };
    } catch (err) {
      handleApiSessionFailure(err);
      return {
        ok: false,
        code: err instanceof ApiError && err.status === 403 ? 'UNAUTHORIZED' : 'VALIDATION',
        error: err instanceof ApiError ? err.message : 'Unable to update academic period status.',
      };
    }
  };

  const createClassDivision = async (
    input: Omit<ClassDivision, 'id'>,
  ): Promise<ActionResult> => {
    const denied = requireAdmin();
    if (denied) return denied;

    try {
      const created = await createClassDivisionApi({
        periodId: input.periodId,
        name: input.name.trim(),
        division: input.division.trim(),
        department: input.department.trim(),
        academicYear: input.academicYear.trim(),
        ...(input.yearLevel ? { yearLevel: input.yearLevel } : {}),
        coordinatorName: input.coordinatorName.trim(),
        status: input.status,
      });

      setState((prev) => ({
        ...prev,
        classes: [created, ...prev.classes],
      }));
      await syncAdminAuditEvents();
      return { ok: true };
    } catch (err) {
      handleApiSessionFailure(err);
      return {
        ok: false,
        code: err instanceof ApiError && err.status === 403 ? 'UNAUTHORIZED' : 'VALIDATION',
        error: err instanceof ApiError ? err.message : 'Unable to create class division.',
      };
    }
  };

  const updateClassDivision = async (
    id: string,
    patch: Partial<ClassDivision>,
  ): Promise<ActionResult> => {
    const denied = requireAdmin();
    if (denied) return denied;

    try {
      const updated = await updateClassDivisionApi(id, {
        ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
        ...(patch.division !== undefined ? { division: patch.division.trim() } : {}),
        ...(patch.department !== undefined ? { department: patch.department.trim() } : {}),
        ...(patch.academicYear !== undefined ? { academicYear: patch.academicYear.trim() } : {}),
        ...(patch.yearLevel !== undefined ? { yearLevel: patch.yearLevel } : {}),
        ...(patch.coordinatorName !== undefined
          ? { coordinatorName: patch.coordinatorName.trim() }
          : {}),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
      });

      setState((prev) => ({
        ...prev,
        classes: prev.classes.map((c) => (c.id === id ? updated : c)),
      }));
      await syncAdminAuditEvents();
      return { ok: true };
    } catch (err) {
      handleApiSessionFailure(err);
      return {
        ok: false,
        code: err instanceof ApiError && err.status === 403 ? 'UNAUTHORIZED' : 'VALIDATION',
        error: err instanceof ApiError ? err.message : 'Unable to update class division.',
      };
    }
  };

  const toggleClassStatus = async (id: string): Promise<ActionResult> => {
    const existing = state.classes.find((c) => c.id === id);
    if (!existing) return { ok: false, error: 'Class not found.' };
    const nextStatus: ActiveStatus = existing.status === 'Active' ? 'Inactive' : 'Active';
    return updateClassDivision(id, { status: nextStatus });
  };

  const createSubject = async (input: Omit<Subject, 'id'>): Promise<ActionResult> => {
    const denied = requireAdmin();
    if (denied) return denied;

    try {
      const created = await createSubjectApi({
        periodId: input.periodId,
        code: input.code.trim().toUpperCase(),
        name: input.name.trim(),
        department: input.department.trim(),
        credits: Number(input.credits),
        plannedLectures: Number(input.plannedLectures),
        ...(input.assignedClassIds ? { assignedClassIds: input.assignedClassIds } : {}),
        status: input.status,
      });

      setState((prev) => ({
        ...prev,
        subjects: [created, ...prev.subjects],
      }));
      await syncAdminAuditEvents();
      return { ok: true };
    } catch (err) {
      handleApiSessionFailure(err);
      return {
        ok: false,
        code: err instanceof ApiError && err.status === 403 ? 'UNAUTHORIZED' : 'VALIDATION',
        error: err instanceof ApiError ? err.message : 'Unable to create subject.',
      };
    }
  };

  const updateSubject = async (id: string, patch: Partial<Subject>): Promise<ActionResult> => {
    const denied = requireAdmin();
    if (denied) return denied;

    try {
      const updated = await updateSubjectApi(id, {
        ...(patch.code !== undefined ? { code: patch.code.trim().toUpperCase() } : {}),
        ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
        ...(patch.department !== undefined ? { department: patch.department.trim() } : {}),
        ...(patch.credits !== undefined ? { credits: Number(patch.credits) } : {}),
        ...(patch.plannedLectures !== undefined
          ? { plannedLectures: Number(patch.plannedLectures) }
          : {}),
        ...(patch.assignedClassIds !== undefined
          ? { assignedClassIds: patch.assignedClassIds }
          : {}),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
      });

      setState((prev) => ({
        ...prev,
        subjects: prev.subjects.map((s) => (s.id === id ? updated : s)),
      }));
      await syncAdminAuditEvents();
      return { ok: true };
    } catch (err) {
      handleApiSessionFailure(err);
      return {
        ok: false,
        code: err instanceof ApiError && err.status === 403 ? 'UNAUTHORIZED' : 'VALIDATION',
        error: err instanceof ApiError ? err.message : 'Unable to update subject.',
      };
    }
  };

  const toggleSubjectStatus = async (id: string): Promise<ActionResult> => {
    const existing = state.subjects.find((s) => s.id === id);
    if (!existing) return { ok: false, error: 'Subject not found.' };
    const nextStatus: ActiveStatus = existing.status === 'Active' ? 'Inactive' : 'Active';
    return updateSubject(id, { status: nextStatus });
  };

  const createFaculty = async (
    input: Omit<FacultyMember, 'id' | 'status'> & { password?: string },
  ): Promise<ActionResult<{ temporaryPassword?: string }>> => {
    const denied = requireAdmin<{ temporaryPassword?: string }>();
    if (denied) return denied;

    try {
      const res = await createFacultyApi({
        employeeId: input.employeeId.trim().toUpperCase(),
        name: input.name.trim(),
        email: input.email.trim().toLowerCase(),
        department: input.department.trim(),
        title: input.title.trim(),
        ...(input.mobile && input.mobile.trim().length > 0 ? { mobile: input.mobile.trim() } : {}),
        ...(input.password && input.password.trim().length > 0
          ? { password: input.password.trim() }
          : {}),
      });

      setState((prev) => ({
        ...prev,
        faculty: [res.faculty, ...prev.faculty],
      }));
      await syncAdminAuditEvents();
      return {
        ok: true,
        data: res.temporaryPassword ? { temporaryPassword: res.temporaryPassword } : {},
      };
    } catch (err) {
      handleApiSessionFailure(err);
      return {
        ok: false,
        code: err instanceof ApiError && err.status === 403 ? 'UNAUTHORIZED' : 'VALIDATION',
        error: err instanceof ApiError ? err.message : 'Unable to provision faculty account.',
      };
    }
  };

  const updateFaculty = async (
    id: string,
    patch: Partial<FacultyMember>,
  ): Promise<ActionResult> => {
    const denied = requireAdmin();
    if (denied) return denied;

    try {
      const updated = await updateFacultyApi(id, {
        ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
        ...(patch.email !== undefined ? { email: patch.email.trim().toLowerCase() } : {}),
        ...(patch.department !== undefined ? { department: patch.department.trim() } : {}),
        ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
        ...(patch.mobile !== undefined ? { mobile: patch.mobile.trim() } : {}),
      });

      setState((prev) => ({
        ...prev,
        faculty: prev.faculty.map((f) => (f.id === id ? updated : f)),
      }));
      await syncAdminAuditEvents();
      return { ok: true };
    } catch (err) {
      handleApiSessionFailure(err);
      return {
        ok: false,
        code: err instanceof ApiError && err.status === 403 ? 'UNAUTHORIZED' : 'VALIDATION',
        error: err instanceof ApiError ? err.message : 'Unable to update faculty profile.',
      };
    }
  };

  const toggleFacultyStatus = async (id: string, reason: string): Promise<ActionResult> => {
    const denied = requireAdmin();
    if (denied) return denied;
    const existing = state.faculty.find((f) => f.id === id);
    if (!existing) return { ok: false, error: 'Faculty account not found.' };

    const nextStatus = existing.status === 'Active' ? 'Deactivated' : 'Active';

    try {
      const updated = await updateFacultyStatusApi(id, nextStatus, reason.trim());
      setState((prev) => ({
        ...prev,
        faculty: prev.faculty.map((f) => (f.id === id ? updated : f)),
      }));
      await syncAdminAuditEvents();
      return { ok: true };
    } catch (err) {
      handleApiSessionFailure(err);
      return {
        ok: false,
        code: err instanceof ApiError && err.status === 403 ? 'UNAUTHORIZED' : 'VALIDATION',
        error: err instanceof ApiError ? err.message : 'Unable to update faculty status.',
      };
    }
  };

  const importFacultyRows = async (
    input:
      | string
      | Array<{ employeeId: string; name: string; email: string; department: string; title: string }>,
  ): Promise<ActionResult<{ created: number; skipped: number; failed: number }>> => {
    const denied = requireAdmin<{ created: number; skipped: number; failed: number }>();
    if (denied) return denied;

    try {
      const payload = typeof input === 'string' ? { csvText: input } : { rows: input };
      const res = await importFacultyCsvApi(payload);
      if (res.faculty.length > 0) {
        await refreshWorkspaceData();
      } else {
        await syncAdminAuditEvents();
      }
      return {
        ok: true,
        data: { created: res.created, skipped: res.skipped, failed: res.failed },
      };
    } catch (err) {
      handleApiSessionFailure(err);
      return {
        ok: false,
        code: err instanceof ApiError && err.status === 403 ? 'UNAUTHORIZED' : 'VALIDATION',
        error: err instanceof ApiError ? err.message : 'Unable to import faculty CSV.',
      };
    }
  };

  const createAssignment = async (
    input: Omit<FacultyAssignment, 'id' | 'status' | 'effectiveDate'>,
  ): Promise<ActionResult> => {
    const denied = requireAdmin();
    if (denied) return denied;

    try {
      const created = await createAssignmentApi(input);
      setState((prev) => ({
        ...prev,
        assignments: [created, ...prev.assignments],
      }));
      await syncAdminAuditEvents();
      return { ok: true };
    } catch (err) {
      handleApiSessionFailure(err);
      return {
        ok: false,
        code: err instanceof ApiError && err.status === 403 ? 'UNAUTHORIZED' : 'VALIDATION',
        error: err instanceof ApiError ? err.message : 'Unable to create teaching assignment.',
      };
    }
  };

  const endAssignment = async (id: string): Promise<ActionResult> => {
    const denied = requireAdmin();
    if (denied) return denied;

    try {
      const updated = await endAssignmentApi(id);
      setState((prev) => ({
        ...prev,
        assignments: prev.assignments.map((a) => (a.id === id ? updated : a)),
      }));
      await syncAdminAuditEvents();
      return { ok: true };
    } catch (err) {
      handleApiSessionFailure(err);
      return {
        ok: false,
        code: err instanceof ApiError && err.status === 403 ? 'UNAUTHORIZED' : 'VALIDATION',
        error: err instanceof ApiError ? err.message : 'Unable to end teaching assignment.',
      };
    }
  };

  const createStudent = async (
    input: Omit<Student, 'id' | 'effectiveDate'>,
  ): Promise<ActionResult> => {
    const denied = requireAdmin();
    if (denied) return denied;

    try {
      const created = await createStudentApi({
        rollNo: input.rollNo.trim().toUpperCase(),
        name: input.name.trim(),
        email: input.email.trim().toLowerCase(),
        classId: input.classId,
        periodId: input.periodId,
        status: input.status,
        statusNote: input.statusNote,
      });

      setState((prev) => ({
        ...prev,
        students: [created, ...prev.students],
      }));
      await syncAdminAuditEvents();
      return { ok: true };
    } catch (err) {
      handleApiSessionFailure(err);
      return {
        ok: false,
        code: err instanceof ApiError && err.status === 403 ? 'UNAUTHORIZED' : 'VALIDATION',
        error: err instanceof ApiError ? err.message : 'Unable to add student to roster.',
      };
    }
  };

  const updateStudent = async (
    id: string,
    patch: Partial<Student>,
    reason = 'Updated student roster details',
  ): Promise<ActionResult> => {
    const denied = requireAdmin();
    if (denied) return denied;

    try {
      const updated = await updateStudentApi(id, {
        ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
        ...(patch.email !== undefined ? { email: patch.email.trim().toLowerCase() } : {}),
        ...(patch.parentName !== undefined ? { parentName: patch.parentName.trim() } : {}),
        ...(patch.parentMobile !== undefined ? { parentMobile: patch.parentMobile.trim() } : {}),
        ...(patch.classId !== undefined ? { classId: patch.classId } : {}),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.statusNote !== undefined ? { statusNote: patch.statusNote } : {}),
        reason,
      });

      setState((prev) => ({
        ...prev,
        students: prev.students.map((s) => (s.id === id ? updated : s)),
      }));
      await syncAdminAuditEvents();
      return { ok: true };
    } catch (err) {
      handleApiSessionFailure(err);
      return {
        ok: false,
        code: err instanceof ApiError && err.status === 403 ? 'UNAUTHORIZED' : 'VALIDATION',
        error: err instanceof ApiError ? err.message : 'Unable to update student record.',
      };
    }
  };

  const importStudentRows = async (
    classId: string,
    periodId: string,
    input:
      | string
      | Array<{ rollNo: string; name: string; email: string; status: StudentStatus }>,
    duplicatePolicy: 'skip' | 'update',
  ): Promise<
    ActionResult<{ created: number; updated: number; skipped: number; failed: number }>
  > => {
    const denied = requireAdmin<{
      created: number;
      updated: number;
      skipped: number;
      failed: number;
    }>();
    if (denied) return denied;

    try {
      const payload =
        typeof input === 'string'
          ? { classId, periodId, duplicatePolicy, csvText: input }
          : { classId, periodId, duplicatePolicy, rows: input };

      const res = await importStudentsApi(payload);
      setState((prev) => ({
        ...prev,
        students: res.students,
      }));
      await syncAdminAuditEvents();
      return {
        ok: true,
        data: {
          created: res.created,
          updated: res.updated,
          skipped: res.skipped,
          failed: res.failed,
        },
      };
    } catch (err) {
      handleApiSessionFailure(err);
      return {
        ok: false,
        code: err instanceof ApiError && err.status === 403 ? 'UNAUTHORIZED' : 'VALIDATION',
        error: err instanceof ApiError ? err.message : 'Unable to import student roster.',
      };
    }
  };

  const checkSessionByIdempotencyKey = async (
    idempotencyKey: string,
  ): Promise<LectureSession | null> => {
    try {
      const found = await fetchSessionByIdempotencyKeyApi(idempotencyKey);
      if (found) {
        setState((prev) => {
          const exists = prev.sessions.some((s) => s.id === found.id);
          return exists
            ? prev
            : { ...prev, sessions: [found, ...prev.sessions] };
        });
      }
      return found;
    } catch (err) {
      handleApiSessionFailure(err);
      return null;
    }
  };

  const submitLectureSession = async (params: {
    assignmentId: string;
    date: string;
    idempotencyKey: string;
    rosterSnapshot: SessionAttendanceRow[];
    simulateNetworkUncertainty?: boolean;
  }): Promise<ActionResult<LectureSession>> => {
    if (!auth.user) {
      return { ok: false, code: 'UNAUTHORIZED', error: 'Authentication required.' };
    }

    try {
      const res = await submitLectureSessionApi({
        assignmentId: params.assignmentId,
        date: params.date,
        idempotencyKey: params.idempotencyKey,
        rosterSnapshot: params.rosterSnapshot.map((r) => ({
          studentId: r.studentId,
          outcome: r.outcome,
        })),
      });

      setState((prev) => {
        const exists = prev.sessions.some((s) => s.id === res.session.id);
        return {
          ...prev,
          sessions: exists
            ? prev.sessions.map((s) => (s.id === res.session.id ? res.session : s))
            : [res.session, ...prev.sessions],
        };
      });

      if (auth.user.role === 'admin') {
        await syncAdminAuditEvents();
      }

      if (params.simulateNetworkUncertainty) {
        return {
          ok: false,
          code: 'NETWORK_UNCERTAIN',
          error:
            'Save status not confirmed due to simulated response interruption. Click "Check Status / Retry" to verify committed status without duplicating.',
        };
      }

      return { ok: true, data: res.session };
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 0) {
          return {
            ok: false,
            code: 'NETWORK_UNCERTAIN',
            error:
              'Save status not confirmed due to network interruption. Click "Check Status / Retry" to check server status or retry safely.',
          };
        }
        handleApiSessionFailure(err);
        const details = err.details as
          | { code?: string; session?: LectureSession }
          | undefined;
        if (err.status === 409 && details?.code === 'DUPLICATE_SESSION') {
          return {
            ok: false,
            code: 'DUPLICATE_SESSION',
            error: err.message,
            data: details.session,
          };
        }
        return {
          ok: false,
          code: err.status === 403 ? 'UNAUTHORIZED' : 'VALIDATION',
          error: err.message,
        };
      }
      return {
        ok: false,
        error: 'Unable to submit attendance session.',
      };
    }
  };

  const correctAttendanceOutcome = async (params: {
    sessionId: string;
    studentId: string;
    newOutcome: 'Present' | 'Absent';
    reason: string;
  }): Promise<ActionResult<LectureSession>> => {
    if (!auth.user) {
      return { ok: false, code: 'UNAUTHORIZED', error: 'Authentication required.' };
    }

    try {
      const updated = await correctAttendanceOutcomeApi(params);
      setState((prev) => ({
        ...prev,
        sessions: prev.sessions.map((s) => (s.id === updated.id ? updated : s)),
      }));
      if (auth.user.role === 'admin') {
        await syncAdminAuditEvents();
      }
      return { ok: true, data: updated };
    } catch (err) {
      handleApiSessionFailure(err);
      return {
        ok: false,
        code: err instanceof ApiError && err.status === 403 ? 'UNAUTHORIZED' : 'VALIDATION',
        error: err instanceof ApiError ? err.message : 'Unable to save attendance correction.',
      };
    }
  };

  const deleteLectureSession = async (
    sessionId: string,
    reason?: string,
  ): Promise<ActionResult<{ id: string; deletedRecordsCount: number }>> => {
    if (!auth.user) {
      return { ok: false, code: 'UNAUTHORIZED', error: 'Authentication required.' };
    }

    try {
      const result = await deleteLectureSessionApi(sessionId, reason);
      setState((prev) => ({
        ...prev,
        sessions: prev.sessions.filter((s) => s.id !== sessionId),
      }));
      if (selectedSessionForDetailId === sessionId) {
        setSelectedSessionForDetailId(null);
      }
      if (auth.user.role === 'admin') {
        await syncAdminAuditEvents();
      }
      return { ok: true, data: result };
    } catch (err) {
      handleApiSessionFailure(err);
      return {
        ok: false,
        code: err instanceof ApiError && err.status === 403 ? 'UNAUTHORIZED' : 'VALIDATION',
        error: err instanceof ApiError ? err.message : 'Unable to delete lecture session.',
      };
    }
  };

  const logReportExport = async (
    reportType: string,
    rowCount: number,
    filterSummary: string,
  ): Promise<void> => {
    if (!auth.user || auth.user.role !== 'admin') return;
    try {
      await logReportExportApi({ reportType, rowCount, filterSummary });
      await syncAdminAuditEvents();
    } catch (err) {
      handleApiSessionFailure(err);
    }
  };

  const submitSupportTicket = async (
    category: string,
    description: string,
  ): Promise<ActionResult> => {
    if (!auth.user) return { ok: false, error: 'Sign in required.' };

    try {
      const created = await createSupportTicketApi(category, description);
      setState((prev) => ({
        ...prev,
        supportTickets: [created, ...prev.supportTickets],
      }));
      return { ok: true };
    } catch (err) {
      handleApiSessionFailure(err);
      return {
        ok: false,
        error: err instanceof ApiError ? err.message : 'Unable to submit support ticket.',
      };
    }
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

      await syncAdminAuditEvents();
      return { ok: true };
    } catch (err) {
      handleApiSessionFailure(err);
      return {
        ok: false,
        code: err instanceof ApiError && err.status === 403 ? 'UNAUTHORIZED' : 'VALIDATION',
        error: err instanceof ApiError ? err.message : 'Unable to save institution settings.',
      };
    }
  };

  const exportBackupJson = async (): Promise<ActionResult<string>> => {
    const denied = requireAdmin<string>();
    if (denied) return denied;
    try {
      const backup = await fetchTenantBackupApi();
      await syncAdminAuditEvents();
      return { ok: true, data: JSON.stringify(backup, null, 2) };
    } catch (err) {
      handleApiSessionFailure(err);
      return {
        ok: false,
        error: err instanceof ApiError ? err.message : 'Unable to export tenant backup.',
      };
    }
  };

  const restoreBackupJson = async (
    jsonText: string,
  ): Promise<ActionResult<Record<string, number>>> => {
    const denied = requireAdmin<Record<string, number>>();
    if (denied) return denied;
    try {
      const parsed = JSON.parse(jsonText) as Record<string, unknown>;
      const res = await restoreTenantBackupApi(parsed);
      await refreshWorkspaceData();
      return { ok: true, data: res.counts };
    } catch (err) {
      handleApiSessionFailure(err);
      return {
        ok: false,
        error:
          err instanceof SyntaxError
            ? 'Invalid JSON backup file.'
            : err instanceof ApiError
              ? err.message
              : 'Unable to restore tenant backup.',
      };
    }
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
        confirmRecovery,
        activeAssignmentId,
        setActiveAssignmentId,
        selectedSessionForDetailId,
        setSelectedSessionForDetailId,
        academicLoading,
        academicError,
        refreshAcademicSetup,
        createAcademicPeriod,
        updateAcademicPeriodStatus,
        createClassDivision,
        updateClassDivision,
        toggleClassStatus,
        createSubject,
        updateSubject,
        toggleSubjectStatus,
        facultyLoading,
        facultyError,
        refreshFacultyData,
        createFaculty,
        updateFaculty,
        toggleFacultyStatus,
        importFacultyRows,
        createAssignment,
        endAssignment,
        studentsLoading,
        studentsError,
        refreshStudents,
        createStudent,
        updateStudent,
        importStudentRows,
        submitLectureSession,
        checkSessionByIdempotencyKey,
        correctAttendanceOutcome,
        deleteLectureSession,
        logReportExport,
        submitSupportTicket,
        updateInstitutionConfig,
        exportBackupJson,
        restoreBackupJson,
        refreshWorkspaceData,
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
