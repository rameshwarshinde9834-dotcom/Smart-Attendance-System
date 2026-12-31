import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  ClipboardCheck,
  Download,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';
import {
  fetchAttendanceAndMarksApi,
  type AttendanceAndMarksResponse,
} from '../api/reportsAndSupportApi';
import { useAttendance } from '../store/AttendanceContext';
import { exportToCsv } from '../utils/attendanceMath';
import {
  ATTENDANCE_GRADING_TIERS,
  AttendanceLevelBadge,
  MarksOutOfFiveBadge,
} from './AttendanceMarksBadge';

export function AttendanceMarksPage() {
  const { activePeriod, currentUser, sessions, navigateTo } = useAttendance();

  const [subjectId, setSubjectId] = useState<string>('');
  const [classId, setClassId] = useState<string>('All');
  const [search, setSearch] = useState<string>('');
  const [lowAttendanceOnly, setLowAttendanceOnly] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'subject' | 'overall'>('subject');

  const [report, setReport] = useState<AttendanceAndMarksResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadMarks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAttendanceAndMarksApi({
        periodId: activePeriod?.id,
        subjectId: subjectId && subjectId !== 'All' ? subjectId : undefined,
        classId: classId !== 'All' ? classId : undefined,
        search: search.trim() || undefined,
        lowAttendanceOnly,
      });
      setReport(res);
      if (!subjectId && res.subjects.length > 0) {
        setSubjectId(res.subjects[0].id);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load attendance and marks calculation.',
      );
    } finally {
      setLoading(false);
    }
  }, [activePeriod?.id, subjectId, classId, search, lowAttendanceOnly]);

  useEffect(() => {
    void loadMarks();
  }, [loadMarks, sessions.length]);

  const selectedSubject = useMemo(
    () => report?.subjects.find((s) => s.id === subjectId) ?? null,
    [report, subjectId],
  );

  const filteredClassesForSubject = useMemo(() => {
    if (!report) return [];
    if (!subjectId || subjectId === 'All') return report.classes;
    const sub = report.subjects.find((s) => s.id === subjectId);
    if (!sub || sub.assignedClassIds.length === 0) return report.classes;
    return report.classes.filter((c) => sub.assignedClassIds.includes(c.id));
  }, [report, subjectId]);

  const displayedRows = useMemo(() => {
    if (!report) return [];
    if (!subjectId || subjectId === 'All') return report.rows;
    return report.rows.filter((r) => r.subjectId === subjectId);
  }, [report, subjectId]);

  const handleExportCsv = () => {
    if (!report) return;
    if (viewMode === 'subject') {
      exportToCsv(
        `attendance-marks-${selectedSubject?.code ?? 'all'}-${activePeriod?.code ?? 'term'}.csv`,
        [
          'Roll No.',
          'Student Name',
          'Subject Code',
          'Subject Name',
          'Class',
          'Division',
          'Total Lectures',
          'Present',
          'Absent',
          'Attendance %',
          'Marks / 5',
          'Status',
        ],
        displayedRows.map((row) => [
          row.rollNo,
          row.studentName,
          row.subjectCode,
          row.subjectName,
          row.className,
          row.division,
          row.totalLectures,
          row.attendedLectures,
          row.absentLectures,
          row.formattedPercentage,
          row.hasMarks && row.marks !== null ? `${row.marks}/5` : 'Pending (0 lectures)',
          row.level,
        ]),
        [
          `Faculty: ${currentUser?.name ?? 'Faculty'}`,
          `Term: ${activePeriod?.name ?? 'All Terms'}`,
          `Subject: ${selectedSubject ? `${selectedSubject.code} - ${selectedSubject.name}` : 'All Assigned Subjects'}`,
        ],
      );
      return;
    }

    exportToCsv(
      `attendance-marks-overall-${activePeriod?.code ?? 'term'}.csv`,
      [
        'Roll No.',
        'Student Name',
        'Class',
        'Division',
        'Subjects',
        'Total Lectures',
        'Present',
        'Absent',
        'Attendance %',
        'Marks / 5',
        'Status',
      ],
      report.overallSummary.map((row) => [
        row.rollNo,
        row.studentName,
        row.className,
        row.division,
        row.subjectsCount,
        row.totalLectures,
        row.attendedLectures,
        row.absentLectures,
        row.formattedPercentage,
        row.hasMarks && row.marks !== null ? `${row.marks}/5` : 'Pending (0 lectures)',
        row.level,
      ]),
      [
        `Faculty: ${currentUser?.name ?? 'Faculty'}`,
        `Term: ${activePeriod?.name ?? 'All Terms'}`,
      ],
    );
  };

  if (!currentUser) return null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
            Faculty Grading &amp; Attendance Summary · {activePeriod?.name ?? 'Active Term'}
          </p>
          <h1 className="font-display text-2xl font-bold text-on-surface mt-1">
            Attendance &amp; Marks
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Live attendance percentages and automatic marks out of 5 computed dynamically from
            recorded lectures in MongoDB.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void loadMarks()}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-outline-variant bg-surface-container-lowest text-sm font-medium text-on-surface hover:border-primary hover:text-primary transition-colors disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Recalculate</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={loading || !report || displayedRows.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-outline-variant bg-surface-container-lowest text-sm font-medium text-on-surface hover:border-primary hover:text-primary transition-colors disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => navigateTo('take-attendance')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-on-primary text-sm font-medium hover:bg-primary-container transition-colors"
          >
            <ClipboardCheck className="w-4 h-4" />
            <span>Take Attendance</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-on-surface-variant">
              Lectures Conducted
            </span>
            <BookOpen className="w-4 h-4 text-primary" />
          </div>
          <p className="font-display text-2xl font-bold text-on-surface mt-1.5 tabular-nums">
            {report?.stats.totalLecturesConducted ?? 0}
          </p>
          <p className="text-xs text-on-surface-variant mt-1">
            {selectedSubject ? `${selectedSubject.code} scope` : 'Across assigned classes'}
          </p>
        </div>

        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-on-surface-variant">Students Listed</span>
            <Users className="w-4 h-4 text-primary" />
          </div>
          <p className="font-display text-2xl font-bold text-on-surface mt-1.5 tabular-nums">
            {report?.stats.totalStudents ?? 0}
          </p>
          <p className="text-xs text-on-surface-variant mt-1">
            {report?.stats.gradedCount ?? 0} graded student-subject entries
          </p>
        </div>

        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-on-surface-variant">
              Average Attendance
            </span>
            <Award className="w-4 h-4 text-on-tertiary-fixed-variant" />
          </div>
          <p className="font-display text-2xl font-bold text-on-surface mt-1.5 tabular-nums">
            {report ? `${report.stats.averagePercentage}%` : '0%'}
          </p>
          <p className="text-xs text-on-surface-variant mt-1">
            Exact unrounded values used for marks
          </p>
        </div>

        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-on-surface-variant">
              Low Attendance (&lt;{report?.stats.lowAttendanceThreshold ?? 75}%)
            </span>
            <AlertTriangle className="w-4 h-4 text-warning" />
          </div>
          <p className="font-display text-2xl font-bold text-on-surface mt-1.5 tabular-nums">
            {report?.stats.lowAttendanceCount ?? 0}
          </p>
          <p className="text-xs text-on-surface-variant mt-1">
            Students below attendance threshold
          </p>
        </div>
      </div>

      {/* Filters & Rubric */}
      <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <div className="lg:col-span-2">
            <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
              Assigned Subject
            </label>
            <select
              value={subjectId}
              onChange={(e) => {
                setSubjectId(e.target.value);
                setClassId('All');
              }}
              className="w-full px-3 py-2 rounded-lg border border-outline-variant bg-surface-container-lowest text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
            >
              {(report?.subjects ?? []).length > 1 && (
                <option value="All">All My Assigned Subjects</option>
              )}
              {(report?.subjects ?? []).map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.code} — {sub.name} ({sub.credits} Cr)
                </option>
              ))}
              {(report?.subjects ?? []).length === 0 && (
                <option value="">No assigned subjects</option>
              )}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
              Class &amp; Division
            </label>
            <select
              value={classId}
              onChange={(e) => setClassId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-outline-variant bg-surface-container-lowest text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
            >
              <option value="All">All Assigned Classes</option>
              {filteredClassesForSubject.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name} (Div {cls.division})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
              Search Student
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Roll no. or student name..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-outline-variant bg-surface-container-lowest text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setLowAttendanceOnly((prev) => !prev)}
              className={`w-full px-3 py-2 rounded-lg border text-xs font-semibold transition-colors ${
                lowAttendanceOnly
                  ? 'border-warning bg-warning-container text-on-warning-container'
                  : 'border-outline-variant bg-surface-container-low text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {lowAttendanceOnly ? 'Showing Low Attendance Only' : 'Filter: Low Attendance (<75%)'}
            </button>
          </div>
        </div>

        {/* View Toggle & Grading Criteria */}
        <div className="pt-3 border-t border-outline-variant flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="inline-flex rounded-lg border border-outline-variant p-0.5 bg-surface-container-low self-start">
            <button
              type="button"
              onClick={() => setViewMode('subject')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                viewMode === 'subject'
                  ? 'bg-surface-container-lowest text-primary shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Subject-wise Marks
            </button>
            <button
              type="button"
              onClick={() => setViewMode('overall')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                viewMode === 'overall'
                  ? 'bg-surface-container-lowest text-primary shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Overall Summary
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-on-surface-variant">
            <span className="font-semibold text-on-surface mr-1">Grading Scale (Marks / 5):</span>
            {ATTENDANCE_GRADING_TIERS.map((tier) => (
              <span
                key={tier.label}
                className="px-2 py-0.5 rounded bg-surface-container-low border border-outline-variant/60 tabular-nums"
              >
                {tier.label}: <strong className="text-on-surface">{tier.marks}</strong>
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Content */}
      {error && (
        <div className="bg-error-container border border-error/20 rounded-xl p-4 flex items-center justify-between gap-4 text-sm text-error">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadMarks()}
            className="px-3 py-1.5 rounded-lg bg-surface-container-lowest text-error font-semibold border border-error/20"
          >
            Retry
          </button>
        </div>
      )}

      {loading && !report ? (
        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-12 flex flex-col items-center justify-center gap-3 text-on-surface-variant">
          <div className="w-7 h-7 rounded-full border-2 border-primary border-t-transparent animate-spin" />
          <p className="text-sm font-medium">Calculating attendance percentages and marks...</p>
        </div>
      ) : (report?.subjects ?? []).length === 0 ? (
        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-12 text-center">
          <BookOpen className="w-10 h-10 text-on-surface-variant/60 mx-auto mb-3" />
          <h2 className="text-base font-semibold text-on-surface">
            No Assigned Subjects Found
          </h2>
          <p className="text-sm text-on-surface-variant mt-1 max-w-md mx-auto">
            Once an administrator assigns you to a subject and class in the active academic term,
            student attendance percentages and automatic marks will appear here.
          </p>
        </div>
      ) : viewMode === 'subject' ? (
        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden">
          {displayedRows.length === 0 ? (
            <div className="p-10 text-center text-sm text-on-surface-variant">
              No student attendance records match the current filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-surface-container-low border-b border-outline-variant text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                    <th className="py-3 px-4">Roll No.</th>
                    <th className="py-3 px-4">Student Name</th>
                    {subjectId === 'All' && <th className="py-3 px-4">Subject</th>}
                    <th className="py-3 px-4">Class</th>
                    <th className="py-3 px-4 text-right">Total Lectures</th>
                    <th className="py-3 px-4 text-right">Present</th>
                    <th className="py-3 px-4 text-right">Absent</th>
                    <th className="py-3 px-4 text-right">Attendance %</th>
                    <th className="py-3 px-4 text-center">Marks / 5</th>
                    <th className="py-3 px-4">Level</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant text-sm">
                  {displayedRows.map((row) => (
                    <tr
                      key={row.key}
                      className="hover:bg-surface-container-low/60 transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-on-surface whitespace-nowrap">
                        {row.rollNo}
                      </td>
                      <td className="py-3 px-4 font-medium text-on-surface">
                        <div>{row.studentName}</div>
                        {row.studentStatus !== 'Active' && (
                          <span className="text-[11px] text-on-surface-variant">
                            ({row.studentStatus})
                          </span>
                        )}
                      </td>
                      {subjectId === 'All' && (
                        <td className="py-3 px-4 text-xs text-on-surface-variant">
                          <span className="font-semibold text-on-surface">{row.subjectCode}</span>{' '}
                          · {row.subjectName}
                        </td>
                      )}
                      <td className="py-3 px-4 text-xs text-on-surface-variant whitespace-nowrap">
                        {row.className} {row.division ? `(${row.division})` : ''}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-on-surface">
                        {row.totalLectures}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums font-medium text-on-tertiary-fixed-variant">
                        {row.attendedLectures}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-error">
                        {row.absentLectures}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums font-semibold text-on-surface">
                        {row.formattedPercentage}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <MarksOutOfFiveBadge marks={row.marks} hasMarks={row.hasMarks} />
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <AttendanceLevelBadge
                          level={row.level}
                          totalLectures={row.totalLectures}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden">
          {(report?.overallSummary ?? []).length === 0 ? (
            <div className="p-10 text-center text-sm text-on-surface-variant">
              No student summary rows match the current filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-surface-container-low border-b border-outline-variant text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                    <th className="py-3 px-4">Roll No.</th>
                    <th className="py-3 px-4">Student Name</th>
                    <th className="py-3 px-4">Class</th>
                    <th className="py-3 px-4 text-right">Subjects</th>
                    <th className="py-3 px-4 text-right">Total Lectures</th>
                    <th className="py-3 px-4 text-right">Present</th>
                    <th className="py-3 px-4 text-right">Absent</th>
                    <th className="py-3 px-4 text-right">Attendance %</th>
                    <th className="py-3 px-4 text-center">Marks / 5</th>
                    <th className="py-3 px-4">Level</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant text-sm">
                  {(report?.overallSummary ?? []).map((row) => (
                    <tr
                      key={row.studentId}
                      className="hover:bg-surface-container-low/60 transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-on-surface whitespace-nowrap">
                        {row.rollNo}
                      </td>
                      <td className="py-3 px-4 font-medium text-on-surface">
                        {row.studentName}
                      </td>
                      <td className="py-3 px-4 text-xs text-on-surface-variant whitespace-nowrap">
                        {row.className} {row.division ? `(${row.division})` : ''}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-on-surface-variant">
                        {row.subjectsCount}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-on-surface">
                        {row.totalLectures}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums font-medium text-on-tertiary-fixed-variant">
                        {row.attendedLectures}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-error">
                        {row.absentLectures}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums font-semibold text-on-surface">
                        {row.formattedPercentage}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <MarksOutOfFiveBadge marks={row.marks} hasMarks={row.hasMarks} />
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <AttendanceLevelBadge
                          level={row.level}
                          totalLectures={row.totalLectures}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
