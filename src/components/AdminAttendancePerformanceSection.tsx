import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Download,
  Lock,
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
import { AttendanceLevelBadge, MarksOutOfFiveBadge } from './AttendanceMarksBadge';

export function AdminAttendancePerformanceSection({
  periodId,
  sessionsVersion,
}: {
  periodId: string;
  sessionsVersion: number;
}) {
  const { institution, periods, logReportExport } = useAttendance();

  const [subjectId, setSubjectId] = useState<string>('All');
  const [classId, setClassId] = useState<string>('All');
  const [division, setDivision] = useState<string>('All');
  const [studentId, setStudentId] = useState<string>('All');
  const [search, setSearch] = useState<string>('');
  const [lowAttendanceOnly, setLowAttendanceOnly] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'subject' | 'overall'>('subject');

  const [data, setData] = useState<AttendanceAndMarksResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const threshold = institution.attendanceThresholdPercent ?? 75;

  const loadData = useCallback(async () => {
    if (!periodId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAttendanceAndMarksApi({
        periodId,
        subjectId: subjectId !== 'All' ? subjectId : undefined,
        classId: classId !== 'All' ? classId : undefined,
        division: division !== 'All' ? division : undefined,
        studentId: studentId !== 'All' ? studentId : undefined,
        search: search.trim() || undefined,
        lowAttendanceOnly,
        lowAttendanceThreshold: threshold,
      });
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load attendance performance summary.',
      );
    } finally {
      setLoading(false);
    }
  }, [periodId, subjectId, classId, division, studentId, search, lowAttendanceOnly, threshold]);

  useEffect(() => {
    void loadData();
  }, [loadData, sessionsVersion]);

  const distinctDivisions = useMemo(() => {
    if (!data) return [];
    return Array.from(new Set(data.classes.map((c) => c.division).filter(Boolean))).sort();
  }, [data]);

  const handleExportCsv = () => {
    if (!data) return;
    const periodLabel = periods.find((p) => p.id === periodId)?.code ?? periodId;
    if (viewMode === 'subject') {
      exportToCsv(
        `admin-attendance-marks-${periodLabel}.csv`,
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
          'Level',
        ],
        data.rows.map((r) => [
          r.rollNo,
          r.studentName,
          r.subjectCode,
          r.subjectName,
          r.className,
          r.division,
          r.totalLectures,
          r.attendedLectures,
          r.absentLectures,
          r.formattedPercentage,
          r.hasMarks && r.marks !== null ? `${r.marks}/5` : 'Pending (0 lectures)',
          r.level,
        ]),
        [
          `Term: ${periodLabel}`,
          `Filter: Subject=${subjectId}, Class=${classId}, Division=${division}, LowOnly=${lowAttendanceOnly}`,
        ],
      );
      void logReportExport(
        'Admin Attendance & Marks (Subject-wise)',
        data.rows.length,
        `Period=${periodLabel}`,
      );
      return;
    }

    exportToCsv(
      `admin-attendance-marks-overall-${periodLabel}.csv`,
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
        'Level',
      ],
      data.overallSummary.map((r) => [
        r.rollNo,
        r.studentName,
        r.className,
        r.division,
        r.subjectsCount,
        r.totalLectures,
        r.attendedLectures,
        r.absentLectures,
        r.formattedPercentage,
        r.hasMarks && r.marks !== null ? `${r.marks}/5` : 'Pending (0 lectures)',
        r.level,
      ]),
      [`Term: ${periodLabel}`],
    );
    void logReportExport(
      'Admin Attendance & Marks (Overall)',
      data.overallSummary.length,
      `Period=${periodLabel}`,
    );
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="font-display text-lg font-semibold text-on-surface">
              Attendance Performance &amp; Automatic Marks
            </h2>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-surface-container-high text-on-surface-variant">
              <Lock className="w-3 h-3" />
              Read-Only
            </span>
          </div>
          <p className="text-xs text-on-surface-variant mt-0.5">
            Automatically calculated out of 5 from verified lecture attendance in MongoDB.
            Filter by subject, class, division, student, or low-attendance threshold ({threshold}%).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-outline-variant bg-surface-container-lowest text-xs font-medium text-on-surface hover:border-primary hover:text-primary transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!data || (viewMode === 'subject' ? data.rows.length : data.overallSummary.length) === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-outline-variant bg-surface-container-lowest text-xs font-medium text-on-surface hover:border-primary hover:text-primary transition-colors disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Overall Statistics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-on-surface-variant">
            <span>Overall Avg Attendance</span>
            <Award className="w-4 h-4 text-primary" />
          </div>
          <p className="font-display text-xl font-bold text-on-surface mt-1 tabular-nums">
            {data ? `${data.stats.averagePercentage}%` : '0%'}
          </p>
          <p className="text-[11px] text-on-surface-variant mt-0.5 tabular-nums">
            {data?.stats.gradedCount ?? 0} graded entries
          </p>
        </div>

        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-on-surface-variant">
            <span>Lectures Conducted</span>
            <BookOpen className="w-4 h-4 text-primary" />
          </div>
          <p className="font-display text-xl font-bold text-on-surface mt-1 tabular-nums">
            {data?.stats.totalLecturesConducted ?? 0}
          </p>
          <p className="text-[11px] text-on-surface-variant mt-0.5">
            In selected filter scope
          </p>
        </div>

        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-on-surface-variant">
            <span>Students Monitored</span>
            <Users className="w-4 h-4 text-primary" />
          </div>
          <p className="font-display text-xl font-bold text-on-surface mt-1 tabular-nums">
            {data?.stats.totalStudents ?? 0}
          </p>
          <p className="text-[11px] text-on-surface-variant mt-0.5 tabular-nums">
            {data?.stats.totalRecords ?? 0} subject enrollments
          </p>
        </div>

        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-on-surface-variant">
            <span>Low Attendance (&lt;{threshold}%)</span>
            <AlertTriangle className="w-4 h-4 text-on-warning-container" />
          </div>
          <p className="font-display text-xl font-bold text-error mt-1 tabular-nums">
            {data?.stats.lowAttendanceCount ?? 0}
          </p>
          <p className="text-[11px] text-on-surface-variant mt-0.5">
            Below institutional threshold
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">
              Subject
            </label>
            <select
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-outline-variant bg-surface-container-lowest text-xs text-on-surface"
            >
              <option value="All">All Subjects</option>
              {(data?.subjects ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">
              Class
            </label>
            <select
              value={classId}
              onChange={(e) => setClassId(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-outline-variant bg-surface-container-lowest text-xs text-on-surface"
            >
              <option value="All">All Classes</option>
              {(data?.classes ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.division})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">
              Division
            </label>
            <select
              value={division}
              onChange={(e) => setDivision(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-outline-variant bg-surface-container-lowest text-xs text-on-surface"
            >
              <option value="All">All Divisions</option>
              {distinctDivisions.map((div) => (
                <option key={div} value={div}>
                  Division {div}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">
              Student
            </label>
            <select
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-outline-variant bg-surface-container-lowest text-xs text-on-surface"
            >
              <option value="All">All Students</option>
              {(data?.students ?? []).map((st) => (
                <option key={st.id} value={st.id}>
                  {st.rollNo} — {st.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">
              Search
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-on-surface-variant absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Roll, name, subject..."
                className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-outline-variant bg-surface-container-lowest text-xs text-on-surface"
              />
            </div>
          </div>

          <div>
            <button
              type="button"
              onClick={() => setLowAttendanceOnly((prev) => !prev)}
              className={`w-full px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                lowAttendanceOnly
                  ? 'border-warning bg-warning-container text-on-warning-container'
                  : 'border-outline-variant bg-surface-container-low text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {lowAttendanceOnly ? `Low Only (<${threshold}%)` : `Low Attendance (<${threshold}%)`}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline-variant">
          <div className="inline-flex rounded-lg border border-outline-variant p-0.5 bg-surface-container-low">
            <button
              type="button"
              onClick={() => setViewMode('subject')}
              className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                viewMode === 'subject'
                  ? 'bg-surface-container-lowest text-primary'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Subject-wise Breakdown
            </button>
            <button
              type="button"
              onClick={() => setViewMode('overall')}
              className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                viewMode === 'overall'
                  ? 'bg-surface-container-lowest text-primary'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Overall Student Summary
            </button>
          </div>
          <span className="text-[11px] text-on-surface-variant">
            {viewMode === 'subject'
              ? `${data?.rows.length ?? 0} student-subject rows`
              : `${data?.overallSummary.length ?? 0} student summary rows`}
          </span>
        </div>
      </div>

      {error && (
        <div className="bg-error-container text-on-error-container rounded-xl p-4 text-xs flex items-center justify-between">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadData()}
            className="px-3 py-1 rounded bg-surface-container-lowest font-semibold"
          >
            Retry
          </button>
        </div>
      )}

      {/* Table */}
      <div className="bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden">
        {loading && !data ? (
          <div className="p-8 text-center text-sm text-on-surface-variant">
            Loading attendance performance and marks...
          </div>
        ) : viewMode === 'subject' ? (
          (data?.rows ?? []).length === 0 ? (
            <div className="p-8 text-center text-sm text-on-surface-variant">
              No attendance &amp; marks records found for the selected filters.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[460px]">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-surface-container-low border-b border-outline-variant text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                    <th className="py-2.5 px-4">Roll No.</th>
                    <th className="py-2.5 px-4">Student Name</th>
                    <th className="py-2.5 px-4">Subject</th>
                    <th className="py-2.5 px-4">Class</th>
                    <th className="py-2.5 px-4 text-right">Total Lectures</th>
                    <th className="py-2.5 px-4 text-right">Present</th>
                    <th className="py-2.5 px-4 text-right">Absent</th>
                    <th className="py-2.5 px-4 text-right">Attendance %</th>
                    <th className="py-2.5 px-4 text-center">Marks / 5</th>
                    <th className="py-2.5 px-4">Level</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant text-sm">
                  {(data?.rows ?? []).map((row) => (
                    <tr key={row.key} className="hover:bg-surface-container-low/60">
                      <td className="py-2.5 px-4 font-mono text-xs font-semibold text-primary whitespace-nowrap">
                        {row.rollNo}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-on-surface">{row.studentName}</td>
                      <td className="py-2.5 px-4 text-xs text-on-surface-variant">
                        <span className="font-semibold text-on-surface">{row.subjectCode}</span> ·{' '}
                        {row.subjectName}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-on-surface-variant whitespace-nowrap">
                        {row.className} {row.division ? `(${row.division})` : ''}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums">{row.totalLectures}</td>
                      <td className="py-2.5 px-4 text-right tabular-nums text-on-tertiary-fixed-variant font-medium">
                        {row.attendedLectures}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums text-error">
                        {row.absentLectures}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums font-semibold">
                        {row.formattedPercentage}
                      </td>
                      <td className="py-2.5 px-4 text-center whitespace-nowrap">
                        <MarksOutOfFiveBadge marks={row.marks} hasMarks={row.hasMarks} />
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <AttendanceLevelBadge level={row.level} totalLectures={row.totalLectures} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : (data?.overallSummary ?? []).length === 0 ? (
          <div className="p-8 text-center text-sm text-on-surface-variant">
            No overall student attendance records match the selected filters.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[460px]">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10">
                <tr className="bg-surface-container-low border-b border-outline-variant text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                  <th className="py-2.5 px-4">Roll No.</th>
                  <th className="py-2.5 px-4">Student Name</th>
                  <th className="py-2.5 px-4">Class</th>
                  <th className="py-2.5 px-4 text-right">Subjects</th>
                  <th className="py-2.5 px-4 text-right">Total Lectures</th>
                  <th className="py-2.5 px-4 text-right">Present</th>
                  <th className="py-2.5 px-4 text-right">Absent</th>
                  <th className="py-2.5 px-4 text-right">Attendance %</th>
                  <th className="py-2.5 px-4 text-center">Marks / 5</th>
                  <th className="py-2.5 px-4">Level</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant text-sm">
                {(data?.overallSummary ?? []).map((row) => (
                  <tr key={row.studentId} className="hover:bg-surface-container-low/60">
                    <td className="py-2.5 px-4 font-mono text-xs font-semibold text-primary whitespace-nowrap">
                      {row.rollNo}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-on-surface">{row.studentName}</td>
                    <td className="py-2.5 px-4 text-xs text-on-surface-variant whitespace-nowrap">
                      {row.className} {row.division ? `(${row.division})` : ''}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-on-surface-variant">
                      {row.subjectsCount}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums">{row.totalLectures}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-on-tertiary-fixed-variant font-medium">
                      {row.attendedLectures}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-error">
                      {row.absentLectures}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums font-semibold">
                      {row.formattedPercentage}
                    </td>
                    <td className="py-2.5 px-4 text-center whitespace-nowrap">
                      <MarksOutOfFiveBadge marks={row.marks} hasMarks={row.hasMarks} />
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <AttendanceLevelBadge level={row.level} totalLectures={row.totalLectures} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
