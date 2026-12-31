import React, { useMemo } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Eye,
  GraduationCap,
  MapPin,
  Play,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useAttendance } from '../store/AttendanceContext';
import {
  buildSessionKey,
  calculateAttendancePercentage,
  getTodayLocalIsoDate,
} from '../utils/attendanceMath';

export function FacultyDashboard() {
  const {
    currentUser,
    institution,
    activePeriod,
    assignments,
    subjects,
    classes,
    students,
    sessions,
    navigateTo,
    setActiveAssignmentId,
    setSelectedSessionForDetailId,
  } = useAttendance();

  const todayDate = getTodayLocalIsoDate();

  const myActiveAssignments = useMemo(() => {
    if (!currentUser?.facultyId) return [];
    return assignments.filter(
      (a) =>
        a.facultyId === currentUser.facultyId &&
        a.status === 'Active' &&
        (!activePeriod || a.periodId === activePeriod.id),
    );
  }, [assignments, currentUser, activePeriod]);

  const mySessions = useMemo(() => {
    if (!currentUser?.facultyId) return [];
    return sessions.filter((s) => s.facultyId === currentUser.facultyId);
  }, [sessions, currentUser]);

  const stats = useMemo(() => {
    let totalPresent = 0;
    let totalEligible = 0;
    for (const s of mySessions) {
      totalPresent += s.rosterSnapshot.filter((r) => r.outcome === 'Present').length;
      totalEligible += s.rosterSnapshot.length;
    }
    const rate = calculateAttendancePercentage(totalPresent, totalEligible);

    const assignedClassIds = new Set(myActiveAssignments.map((a) => a.classId));
    const activeEnrolledCount = students.filter(
      (st) => st.status === 'Active' && assignedClassIds.has(st.classId),
    ).length;

    const totalPlanned = myActiveAssignments.reduce((acc, asg) => {
      const sub = subjects.find((s) => s.id === asg.subjectId);
      return acc + (sub?.plannedLectures ?? 0);
    }, 0);

    return {
      rate,
      assignedCount: myActiveAssignments.length,
      recordedCount: mySessions.length,
      totalPlanned,
      activeEnrolledCount,
    };
  }, [mySessions, myActiveAssignments, students, subjects]);

  if (!currentUser) return null;

  const handleStartSession = (assignmentId: string) => {
    setActiveAssignmentId(assignmentId);
    navigateTo('take-attendance');
  };

  return (
    <div className="space-y-8">
      {/* Welcome Banner */}
      <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
            Faculty Workspace · {activePeriod?.name ?? 'Active Term'}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-on-surface mt-1">
            Welcome back, {currentUser.name}
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            {currentUser.title}
            {currentUser.department ? ` · ${currentUser.department}` : ''} ·{' '}
            <span className="font-medium text-on-surface">{todayDate}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => navigateTo('attendance-marks')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-outline-variant bg-surface-container-lowest text-sm font-medium text-on-surface hover:border-primary hover:text-primary transition-colors whitespace-nowrap"
          >
            <Award className="w-4 h-4 text-primary" />
            <span>Attendance &amp; Marks</span>
          </button>
          <button
            type="button"
            onClick={() => navigateTo('history')}
            className="px-4 py-2.5 rounded-lg border border-outline-variant bg-surface-container-lowest text-sm font-medium text-on-surface hover:border-primary hover:text-primary transition-colors whitespace-nowrap"
          >
            Session History
          </button>
          {myActiveAssignments[0] && (
            <button
              type="button"
              onClick={() => handleStartSession(myActiveAssignments[0].id)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-primary text-on-primary text-sm font-medium hover:bg-primary-container transition-colors whitespace-nowrap"
            >
              <ClipboardCheck className="w-4 h-4" />
              <span>Take Attendance</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Summary Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-on-surface-variant">Recorded Attendance Rate</p>
              <p className="font-display text-2xl font-bold text-on-surface mt-1 tabular-nums">
                {stats.rate.formattedPercentage}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-primary-fixed text-primary">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
          <p className="text-xs text-on-surface-variant mt-3 tabular-nums">
            {stats.rate.eligibleCount > 0
              ? `${stats.rate.presentCount} present / ${stats.rate.eligibleCount} eligible marks`
              : 'No recorded sessions in selected term'}
          </p>
        </div>

        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-on-surface-variant">Active Assignments</p>
              <p className="font-display text-2xl font-bold text-on-surface mt-1 tabular-nums">
                {stats.assignedCount} Classes
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-secondary-fixed text-on-secondary-fixed">
              <BookOpen className="w-5 h-5" />
            </div>
          </div>
          <p className="text-xs text-on-surface-variant mt-3">
            Scoped strictly to your active term roster
          </p>
        </div>

        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-on-surface-variant">Conducted / Remaining</p>
              <p className="font-display text-2xl font-bold text-on-surface mt-1 tabular-nums">
                {stats.recordedCount}
                {institution.creditTrackingEnabled && stats.totalPlanned > 0 ? (
                  <span className="text-sm font-normal text-on-surface-variant">
                    {' '}
                    / {Math.max(0, stats.totalPlanned - stats.recordedCount)} left
                  </span>
                ) : null}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-tertiary-fixed text-on-tertiary-fixed-variant">
              <Calendar className="w-5 h-5" />
            </div>
          </div>
          <p className="text-xs text-on-surface-variant mt-3">
            {institution.creditTrackingEnabled
              ? `${stats.totalPlanned} planned credit lectures (1 credit = 15)`
              : 'Credit tracking disabled by admin'}
          </p>
        </div>

        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-on-surface-variant">Active Students</p>
              <p className="font-display text-2xl font-bold text-on-surface mt-1 tabular-nums">
                {stats.activeEnrolledCount}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-primary-fixed text-primary">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <p className="text-xs text-on-surface-variant mt-3">
            Active learners across assigned divisions
          </p>
        </div>
      </div>

      {/* Assigned Subjects & Classes */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-on-surface">
              Assigned Subjects &amp; Classes
            </h2>
            <p className="text-sm text-on-surface-variant">
              Select a subject and class division to record lecture attendance for {todayDate}.
            </p>
          </div>
        </div>

        {myActiveAssignments.length === 0 ? (
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-8 text-center space-y-2">
            <GraduationCap className="w-8 h-8 text-on-surface-variant mx-auto" />
            <h3 className="font-display text-base font-semibold text-on-surface">
              No Active Teaching Assignments
            </h3>
            <p className="text-sm text-on-surface-variant max-w-md mx-auto">
              You do not currently have active subject and class assignments for{' '}
              {activePeriod?.name ?? 'this period'}. Please contact your College Administrator to configure assignments.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {myActiveAssignments.map((asg, index) => {
              const subject = subjects.find((s) => s.id === asg.subjectId);
              const cls = classes.find((c) => c.id === asg.classId);
              if (!subject || !cls) return null;

              const activeRosterCount = students.filter(
                (st) =>
                  st.classId === cls.id &&
                  st.periodId === asg.periodId &&
                  st.status === 'Active',
              ).length;

              const recordedForAsg = mySessions.filter((s) => s.assignmentId === asg.id).length;
              const remainingLectures = Math.max(0, subject.plannedLectures - recordedForAsg);

              const todaySessionKey = buildSessionKey(
                asg.periodId,
                asg.classId,
                asg.subjectId,
                todayDate,
                asg.timeSlot,
              );
              const todayExisting = sessions.find((s) => s.sessionKey === todaySessionKey);

              return (
                <div
                  key={asg.id}
                  className={`bg-surface-container-lowest rounded-xl p-6 flex flex-col justify-between transition-colors ${
                    index === 0 && !todayExisting
                      ? 'border-2 border-primary'
                      : 'border border-outline-variant'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <span className="font-mono text-xs font-semibold text-primary">
                        {subject.code} · {cls.name} - Div {cls.division}
                      </span>
                      {todayExisting ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-on-tertiary-fixed-variant">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Recorded Today
                        </span>
                      ) : (
                        <span className="text-xs font-medium text-on-surface-variant">
                          {cls.academicYear}
                        </span>
                      )}
                    </div>

                    <h3 className="font-display text-lg font-bold text-on-surface">
                      {subject.name}
                    </h3>

                    <div className="grid grid-cols-2 gap-3 my-4 bg-surface-container-low p-3.5 rounded-lg border border-outline-variant text-sm">
                      <div className="flex items-center gap-2 min-w-0">
                        <MapPin className="w-4 h-4 text-on-surface-variant shrink-0" />
                        <div className="min-w-0">
                          <p className="text-[11px] text-on-surface-variant">Lecture Room</p>
                          <p className="font-medium text-on-surface truncate">{asg.room}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 min-w-0">
                        <Clock className="w-4 h-4 text-on-surface-variant shrink-0" />
                        <div className="min-w-0">
                          <p className="text-[11px] text-on-surface-variant">Time Slot</p>
                          <p className="font-medium text-on-surface truncate tabular-nums">
                            {asg.timeSlot}
                          </p>
                        </div>
                      </div>
                    </div>

                    {institution.creditTrackingEnabled && (
                      <div className="text-xs text-on-surface-variant mb-4 tabular-nums">
                        Credits: <strong className="text-on-surface">{subject.credits}</strong> ·{' '}
                        Recorded: <strong className="text-on-surface">{recordedForAsg}</strong> /{' '}
                        {subject.plannedLectures} lectures ({remainingLectures} remaining)
                      </div>
                    )}
                  </div>

                  <div className="pt-4 border-t border-outline-variant flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 text-xs text-on-surface-variant tabular-nums">
                      <Users className="w-4 h-4" />
                      {activeRosterCount} Active Students
                    </span>

                    {todayExisting ? (
                      <button
                        type="button"
                        onClick={() => setSelectedSessionForDetailId(todayExisting.id)}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-outline-variant text-sm font-medium text-primary hover:bg-surface-container-low transition-colors whitespace-nowrap"
                      >
                        <Eye className="w-4 h-4" />
                        <span>Inspect Saved Session</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleStartSession(asg.id)}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-on-primary text-sm font-medium hover:bg-primary-container transition-colors whitespace-nowrap"
                      >
                        <Play className="w-4 h-4" />
                        <span>Start Attendance Session</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Recent Submitted Sessions */}
      <section className="bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-outline-variant flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-on-surface">
              Recent Lecture Sessions
            </h2>
            <p className="text-xs text-on-surface-variant">
              Click any saved lecture session to review the snapshot or perform an audited correction.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigateTo('history')}
            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline whitespace-nowrap"
          >
            <span>All Sessions</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {mySessions.length === 0 ? (
          <div className="p-8 text-center text-sm text-on-surface-variant">
            No attendance sessions have been submitted yet for your account.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-container-low border-b border-outline-variant text-xs font-medium text-on-surface-variant">
                  <th className="py-3 px-6">Date &amp; Slot</th>
                  <th className="py-3 px-6">Subject</th>
                  <th className="py-3 px-6">Class / Division</th>
                  <th className="py-3 px-6 text-right">Attendance</th>
                  <th className="py-3 px-6">Status</th>
                  <th className="py-3 px-6 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant text-sm">
                {mySessions.slice(0, 6).map((ses) => {
                  const present = ses.rosterSnapshot.filter((r) => r.outcome === 'Present').length;
                  const eligible = ses.rosterSnapshot.length;
                  const pct = calculateAttendancePercentage(present, eligible);
                  return (
                    <tr key={ses.id} className="hover:bg-surface-container-low/60 transition-colors">
                      <td className="py-3.5 px-6 tabular-nums">
                        <div className="font-medium text-on-surface">{ses.date}</div>
                        <div className="text-xs text-on-surface-variant">{ses.timeSlot}</div>
                      </td>
                      <td className="py-3.5 px-6">
                        <span className="font-mono text-xs font-medium text-primary mr-1.5">
                          {ses.subjectCode}
                        </span>
                        <span className="text-on-surface">{ses.subjectName}</span>
                      </td>
                      <td className="py-3.5 px-6 text-on-surface-variant">{ses.className}</td>
                      <td className="py-3.5 px-6 text-right tabular-nums">
                        <span className="font-semibold text-on-surface">
                          {pct.formattedPercentage}
                        </span>
                        <span className="text-xs text-on-surface-variant ml-1.5">
                          ({present}/{eligible})
                        </span>
                      </td>
                      <td className="py-3.5 px-6">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${
                            ses.status === 'Corrected'
                              ? 'bg-secondary-fixed text-on-secondary-fixed'
                              : 'bg-tertiary-fixed text-on-tertiary-fixed-variant'
                          }`}
                        >
                          {ses.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedSessionForDetailId(ses.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-outline-variant text-xs font-medium text-primary hover:border-primary hover:bg-surface-container-low whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Inspect</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
