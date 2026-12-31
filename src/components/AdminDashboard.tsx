import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Download,
  FileWarning,
  GraduationCap,
  TrendingUp,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  fetchOversightReportApi,
  type OversightReportResponse,
} from '../api/reportsAndSupportApi';
import { useAttendance } from '../store/AttendanceContext';
import { calculateAttendancePercentage, exportToCsv, formatLocalDateTime } from '../utils/attendanceMath';
import { AdminAttendancePerformanceSection } from './AdminAttendancePerformanceSection';

export function AdminDashboard() {
  const {
    periods,
    selectedPeriodId,
    setSelectedPeriodId,
    faculty,
    subjects,
    assignments,
    students,
    sessions,
    navigateTo,
    setSelectedSessionForDetailId,
    logReportExport,
  } = useAttendance();

  const [oversight, setOversight] = useState<OversightReportResponse | null>(null);

  const selectedPeriod = periods.find((p) => p.id === selectedPeriodId) ?? periods[0];

  const periodSubjects = useMemo(
    () => subjects.filter((s) => s.periodId === selectedPeriodId && s.status === 'Active'),
    [subjects, selectedPeriodId],
  );

  const periodStudents = useMemo(
    () => students.filter((s) => s.periodId === selectedPeriodId && s.status === 'Active'),
    [students, selectedPeriodId],
  );

  const activeFacultyCount = useMemo(
    () => faculty.filter((f) => f.status === 'Active').length,
    [faculty],
  );

  const periodSessions = useMemo(
    () => sessions.filter((s) => s.periodId === selectedPeriodId),
    [sessions, selectedPeriodId],
  );

  const periodAssignments = useMemo(
    () => assignments.filter((a) => a.periodId === selectedPeriodId && a.status === 'Active'),
    [assignments, selectedPeriodId],
  );

  const lecturesRemaining = useMemo(() => {
    if (oversight?.totals) return oversight.totals.totalLecturesRemaining;
    const totalPlanned = periodAssignments.reduce((acc, asg) => {
      const sub = subjects.find((s) => s.id === asg.subjectId);
      return acc + (sub?.plannedLectures ?? 0);
    }, 0);
    return Math.max(0, totalPlanned - periodSessions.length);
  }, [oversight, periodAssignments, subjects, periodSessions.length]);

  const pendingReviewCount = useMemo(
    () => periodSessions.filter((s) => s.status === 'Pending Review').length,
    [periodSessions],
  );

  useEffect(() => {
    if (!selectedPeriodId) return;
    let cancelled = false;
    fetchOversightReportApi({ periodId: selectedPeriodId })
      .then((res) => {
        if (!cancelled) setOversight(res);
      })
      .catch(() => {
        // Fallback smoothly to synced context counts if oversight fetch is transient
      });
    return () => {
      cancelled = true;
    };
  }, [selectedPeriodId, periodSessions.length]);

  const handleExportOverview = () => {
    const headers = [
      'Session ID',
      'Date',
      'Subject Code',
      'Subject Name',
      'Class & Division',
      'Faculty',
      'Present',
      'Eligible',
      'Rate',
      'Status',
    ];
    const rows = periodSessions.map((s) => {
      const pres = s.rosterSnapshot.filter((r) => r.outcome === 'Present').length;
      const calc = calculateAttendancePercentage(pres, s.rosterSnapshot.length);
      return [
        s.id,
        s.date,
        s.subjectCode,
        s.subjectName,
        s.className,
        s.facultyName,
        pres,
        s.rosterSnapshot.length,
        calc.formattedPercentage,
        s.status,
      ];
    });
    exportToCsv(
      `admin-overview-${selectedPeriod?.code ?? 'period'}.csv`,
      headers,
      rows,
      [
        `Academic Period: ${selectedPeriod?.name ?? 'All'}`,
        `Generated At: ${new Date().toISOString()}`,
      ],
    );
    void logReportExport('Admin Dashboard Summary', rows.length, `Period: ${selectedPeriod?.name}`);
  };

  return (
    <div className="space-y-8">
      {/* Page Header & Academic Period Selector */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-on-surface tracking-tight">
            Administrator Dashboard
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Institutional attendance overview, faculty progress, and administrative controls.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label htmlFor="admin-period-select" className="text-sm font-medium text-on-surface-variant whitespace-nowrap">
              Academic Period:
            </label>
            <select
              id="admin-period-select"
              value={selectedPeriodId}
              onChange={(e) => setSelectedPeriodId(e.target.value)}
              className="bg-surface-container-lowest border border-outline-variant rounded-lg px-3 py-2 text-sm font-medium text-on-surface focus:outline-none focus:border-primary"
            >
              {periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.status})
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={handleExportOverview}
            className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-on-primary rounded-lg text-sm font-medium hover:bg-primary-container transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>Export Report</span>
          </button>
        </div>
      </div>

      {/* Key Metrics */}
      <section aria-label="Key Performance Indicators" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-on-surface-variant">Total Faculty</span>
            <div className="w-8 h-8 rounded-lg bg-primary-fixed flex items-center justify-center text-primary">
              <UserCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-display text-2xl font-bold text-on-surface tabular-nums">
              {activeFacultyCount}
            </span>
            <span className="text-[11px] text-on-surface-variant tabular-nums">
              {faculty.length} total
            </span>
          </div>
        </div>

        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-on-surface-variant">Total Students</span>
            <div className="w-8 h-8 rounded-lg bg-primary-fixed flex items-center justify-center text-primary">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-display text-2xl font-bold text-on-surface tabular-nums">
              {periodStudents.length}
            </span>
            <span className="text-[11px] text-on-surface-variant">Active rosters</span>
          </div>
        </div>

        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-on-surface-variant">Total Subjects</span>
            <div className="w-8 h-8 rounded-lg bg-secondary-container flex items-center justify-center text-on-secondary-container">
              <BookOpen className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-display text-2xl font-bold text-on-surface tabular-nums">
              {periodSubjects.length}
            </span>
            <span className="text-[11px] text-on-surface-variant">
              {selectedPeriod?.code ?? 'Term'}
            </span>
          </div>
        </div>

        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-on-surface-variant">Lectures Conducted</span>
            <div className="w-8 h-8 rounded-lg bg-tertiary-fixed flex items-center justify-center text-on-tertiary-fixed-variant">
              <ClipboardCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-display text-2xl font-bold text-on-surface tabular-nums">
              {oversight?.sessionsCount ?? periodSessions.length}
            </span>
            <span className="text-[11px] text-on-tertiary-fixed-variant font-medium">Committed</span>
          </div>
        </div>

        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-on-surface-variant">Lectures Remaining</span>
            <div className="w-8 h-8 rounded-lg bg-secondary-container flex items-center justify-center text-on-secondary-container">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-display text-2xl font-bold text-on-surface tabular-nums">
              {lecturesRemaining}
            </span>
            <span className="text-[11px] text-on-surface-variant">Credit balance</span>
          </div>
        </div>

        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-on-surface-variant">Attendance Overview</span>
            <div className="w-8 h-8 rounded-lg bg-tertiary-fixed flex items-center justify-center text-on-tertiary-fixed-variant">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-display text-2xl font-bold text-on-surface tabular-nums">
              {oversight?.overall.formattedPercentage ?? 'N/A'}
            </span>
            <span className="text-[11px] text-on-surface-variant">Term avg</span>
          </div>
        </div>
      </section>

      {/* Faculty Overview Summary */}
      <section className="bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-outline-variant flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-on-surface">
              Faculty Overview
            </h2>
            <p className="text-xs text-on-surface-variant mt-0.5">
              Faculty lecture progress and attendance rates across assigned classes.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigateTo('faculty')}
            className="text-sm font-medium text-primary hover:underline whitespace-nowrap shrink-0"
          >
            Manage Faculty
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface-container-low border-b border-outline-variant text-xs font-medium text-on-surface-variant">
                <th className="px-5 py-3">Faculty</th>
                <th className="px-5 py-3">Department</th>
                <th className="px-5 py-3 text-right">Conducted</th>
                <th className="px-5 py-3 text-right">Remaining</th>
                <th className="px-5 py-3 text-right">Attendance Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant text-sm">
              {(oversight?.facultyWise ?? []).length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-6 text-center text-xs text-on-surface-variant">
                    No faculty lecture sessions recorded yet for {selectedPeriod?.name}.
                  </td>
                </tr>
              ) : (
                oversight!.facultyWise.map((row) => (
                  <tr key={row.facultyId} className="hover:bg-surface-container-low/60">
                    <td className="px-5 py-3 font-medium text-on-surface">{row.facultyName}</td>
                    <td className="px-5 py-3 text-on-surface-variant">{row.department}</td>
                    <td className="px-5 py-3 text-right tabular-nums">{row.lecturesConducted}</td>
                    <td className="px-5 py-3 text-right tabular-nums">{row.lecturesRemaining}</td>
                    <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums">
                      {row.formattedPercentage}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Two-Column Activity & Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-8 bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-outline-variant flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-on-surface">
                Recent Attendance Activity
              </h2>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Click any session row to inspect the roster snapshot or record an authorized correction.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigateTo('reports')}
              className="text-sm font-medium text-primary hover:underline whitespace-nowrap shrink-0"
            >
              View Reports
            </button>
          </div>

          {periodSessions.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-semibold text-on-surface">
                No lecture sessions recorded for {selectedPeriod?.name}
              </p>
              <p className="text-xs text-on-surface-variant">
                Once faculty submit attendance for assigned subjects, sessions will appear here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-surface-container-low border-b border-outline-variant text-xs font-medium text-on-surface-variant">
                    <th className="px-5 py-3">Course &amp; Section</th>
                    <th className="px-5 py-3">Faculty</th>
                    <th className="px-5 py-3">Recorded</th>
                    <th className="px-5 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant text-sm">
                  {periodSessions.slice(0, 6).map((ses) => {
                    const present = ses.rosterSnapshot.filter((r) => r.outcome === 'Present').length;
                    const total = ses.rosterSnapshot.length;
                    return (
                      <tr
                        key={ses.id}
                        onClick={() => setSelectedSessionForDetailId(ses.id)}
                        className="hover:bg-surface-container-low/70 cursor-pointer transition-colors"
                      >
                        <td className="px-5 py-3.5">
                          <div className="font-medium text-on-surface">
                            {ses.subjectCode}: {ses.subjectName}
                          </div>
                          <div className="text-xs text-on-surface-variant tabular-nums">
                            {ses.className} · {present}/{total} Present
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-on-surface">{ses.facultyName}</td>
                        <td className="px-5 py-3.5 text-xs text-on-surface-variant tabular-nums whitespace-nowrap">
                          {ses.date} · {formatLocalDateTime(ses.submittedAt).split(',').pop()?.trim()}
                        </td>
                        <td className="px-5 py-3.5">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium whitespace-nowrap ${
                              ses.status === 'Saved'
                                ? 'bg-tertiary-fixed text-on-tertiary-fixed-variant'
                                : ses.status === 'Corrected'
                                  ? 'bg-secondary-container text-on-secondary-container'
                                  : 'bg-warning-container text-on-warning-container'
                            }`}
                          >
                            {ses.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="lg:col-span-4 space-y-4">
          <h2 className="font-display text-lg font-semibold text-on-surface">
            Quick Setup &amp; Oversight
          </h2>

          <button
            type="button"
            onClick={() => navigateTo('subjects')}
            className="w-full text-left bg-surface-container-lowest border border-outline-variant rounded-xl p-5 flex items-start gap-4 hover:border-primary transition-colors group"
          >
            <div className="w-10 h-10 rounded-lg bg-primary-fixed flex items-center justify-center text-primary shrink-0">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="font-display text-sm font-semibold text-on-surface group-hover:text-primary transition-colors">
                Manage Subjects &amp; Credits
              </h3>
              <p className="text-xs text-on-surface-variant mt-1">
                Configure course codes, credit limits (1 = 15 lectures), and class assignments.
              </p>
            </div>
            <ChevronRight className="w-4 h-4 text-on-surface-variant group-hover:text-primary shrink-0 mt-1" />
          </button>

          <button
            type="button"
            onClick={() => navigateTo('academic-setup')}
            className="w-full text-left bg-surface-container-lowest border border-outline-variant rounded-xl p-5 flex items-start gap-4 hover:border-primary transition-colors group"
          >
            <div className="w-10 h-10 rounded-lg bg-primary-fixed flex items-center justify-center text-primary shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="font-display text-sm font-semibold text-on-surface group-hover:text-primary transition-colors">
                Manage Academic Periods
              </h3>
              <p className="text-xs text-on-surface-variant mt-1">
                Configure semester dates, classes, and FY/SY/TY divisions.
              </p>
            </div>
            <ChevronRight className="w-4 h-4 text-on-surface-variant group-hover:text-primary shrink-0 mt-1" />
          </button>

          <button
            type="button"
            onClick={() => {
              const flagged = periodSessions.find((s) => s.status === 'Pending Review') ?? periodSessions[0];
              if (flagged) setSelectedSessionForDetailId(flagged.id);
              else navigateTo('audit');
            }}
            className="w-full text-left bg-surface-container-lowest border border-outline-variant rounded-xl p-5 flex items-start gap-4 hover:border-primary transition-colors group"
          >
            <div className="w-10 h-10 rounded-lg bg-error-container flex items-center justify-center text-on-error-container shrink-0">
              <FileWarning className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="font-display text-sm font-semibold text-on-surface group-hover:text-primary transition-colors tabular-nums">
                Review {pendingReviewCount} Session{pendingReviewCount === 1 ? '' : 's'} Pending Review
              </h3>
              <p className="text-xs text-on-surface-variant mt-1">
                Inspect submitted lecture logs or apply authorized corrections with audit reason.
              </p>
            </div>
            <ChevronRight className="w-4 h-4 text-on-surface-variant group-hover:text-primary shrink-0 mt-1" />
          </button>

          <button
            type="button"
            onClick={() => navigateTo('students')}
            className="w-full text-left bg-surface-container-lowest border border-outline-variant rounded-xl p-5 flex items-start gap-4 hover:border-primary transition-colors group"
          >
            <div className="w-10 h-10 rounded-lg bg-secondary-container flex items-center justify-center text-on-secondary-container shrink-0">
              <Upload className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="font-display text-sm font-semibold text-on-surface group-hover:text-primary transition-colors">
                Import Student Rosters
              </h3>
              <p className="text-xs text-on-surface-variant mt-1">
                Upload CSV/Excel enrollment files, handle transfers, and update class divisions.
              </p>
            </div>
            <ChevronRight className="w-4 h-4 text-on-surface-variant group-hover:text-primary shrink-0 mt-1" />
          </button>
        </section>
      </div>

      {/* Attendance Performance & Automatic Marks (Read-Only) */}
      <AdminAttendancePerformanceSection
        periodId={selectedPeriodId}
        sessionsVersion={periodSessions.length}
      />
    </div>
  );
}
