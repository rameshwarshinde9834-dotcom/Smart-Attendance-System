import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCheck,
  CheckCircle2,
  Clock,
  CloudUpload,
  Eye,
  HelpCircle,
  MapPin,
  RefreshCw,
  RotateCcw,
  Search,
  Users,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { useAttendance } from '../store/AttendanceContext';
import type { AttendanceOutcome, LectureSession, SessionAttendanceRow } from '../types/attendance';
import {
  buildSessionKey,
  generateCorrelationId,
  getTodayLocalIsoDate,
} from '../utils/attendanceMath';

export function TakeAttendancePage() {
  const {
    currentUser,
    activePeriod,
    assignments,
    subjects,
    classes,
    students,
    sessions,
    activeAssignmentId,
    setActiveAssignmentId,
    submitLectureSession,
    checkSessionByIdempotencyKey,
    setSelectedSessionForDetailId,
    navigateTo,
  } = useAttendance();

  const myAssignments = useMemo(() => {
    if (!currentUser?.facultyId) return [];
    return assignments.filter(
      (a) =>
        a.facultyId === currentUser.facultyId &&
        a.status === 'Active' &&
        (!activePeriod || a.periodId === activePeriod.id),
    );
  }, [assignments, currentUser, activePeriod]);

  const selectedAssignment = useMemo(
    () =>
      myAssignments.find((a) => a.id === activeAssignmentId) ?? myAssignments[0] ?? null,
    [myAssignments, activeAssignmentId],
  );

  const selectedSubject = useMemo(
    () => subjects.find((s) => s.id === selectedAssignment?.subjectId) ?? null,
    [subjects, selectedAssignment],
  );

  const selectedClass = useMemo(
    () => classes.find((c) => c.id === selectedAssignment?.classId) ?? null,
    [classes, selectedAssignment],
  );

  const [lectureDate, setLectureDate] = useState<string>(() => getTodayLocalIsoDate());
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [marks, setMarks] = useState<Record<string, AttendanceOutcome | undefined>>({});
  const [validationError, setValidationError] = useState<string | null>(null);
  const [highlightUnmarked, setHighlightUnmarked] = useState<boolean>(false);
  const [simulateNetworkDrop, setSimulateNetworkDrop] = useState<boolean>(false);
  const [pendingIdempotencyKey, setPendingIdempotencyKey] = useState<string>(() =>
    generateCorrelationId('IDEMP'),
  );
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [uncertainSaveMessage, setUncertainSaveMessage] = useState<string | null>(null);
  const [duplicateSession, setDuplicateSession] = useState<LectureSession | null>(null);
  const [committedSession, setCommittedSession] = useState<LectureSession | null>(null);

  // Active-only eligible roster for selected class & academic period (PRD FR-STU-02, FR-STU-05)
  const eligibleRoster = useMemo(() => {
    if (!selectedAssignment) return [];
    return students
      .filter(
        (st) =>
          st.classId === selectedAssignment.classId &&
          st.periodId === selectedAssignment.periodId &&
          st.status === 'Active',
      )
      .sort((a, b) => a.rollNo.localeCompare(b.rollNo));
  }, [students, selectedAssignment]);

  // Pre-existing session check for selected class/subject/date/slot (FR-ATT-04)
  const existingSessionForKey = useMemo(() => {
    if (!selectedAssignment || !lectureDate) return undefined;
    const key = buildSessionKey(
      selectedAssignment.periodId,
      selectedAssignment.classId,
      selectedAssignment.subjectId,
      lectureDate,
      selectedAssignment.timeSlot,
    );
    return sessions.find((s) => s.sessionKey === key);
  }, [selectedAssignment, lectureDate, sessions]);

  // Reset form state smoothly when assignment or date changes
  useEffect(() => {
    setMarks({});
    setValidationError(null);
    setHighlightUnmarked(false);
    setUncertainSaveMessage(null);
    setDuplicateSession(null);
    setCommittedSession(null);
    setPendingIdempotencyKey(generateCorrelationId('IDEMP'));
  }, [selectedAssignment?.id, lectureDate]);

  const filteredRoster = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return eligibleRoster;
    return eligibleRoster.filter(
      (st) =>
        st.name.toLowerCase().includes(q) || st.rollNo.toLowerCase().includes(q),
    );
  }, [eligibleRoster, searchQuery]);

  const presentCount = useMemo(
    () => eligibleRoster.filter((st) => marks[st.id] === 'Present').length,
    [eligibleRoster, marks],
  );
  const absentCount = useMemo(
    () => eligibleRoster.filter((st) => marks[st.id] === 'Absent').length,
    [eligibleRoster, marks],
  );
  const unmarkedCount = eligibleRoster.length - presentCount - absentCount;

  const setStudentMark = (studentId: string, outcome: AttendanceOutcome) => {
    setMarks((prev) => ({ ...prev, [studentId]: outcome }));
    setValidationError(null);
  };

  const handleMarkAllPresent = () => {
    const next: Record<string, AttendanceOutcome> = {};
    for (const st of eligibleRoster) {
      next[st.id] = 'Present';
    }
    setMarks(next);
    setValidationError(null);
    setHighlightUnmarked(false);
  };

  const handleClearAll = () => {
    setMarks({});
    setValidationError(null);
    setHighlightUnmarked(false);
  };

  const handleSubmit = async () => {
    if (!selectedAssignment || isSubmitting) return;
    setValidationError(null);
    setUncertainSaveMessage(null);
    setDuplicateSession(null);

    if (eligibleRoster.length === 0) {
      setValidationError(
        'Cannot submit attendance: the assigned class has zero active students in the roster.',
      );
      return;
    }

    if (unmarkedCount > 0) {
      setHighlightUnmarked(true);
      setValidationError(
        `${unmarkedCount} eligible student(s) remain unmarked. Mark every student Present or Absent before submitting.`,
      );
      return;
    }

    setIsSubmitting(true);
    const rosterSnapshot: SessionAttendanceRow[] = eligibleRoster.map((st) => ({
      studentId: st.id,
      rollNo: st.rollNo,
      studentName: st.name,
      studentStatusAtTime: st.status,
      outcome: marks[st.id]!,
    }));

    try {
      const res = await submitLectureSession({
        assignmentId: selectedAssignment.id,
        date: lectureDate || '2026-12-17',
        idempotencyKey: pendingIdempotencyKey,
        rosterSnapshot,
        simulateNetworkUncertainty: simulateNetworkDrop,
      });

      if (res.ok && res.data) {
        setCommittedSession(res.data);
        setHighlightUnmarked(false);
        return;
      }

      if (res.code === 'DUPLICATE_SESSION' && res.data) {
        setDuplicateSession(res.data);
        setValidationError(res.error ?? 'A session for this class and slot already exists.');
        return;
      }

      if (res.code === 'NETWORK_UNCERTAIN') {
        setUncertainSaveMessage(
          res.error ??
            'Save status not confirmed. Check session status or retry safely without creating duplicates.',
        );
        return;
      }

      setValidationError(res.error ?? 'Unable to record attendance session.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCheckStatusOrRetry = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    setValidationError(null);

    try {
      const existing = await checkSessionByIdempotencyKey(pendingIdempotencyKey);
      if (existing) {
        setUncertainSaveMessage(null);
        setSimulateNetworkDrop(false);
        setCommittedSession(existing);
        return;
      }

      if (!selectedAssignment) {
        return;
      }

      const rosterSnapshot: SessionAttendanceRow[] = eligibleRoster.map((st) => ({
        studentId: st.id,
        rollNo: st.rollNo,
        studentName: st.name,
        studentStatusAtTime: st.status,
        outcome: (marks[st.id] ?? 'Present') as AttendanceOutcome,
      }));

      const retryRes = await submitLectureSession({
        assignmentId: selectedAssignment.id,
        date: lectureDate,
        idempotencyKey: pendingIdempotencyKey,
        rosterSnapshot,
        simulateNetworkUncertainty: false,
      });

      if (retryRes.ok && retryRes.data) {
        setUncertainSaveMessage(null);
        setSimulateNetworkDrop(false);
        setCommittedSession(retryRes.data);
      } else {
        setValidationError(retryRes.error ?? 'Retry failed. Your draft marks are preserved.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!currentUser) return null;

  // Empty assignments guard (PRD Flow 11.6: No assignment)
  if (!selectedAssignment || !selectedSubject || !selectedClass) {
    return (
      <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-10 text-center max-w-xl mx-auto space-y-4">
        <AlertTriangle className="w-10 h-10 text-error mx-auto" />
        <h1 className="font-display text-xl font-bold text-on-surface">
          No Active Teaching Assignment
        </h1>
        <p className="text-sm text-on-surface-variant">
          Attendance marking is unavailable because you do not have an active subject and class
          assignment for {activePeriod?.name ?? 'the current term'}. Please contact your College Administrator.
        </p>
        <button
          type="button"
          onClick={() => navigateTo('dashboard')}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-on-primary text-sm font-medium"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Return to Dashboard</span>
        </button>
      </div>
    );
  }

  // Confirmed Success State (PRD FR-ATT-05 / Flow 11.1)
  if (committedSession) {
    const presentSaved = committedSession.rosterSnapshot.filter(
      (r) => r.outcome === 'Present',
    ).length;
    return (
      <div className="max-w-2xl mx-auto bg-surface-container-lowest border border-outline-variant rounded-xl p-6 sm:p-8 space-y-6">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-xl bg-tertiary-fixed text-on-tertiary-fixed-variant flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-on-tertiary-fixed-variant">
              Session Committed
            </p>
            <h1 className="font-display text-2xl font-bold text-on-surface mt-0.5">
              Attendance Recorded Successfully
            </h1>
            <p className="text-sm text-on-surface-variant mt-1">
              All {committedSession.rosterSnapshot.length} eligible student statuses were saved atomically
              and appended to the institutional audit ledger.
            </p>
          </div>
        </div>

        <div className="bg-surface-container-low border border-outline-variant rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          <div>
            <span className="text-xs text-on-surface-variant block">Subject &amp; Code</span>
            <span className="font-semibold text-on-surface">
              {committedSession.subjectCode} — {committedSession.subjectName}
            </span>
          </div>
          <div>
            <span className="text-xs text-on-surface-variant block">Class &amp; Division</span>
            <span className="font-semibold text-on-surface">{committedSession.className}</span>
          </div>
          <div>
            <span className="text-xs text-on-surface-variant block">Date &amp; Slot</span>
            <span className="font-semibold text-on-surface tabular-nums">
              {committedSession.date} · {committedSession.timeSlot}
            </span>
          </div>
          <div>
            <span className="text-xs text-on-surface-variant block">Recorded Summary</span>
            <span className="font-semibold text-on-surface tabular-nums">
              {presentSaved} Present · {committedSession.rosterSnapshot.length - presentSaved} Absent
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={() => navigateTo('dashboard')}
            className="px-4 py-2.5 rounded-lg border border-outline-variant text-sm font-medium text-on-surface hover:bg-surface-container-low"
          >
            Return to Dashboard
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedSessionForDetailId(committedSession.id);
              navigateTo('history');
            }}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-primary text-on-primary text-sm font-medium hover:bg-primary-container"
          >
            <Eye className="w-4 h-4" />
            <span>View in Session History</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-28 sm:pb-24">
      {/* Header & Session Context */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-on-surface-variant mb-1">
            <button
              type="button"
              onClick={() => navigateTo('dashboard')}
              className="hover:text-primary transition-colors"
            >
              Faculty Dashboard
            </button>
            <span>/</span>
            <span className="text-primary font-medium">{selectedSubject.code}</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-on-surface">
            {selectedSubject.name} ({selectedSubject.code})
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            {selectedClass.name} - Division {selectedClass.division} · {activePeriod?.name} ·{' '}
            {currentUser.name}
          </p>
        </div>

        {/* Assignment & Date Selectors */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-lg px-3 py-2">
            <label
              htmlFor="assignment-selector"
              className="block text-[11px] font-medium text-on-surface-variant mb-0.5"
            >
              Assigned Subject / Class
            </label>
            <select
              id="assignment-selector"
              value={selectedAssignment.id}
              onChange={(e) => setActiveAssignmentId(e.target.value)}
              className="bg-transparent text-sm font-medium text-on-surface focus:outline-none w-full"
            >
              {myAssignments.map((asg) => {
                const sub = subjects.find((s) => s.id === asg.subjectId);
                const cls = classes.find((c) => c.id === asg.classId);
                return (
                  <option key={asg.id} value={asg.id}>
                    {sub?.code} · {cls?.name} - Div {cls?.division} ({asg.timeSlot})
                  </option>
                );
              })}
            </select>
          </div>

          <div className="bg-surface-container-lowest border border-outline-variant rounded-lg px-3 py-2">
            <label
              htmlFor="lecture-date"
              className="block text-[11px] font-medium text-on-surface-variant mb-0.5"
            >
              Lecture Date
            </label>
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-primary shrink-0" />
              <input
                id="lecture-date"
                type="date"
                value={lectureDate}
                onChange={(e) => setLectureDate(e.target.value)}
                className="bg-transparent text-sm font-medium text-on-surface focus:outline-none tabular-nums"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Session Context Details Bar */}
      <div className="bg-surface-container-low border border-outline-variant rounded-xl px-4 py-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-on-surface-variant">
        <span className="inline-flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-primary" />
          Slot: <strong className="text-on-surface tabular-nums">{selectedAssignment.timeSlot}</strong>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5 text-primary" />
          Room: <strong className="text-on-surface">{selectedAssignment.room}</strong>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Users className="w-3.5 h-3.5 text-primary" />
          Active Roster Policy:{' '}
          <strong className="text-on-surface">Transferred &amp; inactive students excluded</strong>
        </span>
      </div>

      {/* Duplicate Session Alert (FR-ATT-04) */}
      {(existingSessionForKey || duplicateSession) && (
        <div className="bg-error-container border border-error/30 text-on-error-container rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="text-sm">
              <p className="font-semibold">
                Attendance session already exists for {selectedSubject.code} on {lectureDate}
              </p>
              <p className="text-xs mt-0.5">
                Duplicate sessions for the same date, class, subject, and time slot are blocked by institution policy.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              setSelectedSessionForDetailId((duplicateSession ?? existingSessionForKey)!.id)
            }
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-surface-container-lowest border border-outline-variant text-xs font-semibold text-primary hover:border-primary whitespace-nowrap shrink-0"
          >
            <Eye className="w-4 h-4" />
            <span>Open Saved Session</span>
          </button>
        </div>
      )}

      {/* Uncertain Save / Network Recovery Banner (PRD Flow 11.2 / FR-ATT-08) */}
      {uncertainSaveMessage && (
        <div className="bg-surface-container-lowest border-2 border-error rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <WifiOff className="w-5 h-5 text-error shrink-0 mt-0.5" />
            <div className="text-sm">
              <p className="font-semibold text-error">Save status not confirmed</p>
              <p className="text-xs text-on-surface-variant mt-0.5">{uncertainSaveMessage}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCheckStatusOrRetry}
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${isSubmitting ? 'animate-spin' : ''}`} />
            <span>Check Status / Retry</span>
          </button>
        </div>
      )}

      {/* Validation Error Banner */}
      {validationError && !uncertainSaveMessage && (
        <div className="bg-error-container text-on-error-container rounded-xl p-4 flex items-center gap-3 text-sm">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{validationError}</span>
        </div>
      )}

      {/* Live Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 flex items-center justify-between gap-2">
          <div>
            <p className="text-xs text-on-surface-variant">Eligible Students</p>
            <p className="font-display text-2xl font-bold text-on-surface mt-0.5 tabular-nums">
              {eligibleRoster.length}
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-primary-fixed text-primary flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 flex items-center justify-between gap-2">
          <div>
            <p className="text-xs text-on-surface-variant">Marked Present</p>
            <p className="font-display text-2xl font-bold text-on-tertiary-fixed-variant mt-0.5 tabular-nums">
              {presentCount}
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-tertiary-fixed text-on-tertiary-fixed-variant flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 flex items-center justify-between gap-2">
          <div>
            <p className="text-xs text-on-surface-variant">Marked Absent</p>
            <p className="font-display text-2xl font-bold text-error mt-0.5 tabular-nums">
              {absentCount}
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-error-container text-error flex items-center justify-center shrink-0">
            <XCircle className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 flex items-center justify-between gap-2">
          <div>
            <p className="text-xs text-on-surface-variant">Unmarked Counter</p>
            <p
              className={`font-display text-2xl font-bold mt-0.5 tabular-nums ${
                unmarkedCount > 0 ? 'text-primary' : 'text-on-surface-variant'
              }`}
            >
              {unmarkedCount}
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-secondary-fixed text-secondary flex items-center justify-center shrink-0">
            <HelpCircle className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Roster Toolbar & Table */}
      <div className="bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden">
        <div className="p-4 border-b border-outline-variant flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative w-full md:w-80">
            <Search className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search student name or roll no..."
              className="w-full pl-9 pr-3 py-2 bg-background border border-outline-variant rounded-lg text-sm focus:outline-none focus:border-primary"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleMarkAllPresent}
              disabled={eligibleRoster.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-outline-variant bg-surface-container-lowest text-xs font-medium text-on-surface hover:border-primary hover:text-primary disabled:opacity-50 whitespace-nowrap"
            >
              <CheckCheck className="w-4 h-4" />
              <span>Mark All Present</span>
            </button>
            <button
              type="button"
              onClick={handleClearAll}
              disabled={eligibleRoster.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-outline-variant bg-surface-container-lowest text-xs font-medium text-on-surface hover:border-primary hover:text-primary disabled:opacity-50 whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Clear All</span>
            </button>
          </div>
        </div>

        {/* Empty Roster State (PRD FR-STU-05) */}
        {eligibleRoster.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Users className="w-9 h-9 text-on-surface-variant mx-auto" />
            <h2 className="font-display text-base font-semibold text-on-surface">
              Empty Student Roster
            </h2>
            <p className="text-sm text-on-surface-variant max-w-md mx-auto">
              There are zero active students assigned to {selectedClass.name} - Div{' '}
              {selectedClass.division}. Administrator roster setup is required before recording attendance.
            </p>
          </div>
        ) : filteredRoster.length === 0 ? (
          <div className="p-8 text-center text-sm text-on-surface-variant space-y-2">
            <p>No students match &ldquo;{searchQuery}&rdquo;.</p>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-primary font-medium hover:underline"
            >
              Clear search filter
            </button>
          </div>
        ) : (
          <div className="divide-y divide-outline-variant">
            {/* Desktop Header Row */}
            <div className="hidden sm:grid sm:grid-cols-12 bg-surface-container-low px-6 py-3 text-xs font-medium text-on-surface-variant">
              <div className="col-span-3">Roll No / ID</div>
              <div className="col-span-5">Student Name</div>
              <div className="col-span-4 text-right">Attendance Outcome</div>
            </div>

            {filteredRoster.map((student) => {
              const currentOutcome = marks[student.id];
              const isUnmarkedWarning = highlightUnmarked && !currentOutcome;
              return (
                <div
                  key={student.id}
                  className={`px-4 sm:px-6 py-3.5 flex flex-col sm:grid sm:grid-cols-12 sm:items-center gap-3 transition-colors ${
                    isUnmarkedWarning ? 'bg-error-container/40' : 'hover:bg-surface-container-low/50'
                  }`}
                >
                  <div className="sm:col-span-3 flex items-center justify-between sm:block">
                    <span className="font-mono text-xs font-semibold text-primary tabular-nums">
                      {student.rollNo}
                    </span>
                    {isUnmarkedWarning && (
                      <span className="sm:hidden text-[11px] font-semibold text-error">
                        Selection Required
                      </span>
                    )}
                  </div>

                  <div className="sm:col-span-5 min-w-0">
                    <p className="text-sm font-medium text-on-surface truncate">{student.name}</p>
                    <p className="text-xs text-on-surface-variant truncate">{student.email}</p>
                    {isUnmarkedWarning && (
                      <p className="hidden sm:block text-[11px] font-medium text-error mt-0.5">
                        Unmarked — select Present or Absent
                      </p>
                    )}
                  </div>

                  <div className="sm:col-span-4 flex sm:justify-end">
                    <div
                      role="group"
                      aria-label={`Attendance status for ${student.name}`}
                      className="inline-flex w-full sm:w-auto bg-surface-container p-1 rounded-lg border border-outline-variant"
                    >
                      <button
                        type="button"
                        onClick={() => setStudentMark(student.id, 'Present')}
                        className={`flex-1 sm:flex-initial px-4 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                          currentOutcome === 'Present'
                            ? 'bg-primary text-on-primary'
                            : 'text-on-surface-variant hover:text-on-surface'
                        }`}
                      >
                        Present
                      </button>
                      <button
                        type="button"
                        onClick={() => setStudentMark(student.id, 'Absent')}
                        className={`flex-1 sm:flex-initial px-4 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                          currentOutcome === 'Absent'
                            ? 'bg-error text-on-error'
                            : 'text-on-surface-variant hover:text-on-surface'
                        }`}
                      >
                        Absent
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Compact Sticky Bottom Action Bar (<=15% viewport height on 360px mobile) */}
      <div className="fixed bottom-0 left-0 lg:left-64 right-0 z-30 bg-surface-container-lowest border-t border-outline-variant px-4 sm:px-8 py-2.5 shadow-md">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-4 text-xs">
            <span className="text-on-surface-variant tabular-nums">
              {unmarkedCount === 0 && eligibleRoster.length > 0 ? (
                <strong className="text-on-tertiary-fixed-variant">
                  Ready to commit ({presentCount}P / {absentCount}A)
                </strong>
              ) : (
                <span>
                  Unmarked: <strong className="text-on-surface">{unmarkedCount}</strong>
                </span>
              )}
            </span>

            {import.meta.env.DEV && (
              <label className="hidden md:inline-flex items-center gap-1.5 text-on-surface-variant cursor-pointer">
                <input
                  type="checkbox"
                  checked={simulateNetworkDrop}
                  onChange={(e) => setSimulateNetworkDrop(e.target.checked)}
                  className="rounded border-outline-variant text-primary focus:ring-primary"
                />
                <span>Simulate Network Drop (Test Recovery)</span>
              </label>
            )}
          </div>

          <div className="flex items-center gap-2.5 ml-auto">
            <button
              type="button"
              onClick={() => navigateTo('dashboard')}
              className="px-3.5 py-2 rounded-lg border border-outline-variant text-xs font-medium text-on-surface hover:bg-surface-container-low whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isSubmitting || Boolean(existingSessionForKey)}
              onClick={() => void handleSubmit()}
              className="inline-flex items-center gap-2 px-4 sm:px-5 py-2 rounded-lg bg-primary text-on-primary text-xs sm:text-sm font-medium hover:bg-primary-container disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <CloudUpload className="w-4 h-4 shrink-0" />
              <span>{isSubmitting ? 'Saving...' : 'Submit Attendance Session'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
