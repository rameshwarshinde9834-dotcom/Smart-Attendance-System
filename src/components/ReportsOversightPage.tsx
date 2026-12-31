import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  Download,
  Info,
  Search,
  Users,
} from 'lucide-react';
import {
  fetchAttendanceAndMarksApi,
  fetchDrilldownReportApi,
  fetchOversightReportApi,
  type AttendanceAndMarksResponse,
  type DrilldownReportResponse,
  type OversightReportResponse,
  type OversightSummaryRowDto,
} from '../api/reportsAndSupportApi';
import { useAttendance } from '../store/AttendanceContext';
import { exportToCsv } from '../utils/attendanceMath';
import { AttendanceLevelBadge, MarksOutOfFiveBadge } from './AttendanceMarksBadge';

type ReportTab = 'overview' | 'faculty' | 'subject' | 'class' | 'date' | 'student';

export function ReportsOversightPage() {
  const {
    institution,
    periods,
    selectedPeriodId,
    setSelectedPeriodId,
    classes,
    subjects,
    faculty,
    sessions,
    setSelectedSessionForDetailId,
    logReportExport,
  } = useAttendance();

  const selectedPeriod = periods.find((p) => p.id === selectedPeriodId) ?? periods[0];

  const [reportTab, setReportTab] = useState<ReportTab>('overview');
  const [deptFilter, setDeptFilter] = useState('All');
  const [facultyFilter, setFacultyFilter] = useState('All');
  const [subjectFilter, setSubjectFilter] = useState('All');
  const [classFilter, setClassFilter] = useState('All');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const [oversight, setOversight] = useState<OversightReportResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Drilldown state (supports both row drilldown and Faculty -> FY/SY/TY -> Class flow)
  const [drilldownContext, setDrilldownContext] = useState<{
    title: string;
    facultyId: string;
    subjectId?: string;
    classId?: string;
    academicYear?: 'FY' | 'SY' | 'TY';
  } | null>(null);
  const [drilldownData, setDrilldownData] = useState<DrilldownReportResponse | null>(null);
  const [drilldownLoading, setDrilldownLoading] = useState(false);
  const [drilldownError, setDrilldownError] = useState<string | null>(null);

  // Student Attendance & Marks sub-view state
  const [studentViewMode, setStudentViewMode] = useState<'subject' | 'overall'>('subject');
  const [studentMarksData, setStudentMarksData] = useState<AttendanceAndMarksResponse | null>(null);
  const [studentMarksLoading, setStudentMarksLoading] = useState(false);

  useEffect(() => {
    if (!selectedPeriod) return;
    setStartDate(selectedPeriod.startDate);
    setEndDate(selectedPeriod.endDate);
  }, [selectedPeriod?.id]);

  const loadOversight = async () => {
    if (!selectedPeriodId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchOversightReportApi({
        periodId: selectedPeriodId,
        department: deptFilter,
        facultyId: facultyFilter,
        subjectId: subjectFilter,
        classId: classFilter,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      });
      setOversight(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load oversight report.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOversight();
  }, [
    selectedPeriodId,
    deptFilter,
    facultyFilter,
    subjectFilter,
    classFilter,
    startDate,
    endDate,
    sessions.length,
  ]);

  useEffect(() => {
    if (reportTab !== 'student' || !selectedPeriodId) return;
    let cancelled = false;
    setStudentMarksLoading(true);
    fetchAttendanceAndMarksApi({
      periodId: selectedPeriodId,
      subjectId: subjectFilter !== 'All' ? subjectFilter : undefined,
      classId: classFilter !== 'All' ? classFilter : undefined,
      search: searchQuery.trim() || undefined,
      lowAttendanceThreshold: institution.attendanceThresholdPercent,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
    })
      .then((res) => {
        if (!cancelled) setStudentMarksData(res);
      })
      .catch(() => {
        // Retain graceful fallback to studentWiseRows when offline/transient
      })
      .finally(() => {
        if (!cancelled) setStudentMarksLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    reportTab,
    selectedPeriodId,
    subjectFilter,
    classFilter,
    searchQuery,
    startDate,
    endDate,
    institution.attendanceThresholdPercent,
    sessions.length,
  ]);

  useEffect(() => {
    if (!drilldownContext || !selectedPeriodId) {
      setDrilldownData(null);
      return;
    }
    let cancelled = false;
    setDrilldownLoading(true);
    setDrilldownError(null);
    fetchDrilldownReportApi({
      periodId: selectedPeriodId,
      facultyId: drilldownContext.facultyId,
      subjectId: drilldownContext.subjectId,
      classId: drilldownContext.classId,
      academicYear: drilldownContext.academicYear,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
    })
      .then((res) => {
        if (!cancelled) setDrilldownData(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setDrilldownError(
            err instanceof Error ? err.message : 'Unable to load drill-down breakdown.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setDrilldownLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [drilldownContext, selectedPeriodId, startDate, endDate]);

  const departments = useMemo(
    () => Array.from(new Set(subjects.map((s) => s.department))),
    [subjects],
  );

  const q = searchQuery.trim().toLowerCase();

  const summaryRows = useMemo(() => {
    const list = oversight?.summaryRows ?? [];
    if (!q) return list;
    return list.filter((row) =>
      `${row.facultyName} ${row.subjectCode} ${row.subjectName} ${row.className}`
        .toLowerCase()
        .includes(q),
    );
  }, [oversight, q]);

  const facultyWiseRows = useMemo(() => {
    const list = oversight?.facultyWise ?? [];
    if (!q) return list;
    return list.filter((r) => `${r.facultyName} ${r.department}`.toLowerCase().includes(q));
  }, [oversight, q]);

  const subjectWiseRows = useMemo(() => {
    const list = oversight?.subjectWise ?? [];
    if (!q) return list;
    return list.filter((r) =>
      `${r.subjectCode} ${r.subjectName} ${r.department}`.toLowerCase().includes(q),
    );
  }, [oversight, q]);

  const classWiseRows = useMemo(() => {
    const list = oversight?.classWise ?? [];
    if (!q) return list;
    return list.filter((r) =>
      `${r.className} ${r.yearLevel} ${r.department}`.toLowerCase().includes(q),
    );
  }, [oversight, q]);

  const dateWiseRows = useMemo(() => {
    const list = oversight?.dateWise ?? [];
    if (!q) return list;
    return list.filter((r) => r.date.toLowerCase().includes(q));
  }, [oversight, q]);

  const studentWiseRows = useMemo(() => {
    const list = oversight?.studentWise ?? [];
    if (!q) return list;
    return list.filter((r) =>
      `${r.rollNo} ${r.name} ${r.className}`.toLowerCase().includes(q),
    );
  }, [oversight, q]);

  const handleResetFilters = () => {
    setDeptFilter('All');
    setFacultyFilter('All');
    setSubjectFilter('All');
    setClassFilter('All');
    setStartDate(selectedPeriod?.startDate ?? '');
    setEndDate(selectedPeriod?.endDate ?? '');
    setSearchQuery('');
    setDrilldownContext(null);
  };

  const openRowDrilldown = (row: OversightSummaryRowDto) => {
    setDrilldownContext({
      title: `${row.facultyName} — ${row.subjectCode}: ${row.subjectName} (${row.className})`,
      facultyId: row.facultyId,
      subjectId: row.subjectId,
      classId: row.classId,
      academicYear: row.yearLevel,
    });
  };

  const openFacultyYearDrilldown = (facultyId: string, facultyName: string) => {
    setDrilldownContext({
      title: `${facultyName} — Academic Year & Class Drill-Down`,
      facultyId,
      academicYear: 'TY',
    });
  };

  const handleExportCsv = () => {
    const filterSummary = `Period=${selectedPeriod?.code ?? 'all'}, Dept=${deptFilter}, Faculty=${facultyFilter}, Subject=${subjectFilter}, Class=${classFilter}, Range=${startDate}..${endDate}`;

    if (drilldownContext && drilldownData) {
      const headers = [
        'Roll No',
        'Student Name',
        'Present Lectures',
        'Absent Lectures',
        'Eligible Lectures',
        'Attendance Percentage',
        'Marks / 5',
      ];
      const rows = drilldownData.students.map((st) => [
        st.rollNo,
        st.name,
        st.present,
        st.absent,
        st.eligible,
        st.formattedPercentage,
        st.hasMarks && st.marks !== null && st.marks !== undefined ? `${st.marks}/5` : 'Pending',
      ]);
      exportToCsv(`drilldown-${drilldownContext.facultyId}.csv`, headers, rows, [
        `Report: ${drilldownContext.title}`,
        `Academic Year Filter: ${drilldownContext.academicYear ?? 'All'}`,
        `Formula: Present / Eligible * 100 (N/A if 0)`,
        `Generated At: ${new Date().toISOString()}`,
      ]);
      void logReportExport('Student Drill-Down Report', rows.length, filterSummary);
      return;
    }

    if (reportTab === 'student' && studentMarksData) {
      if (studentViewMode === 'subject') {
        exportToCsv(
          `student-subject-attendance-marks-${selectedPeriod?.code ?? 'report'}.csv`,
          [
            'Roll No.',
            'Student Name',
            'Subject Code',
            'Subject Name',
            'Class',
            'Total Lectures',
            'Present',
            'Absent',
            'Attendance %',
            'Marks / 5',
            'Level',
          ],
          studentMarksData.rows.map((r) => [
            r.rollNo,
            r.studentName,
            r.subjectCode,
            r.subjectName,
            r.className,
            r.totalLectures,
            r.attendedLectures,
            r.absentLectures,
            r.formattedPercentage,
            r.hasMarks && r.marks !== null ? `${r.marks}/5` : 'Pending (0 lectures)',
            r.level,
          ]),
          [`Report: Student Subject-Wise Attendance & Marks`, `Filters: ${filterSummary}`],
        );
        void logReportExport(
          'Student Attendance & Marks Report',
          studentMarksData.rows.length,
          filterSummary,
        );
      } else {
        exportToCsv(
          `student-overall-attendance-marks-${selectedPeriod?.code ?? 'report'}.csv`,
          [
            'Roll No.',
            'Student Name',
            'Class',
            'Total Lectures',
            'Present',
            'Absent',
            'Attendance %',
            'Marks / 5',
            'Level',
          ],
          studentMarksData.overallSummary.map((r) => [
            r.rollNo,
            r.studentName,
            r.className,
            r.totalLectures,
            r.attendedLectures,
            r.absentLectures,
            r.formattedPercentage,
            r.hasMarks && r.marks !== null ? `${r.marks}/5` : 'Pending (0 lectures)',
            r.level,
          ]),
          [`Report: Student Overall Attendance & Marks`, `Filters: ${filterSummary}`],
        );
        void logReportExport(
          'Student Overall Attendance & Marks Report',
          studentMarksData.overallSummary.length,
          filterSummary,
        );
      }
      return;
    }

    const headers = [
      'Faculty',
      'Department',
      'Year Level',
      'Subject Code',
      'Subject Name',
      'Class & Division',
      'Lectures Conducted',
      'Planned Lectures',
      'Lectures Remaining',
      'Present Marks',
      'Absent Marks',
      'Eligible Marks',
      'Attendance Percentage',
    ];
    const rows = summaryRows.map((r) => [
      r.facultyName,
      r.department,
      r.yearLevel,
      r.subjectCode,
      r.subjectName,
      r.className,
      r.lecturesConducted,
      institution.creditTrackingEnabled ? r.plannedLectures : 'N/A',
      institution.creditTrackingEnabled ? r.lecturesRemaining : 'N/A',
      r.presentTotal,
      r.absentTotal,
      r.eligibleTotal,
      r.formattedPercentage,
    ]);
    exportToCsv(
      `attendance-oversight-${selectedPeriod?.code ?? 'report'}.csv`,
      headers,
      rows,
      [
        `Report: Faculty & Subject Attendance Summary`,
        `Filters: ${filterSummary}`,
        `Formula: Present eligible sessions / Total eligible recorded sessions * 100 (N/A if 0)`,
        `Generated At: ${new Date().toISOString()}`,
      ],
    );
    void logReportExport('Faculty & Subject Summary Report', rows.length, filterSummary);
  };

  const overallCalc = oversight?.overall ?? {
    presentCount: 0,
    eligibleCount: 0,
    percentage: null,
    formattedPercentage: 'N/A',
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-on-surface tracking-tight">
            Reports &amp; Oversight
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Server-verified attendance aggregations across faculty, subjects, classes, dates, and FY/SY/TY student drill-downs.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-on-primary rounded-lg text-sm font-medium hover:bg-primary-container transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>{drilldownContext ? 'Export Drill-Down CSV' : 'Export Filtered CSV'}</span>
        </button>
      </div>

      {/* Formula & Denominator Disclosure Banner */}
      <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant text-xs text-on-surface-variant flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Info className="w-4 h-4 text-primary shrink-0" />
          <span>
            <strong className="text-on-surface">Calculation Rule:</strong>{' '}
            Attendance % = Present eligible sessions ÷ Total eligible recorded sessions × 100 (displays{' '}
            <strong className="text-on-surface">N/A</strong> when denominator is 0).
          </span>
        </div>
        <span className="tabular-nums shrink-0">
          Scope: <strong className="text-on-surface">{selectedPeriod?.name}</strong> ·{' '}
          {overallCalc.presentCount}/{overallCalc.eligibleCount} eligible marks
        </span>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg text-xs flex items-center justify-between gap-3 bg-error-container text-on-error-container">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadOversight()}
            className="px-2.5 py-1 rounded bg-surface-container-lowest text-on-surface font-medium"
          >
            Retry
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div>
            <label htmlFor="rep-period" className="block text-xs font-medium text-on-surface-variant mb-1">
              Academic Period
            </label>
            <select
              id="rep-period"
              value={selectedPeriodId}
              onChange={(e) => {
                setSelectedPeriodId(e.target.value);
                setDrilldownContext(null);
              }}
              className="w-full px-3 py-2 bg-surface-bright border border-outline-variant rounded-lg text-sm"
            >
              {periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="rep-dept" className="block text-xs font-medium text-on-surface-variant mb-1">
              Department
            </label>
            <select
              id="rep-dept"
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="w-full px-3 py-2 bg-surface-bright border border-outline-variant rounded-lg text-sm"
            >
              <option value="All">All Departments</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="rep-faculty" className="block text-xs font-medium text-on-surface-variant mb-1">
              Faculty
            </label>
            <select
              id="rep-faculty"
              value={facultyFilter}
              onChange={(e) => setFacultyFilter(e.target.value)}
              className="w-full px-3 py-2 bg-surface-bright border border-outline-variant rounded-lg text-sm"
            >
              <option value="All">All Faculty</option>
              {faculty.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="rep-subject" className="block text-xs font-medium text-on-surface-variant mb-1">
              Subject
            </label>
            <select
              id="rep-subject"
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="w-full px-3 py-2 bg-surface-bright border border-outline-variant rounded-lg text-sm"
            >
              <option value="All">All Subjects</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="rep-class" className="block text-xs font-medium text-on-surface-variant mb-1">
              Class / Division
            </label>
            <select
              id="rep-class"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="w-full px-3 py-2 bg-surface-bright border border-outline-variant rounded-lg text-sm"
            >
              <option value="All">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} - {c.division}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="rep-start" className="block text-xs font-medium text-on-surface-variant mb-1">
                From
              </label>
              <input
                id="rep-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-2 py-2 bg-surface-bright border border-outline-variant rounded-lg text-xs tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="rep-end" className="block text-xs font-medium text-on-surface-variant mb-1">
                To
              </label>
              <input
                id="rep-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-2 py-2 bg-surface-bright border border-outline-variant rounded-lg text-xs tabular-nums"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-outline-variant">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter current table rows..."
              className="w-full pl-9 pr-3 py-1.5 bg-surface-bright border border-outline-variant rounded-lg text-sm"
            />
          </div>
          <button
            type="button"
            onClick={handleResetFilters}
            className="px-3.5 py-1.5 border border-outline-variant rounded-lg text-xs font-medium text-on-surface-variant hover:text-on-surface self-end sm:self-auto"
          >
            Clear Filters
          </button>
        </div>
      </section>

      {/* Metric Summary Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-surface-container-lowest p-5 rounded-xl border border-outline-variant">
          <div className="flex items-center justify-between text-on-surface-variant mb-2">
            <span className="text-xs font-medium">Active Period Students</span>
            <Users className="w-4 h-4 text-primary" />
          </div>
          <div className="font-display text-2xl font-bold text-on-surface tabular-nums">
            {oversight?.activeStudentsCount ?? 0}
          </div>
          <div className="text-xs text-on-surface-variant mt-1">Eligible enrolled learners</div>
        </div>

        <div className="bg-surface-container-lowest p-5 rounded-xl border border-outline-variant">
          <div className="flex items-center justify-between text-on-surface-variant mb-2">
            <span className="text-xs font-medium">Avg Attendance Rate</span>
            <CheckCircle2 className="w-4 h-4 text-on-tertiary-fixed-variant" />
          </div>
          <div className="font-display text-2xl font-bold text-on-surface tabular-nums">
            {overallCalc.formattedPercentage}
          </div>
          <div className="text-xs text-on-surface-variant mt-1 tabular-nums">
            Policy display threshold: {institution.attendanceThresholdPercent}%
          </div>
        </div>

        <div className="bg-surface-container-lowest p-5 rounded-xl border border-outline-variant">
          <div className="flex items-center justify-between text-on-surface-variant mb-2">
            <span className="text-xs font-medium">Lectures Conducted</span>
            <BookOpen className="w-4 h-4 text-primary" />
          </div>
          <div className="font-display text-2xl font-bold text-on-surface tabular-nums">
            {oversight?.sessionsCount ?? 0}
          </div>
          <div className="text-xs text-on-surface-variant mt-1 tabular-nums">
            {oversight?.totals.totalLecturesRemaining ?? 0} planned lectures remaining
          </div>
        </div>

        <div className="bg-surface-container-lowest p-5 rounded-xl border border-outline-variant">
          <div className="flex items-center justify-between text-on-surface-variant mb-2">
            <span className="text-xs font-medium">Pending Review</span>
            <AlertTriangle className="w-4 h-4 text-error" />
          </div>
          <div className="font-display text-2xl font-bold text-on-surface tabular-nums">
            {oversight?.pendingReviewCount ?? 0}
          </div>
          <div className="text-xs text-on-surface-variant mt-1">Flagged lecture sessions</div>
        </div>
      </section>

      {/* Drill-Down OR Multi-Dimensional Report Tabs */}
      {drilldownContext ? (
        <section className="space-y-5">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <button
                  type="button"
                  onClick={() => setDrilldownContext(null)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline mb-1"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Back to Attendance Reports</span>
                </button>
                <h2 className="font-display text-xl font-bold text-on-surface">
                  {drilldownContext.title}
                </h2>
              </div>

              {/* FY / SY / TY Selector & Class Filter */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex bg-surface-container-low p-1 rounded-lg border border-outline-variant text-xs font-medium">
                  {(['All', 'FY', 'SY', 'TY'] as const).map((yr) => {
                    const selected =
                      yr === 'All'
                        ? !drilldownContext.academicYear
                        : drilldownContext.academicYear === yr;
                    return (
                      <button
                        key={yr}
                        type="button"
                        onClick={() =>
                          setDrilldownContext((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  academicYear: yr === 'All' ? undefined : yr,
                                  classId: undefined,
                                }
                              : prev,
                          )
                        }
                        className={`px-3 py-1 rounded-md transition-colors ${
                          selected
                            ? 'bg-surface-container-lowest text-primary shadow-sm font-semibold'
                            : 'text-on-surface-variant hover:text-on-surface'
                        }`}
                      >
                        {yr}
                      </button>
                    );
                  })}
                </div>

                <select
                  aria-label="Filter drill-down class"
                  value={drilldownContext.classId ?? ''}
                  onChange={(e) =>
                    setDrilldownContext((prev) =>
                      prev ? { ...prev, classId: e.target.value || undefined } : prev,
                    )
                  }
                  className="px-3 py-1.5 bg-surface-bright border border-outline-variant rounded-lg text-xs font-medium"
                >
                  <option value="">All Matching Classes</option>
                  {(drilldownData?.availableClasses ?? []).map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name} ({cls.yearLevel})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {drilldownError && (
              <div className="p-3 rounded-lg bg-error-container text-on-error-container text-xs">
                {drilldownError}
              </div>
            )}
          </div>

          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-outline-variant bg-surface-container-low flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-on-surface">
                Student-Level Attendance Breakdown ({drilldownContext.academicYear ?? 'All Years'})
              </h3>
              <span className="text-xs text-on-surface-variant tabular-nums">
                {drilldownData?.students.length ?? 0} students
              </span>
            </div>
            {drilldownLoading ? (
              <div className="p-8 text-center text-sm text-on-surface-variant">
                Loading student breakdown from MongoDB...
              </div>
            ) : !drilldownData || drilldownData.students.length === 0 ? (
              <div className="p-8 text-center text-sm text-on-surface-variant">
                No attendance sessions recorded for this Academic Year / Class combination.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-surface-container-low border-b border-outline-variant text-xs font-medium text-on-surface-variant">
                      <th className="py-3 px-5">Roll No</th>
                      <th className="py-3 px-5">Student Name</th>
                      <th className="py-3 px-5 text-right">Present</th>
                      <th className="py-3 px-5 text-right">Absent</th>
                      <th className="py-3 px-5 text-right">Total Eligible</th>
                      <th className="py-3 px-5 text-right">Attendance %</th>
                      <th className="py-3 px-5 text-center">Marks / 5</th>
                      <th className="py-3 px-5">Threshold ({institution.attendanceThresholdPercent}%)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant text-sm">
                    {drilldownData.students.map((st) => {
                      const belowThreshold =
                        st.percentage !== null && st.percentage < institution.attendanceThresholdPercent;
                      return (
                        <tr key={st.studentId} className="hover:bg-surface-container-low/60">
                          <td className="py-3 px-5 font-mono text-xs font-semibold text-primary tabular-nums">
                            {st.rollNo}
                          </td>
                          <td className="py-3 px-5 font-medium text-on-surface">{st.name}</td>
                          <td className="py-3 px-5 text-right tabular-nums text-on-tertiary-fixed-variant font-medium">
                            {st.present}
                          </td>
                          <td className="py-3 px-5 text-right tabular-nums text-error font-medium">
                            {st.absent}
                          </td>
                          <td className="py-3 px-5 text-right tabular-nums">{st.eligible}</td>
                          <td className="py-3 px-5 text-right font-mono font-semibold tabular-nums">
                            {st.formattedPercentage}
                          </td>
                          <td className="py-3 px-5 text-center whitespace-nowrap">
                            <MarksOutOfFiveBadge marks={st.marks} hasMarks={st.hasMarks} />
                          </td>
                          <td className="py-3 px-5">
                            {st.percentage === null ? (
                              <span className="text-xs text-on-surface-variant">No eligible sessions</span>
                            ) : belowThreshold ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-error-container text-on-error-container">
                                Below {institution.attendanceThresholdPercent}%
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-tertiary-fixed text-on-tertiary-fixed-variant">
                                On Track
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-outline-variant bg-surface-container-low">
              <h3 className="font-display text-sm font-semibold text-on-surface">
                Recorded Lecture Sessions (Click to Inspect or Correct)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-surface-container-low border-b border-outline-variant text-xs font-medium text-on-surface-variant">
                    <th className="py-3 px-5">Date</th>
                    <th className="py-3 px-5">Subject &amp; Class</th>
                    <th className="py-3 px-5">Time Slot</th>
                    <th className="py-3 px-5">Present / Eligible</th>
                    <th className="py-3 px-5">Status</th>
                    <th className="py-3 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant text-sm">
                  {(drilldownData?.sessions ?? []).map((ses) => {
                    const p = ses.rosterSnapshot.filter((r) => r.outcome === 'Present').length;
                    return (
                      <tr key={ses.id} className="hover:bg-surface-container-low/60">
                        <td className="py-3 px-5 font-mono text-xs tabular-nums">{ses.date}</td>
                        <td className="py-3 px-5">
                          <span className="font-medium text-on-surface">{ses.subjectCode}</span>{' '}
                          <span className="text-xs text-on-surface-variant">({ses.className})</span>
                        </td>
                        <td className="py-3 px-5 text-on-surface-variant">{ses.timeSlot}</td>
                        <td className="py-3 px-5 tabular-nums">
                          {p} / {ses.rosterSnapshot.length}
                        </td>
                        <td className="py-3 px-5">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-surface-container-high text-on-surface">
                            {ses.status}
                          </span>
                        </td>
                        <td className="py-3 px-5 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedSessionForDetailId(ses.id)}
                            className="text-xs font-medium text-primary hover:underline"
                          >
                            Open Session
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      ) : (
        <section className="space-y-4">
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {(
              [
                ['overview', 'Detailed Summary'],
                ['faculty', 'Faculty-Wise (FY/SY/TY)'],
                ['subject', 'Subject-Wise'],
                ['class', 'Class-Wise'],
                ['date', 'Date-Wise'],
                ['student', 'Student-Wise'],
              ] as Array<[ReportTab, string]>
            ).map(([tabId, label]) => (
              <button
                key={tabId}
                type="button"
                onClick={() => setReportTab(tabId)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  reportTab === tabId
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-container-lowest border border-outline-variant text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="bg-surface-container-lowest rounded-xl border border-outline-variant overflow-hidden">
            {loading ? (
              <div className="p-8 text-center text-sm text-on-surface-variant">
                Aggregating MongoDB attendance reports...
              </div>
            ) : (
              <div className="overflow-x-auto">
                {reportTab === 'overview' && (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-surface-container-low border-b border-outline-variant text-xs font-medium text-on-surface-variant">
                        <th className="py-3 px-5">Faculty</th>
                        <th className="py-3 px-5">Subject</th>
                        <th className="py-3 px-5">Class (Year)</th>
                        <th className="py-3 px-5 text-right">Conducted / Limit</th>
                        <th className="py-3 px-5 text-right">Remaining</th>
                        <th className="py-3 px-5 text-right">Attendance %</th>
                        <th className="py-3 px-5 text-right">Drill-Down</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant text-sm">
                      {summaryRows.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-on-surface-variant">
                            No matching attendance records found.
                          </td>
                        </tr>
                      ) : (
                        summaryRows.map((row) => (
                          <tr key={row.key} className="hover:bg-surface-container-low/60">
                            <td className="py-3.5 px-5">
                              <button
                                type="button"
                                onClick={() => openFacultyYearDrilldown(row.facultyId, row.facultyName)}
                                className="font-medium text-primary hover:underline text-left"
                              >
                                {row.facultyName}
                              </button>
                              <div className="text-xs text-on-surface-variant">{row.department}</div>
                            </td>
                            <td className="py-3.5 px-5">
                              <span className="font-mono text-xs font-semibold text-primary">
                                {row.subjectCode}
                              </span>{' '}
                              <span className="font-medium text-on-surface">{row.subjectName}</span>
                            </td>
                            <td className="py-3.5 px-5 text-on-surface-variant">
                              {row.className}{' '}
                              <span className="ml-1 px-1.5 py-0.5 rounded bg-surface-container-high text-[10px] font-semibold">
                                {row.yearLevel}
                              </span>
                            </td>
                            <td className="py-3.5 px-5 text-right tabular-nums">
                              {row.lecturesConducted}
                              {institution.creditTrackingEnabled ? ` / ${row.plannedLectures}` : ''}
                            </td>
                            <td className="py-3.5 px-5 text-right tabular-nums">
                              {institution.creditTrackingEnabled ? row.lecturesRemaining : 'N/A'}
                            </td>
                            <td className="py-3.5 px-5 text-right font-mono font-semibold tabular-nums">
                              {row.formattedPercentage}
                            </td>
                            <td className="py-3.5 px-5 text-right">
                              <button
                                type="button"
                                onClick={() => openRowDrilldown(row)}
                                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                              >
                                <span>Inspect</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                )}

                {reportTab === 'faculty' && (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-surface-container-low border-b border-outline-variant text-xs font-medium text-on-surface-variant">
                        <th className="py-3 px-5">Faculty Member</th>
                        <th className="py-3 px-5">Department</th>
                        <th className="py-3 px-5">Academic Years</th>
                        <th className="py-3 px-5 text-right">Conducted</th>
                        <th className="py-3 px-5 text-right">Remaining</th>
                        <th className="py-3 px-5 text-right">Attendance %</th>
                        <th className="py-3 px-5 text-right">FY / SY / TY View</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant text-sm">
                      {facultyWiseRows.map((r) => (
                        <tr key={r.facultyId} className="hover:bg-surface-container-low/60">
                          <td className="py-3.5 px-5 font-medium text-on-surface">{r.facultyName}</td>
                          <td className="py-3.5 px-5 text-on-surface-variant">{r.department}</td>
                          <td className="py-3.5 px-5 text-xs">{r.academicYears.join(', ')}</td>
                          <td className="py-3.5 px-5 text-right tabular-nums">{r.lecturesConducted}</td>
                          <td className="py-3.5 px-5 text-right tabular-nums">{r.lecturesRemaining}</td>
                          <td className="py-3.5 px-5 text-right font-mono font-semibold tabular-nums">
                            {r.formattedPercentage}
                          </td>
                          <td className="py-3.5 px-5 text-right">
                            <button
                              type="button"
                              onClick={() => openFacultyYearDrilldown(r.facultyId, r.facultyName)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                            >
                              <span>Open FY / SY / TY</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {reportTab === 'subject' && (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-surface-container-low border-b border-outline-variant text-xs font-medium text-on-surface-variant">
                        <th className="py-3 px-5">Subject Code</th>
                        <th className="py-3 px-5">Subject Name</th>
                        <th className="py-3 px-5 text-right">Credits</th>
                        <th className="py-3 px-5 text-right">Conducted / Planned</th>
                        <th className="py-3 px-5 text-right">Remaining</th>
                        <th className="py-3 px-5 text-right">Attendance %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant text-sm">
                      {subjectWiseRows.map((r) => (
                        <tr key={r.subjectId} className="hover:bg-surface-container-low/60">
                          <td className="py-3.5 px-5 font-mono text-xs font-semibold text-primary">
                            {r.subjectCode}
                          </td>
                          <td className="py-3.5 px-5 font-medium text-on-surface">{r.subjectName}</td>
                          <td className="py-3.5 px-5 text-right tabular-nums">{r.credits}</td>
                          <td className="py-3.5 px-5 text-right tabular-nums">
                            {r.lecturesConducted} / {r.plannedLectures}
                          </td>
                          <td className="py-3.5 px-5 text-right tabular-nums">{r.lecturesRemaining}</td>
                          <td className="py-3.5 px-5 text-right font-mono font-semibold tabular-nums">
                            {r.formattedPercentage}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {reportTab === 'class' && (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-surface-container-low border-b border-outline-variant text-xs font-medium text-on-surface-variant">
                        <th className="py-3 px-5">Class &amp; Division</th>
                        <th className="py-3 px-5">Year Level</th>
                        <th className="py-3 px-5">Department</th>
                        <th className="py-3 px-5 text-right">Conducted</th>
                        <th className="py-3 px-5 text-right">Present / Absent</th>
                        <th className="py-3 px-5 text-right">Attendance %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant text-sm">
                      {classWiseRows.map((r) => (
                        <tr key={r.classId} className="hover:bg-surface-container-low/60">
                          <td className="py-3.5 px-5 font-medium text-on-surface">{r.className}</td>
                          <td className="py-3.5 px-5">{r.yearLevel}</td>
                          <td className="py-3.5 px-5 text-on-surface-variant">{r.department}</td>
                          <td className="py-3.5 px-5 text-right tabular-nums">{r.lecturesConducted}</td>
                          <td className="py-3.5 px-5 text-right tabular-nums">
                            {r.presentTotal} / {r.absentTotal}
                          </td>
                          <td className="py-3.5 px-5 text-right font-mono font-semibold tabular-nums">
                            {r.formattedPercentage}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {reportTab === 'date' && (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-surface-container-low border-b border-outline-variant text-xs font-medium text-on-surface-variant">
                        <th className="py-3 px-5">Lecture Date</th>
                        <th className="py-3 px-5 text-right">Sessions Recorded</th>
                        <th className="py-3 px-5 text-right">Present</th>
                        <th className="py-3 px-5 text-right">Absent</th>
                        <th className="py-3 px-5 text-right">Attendance %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant text-sm">
                      {dateWiseRows.map((r) => (
                        <tr key={r.date} className="hover:bg-surface-container-low/60">
                          <td className="py-3.5 px-5 font-mono text-xs font-semibold text-primary">
                            {r.date}
                          </td>
                          <td className="py-3.5 px-5 text-right tabular-nums">{r.sessionsCount}</td>
                          <td className="py-3.5 px-5 text-right tabular-nums">{r.presentTotal}</td>
                          <td className="py-3.5 px-5 text-right tabular-nums">{r.absentTotal}</td>
                          <td className="py-3.5 px-5 text-right font-mono font-semibold tabular-nums">
                            {r.formattedPercentage}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {reportTab === 'student' && (
                  <div className="space-y-4">
                    <div className="px-5 pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="inline-flex rounded-lg border border-outline-variant p-0.5 bg-surface-container-low self-start">
                        <button
                          type="button"
                          onClick={() => setStudentViewMode('subject')}
                          className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                            studentViewMode === 'subject'
                              ? 'bg-surface-container-lowest text-primary'
                              : 'text-on-surface-variant hover:text-on-surface'
                          }`}
                        >
                          Subject-Wise Attendance &amp; Marks
                        </button>
                        <button
                          type="button"
                          onClick={() => setStudentViewMode('overall')}
                          className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                            studentViewMode === 'overall'
                              ? 'bg-surface-container-lowest text-primary'
                              : 'text-on-surface-variant hover:text-on-surface'
                          }`}
                        >
                          Overall Attendance Summary
                        </button>
                      </div>
                      <span className="text-xs text-on-surface-variant tabular-nums">
                        {studentMarksLoading
                          ? 'Updating attendance marks...'
                          : studentMarksData
                            ? `Avg: ${studentMarksData.stats.averagePercentage}% · Low (<${institution.attendanceThresholdPercent}%): ${studentMarksData.stats.lowAttendanceCount}`
                            : `${studentWiseRows.length} students`}
                      </span>
                    </div>

                    {studentMarksData ? (
                      studentViewMode === 'subject' ? (
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="bg-surface-container-low border-b border-outline-variant text-xs font-medium text-on-surface-variant">
                              <th className="py-3 px-5">Roll No.</th>
                              <th className="py-3 px-5">Student Name</th>
                              <th className="py-3 px-5">Subject</th>
                              <th className="py-3 px-5">Class</th>
                              <th className="py-3 px-5 text-right">Total Lectures</th>
                              <th className="py-3 px-5 text-right">Present</th>
                              <th className="py-3 px-5 text-right">Absent</th>
                              <th className="py-3 px-5 text-right">Attendance %</th>
                              <th className="py-3 px-5 text-center">Marks / 5</th>
                              <th className="py-3 px-5">Level</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-outline-variant text-sm">
                            {studentMarksData.rows.length === 0 ? (
                              <tr>
                                <td
                                  colSpan={10}
                                  className="py-8 px-5 text-center text-sm text-on-surface-variant"
                                >
                                  No student attendance &amp; marks records match your filters.
                                </td>
                              </tr>
                            ) : (
                              studentMarksData.rows.map((r) => (
                                <tr key={r.key} className="hover:bg-surface-container-low/60">
                                  <td className="py-3.5 px-5 font-mono text-xs font-semibold text-primary">
                                    {r.rollNo}
                                  </td>
                                  <td className="py-3.5 px-5 font-medium text-on-surface">
                                    {r.studentName}
                                  </td>
                                  <td className="py-3.5 px-5 text-xs text-on-surface-variant">
                                    <span className="font-semibold text-on-surface">
                                      {r.subjectCode}
                                    </span>{' '}
                                    · {r.subjectName}
                                  </td>
                                  <td className="py-3.5 px-5 text-xs text-on-surface-variant">
                                    {r.className} {r.division ? `(${r.division})` : ''}
                                  </td>
                                  <td className="py-3.5 px-5 text-right tabular-nums">
                                    {r.totalLectures}
                                  </td>
                                  <td className="py-3.5 px-5 text-right tabular-nums text-on-tertiary-fixed-variant font-medium">
                                    {r.attendedLectures}
                                  </td>
                                  <td className="py-3.5 px-5 text-right tabular-nums text-error">
                                    {r.absentLectures}
                                  </td>
                                  <td className="py-3.5 px-5 text-right font-mono font-semibold tabular-nums">
                                    {r.formattedPercentage}
                                  </td>
                                  <td className="py-3.5 px-5 text-center">
                                    <MarksOutOfFiveBadge marks={r.marks} hasMarks={r.hasMarks} />
                                  </td>
                                  <td className="py-3.5 px-5">
                                    <AttendanceLevelBadge
                                      level={r.level}
                                      totalLectures={r.totalLectures}
                                    />
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      ) : (
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="bg-surface-container-low border-b border-outline-variant text-xs font-medium text-on-surface-variant">
                              <th className="py-3 px-5">Roll No.</th>
                              <th className="py-3 px-5">Student Name</th>
                              <th className="py-3 px-5">Class</th>
                              <th className="py-3 px-5 text-right">Total Lectures</th>
                              <th className="py-3 px-5 text-right">Present</th>
                              <th className="py-3 px-5 text-right">Absent</th>
                              <th className="py-3 px-5 text-right">Attendance %</th>
                              <th className="py-3 px-5 text-center">Marks / 5</th>
                              <th className="py-3 px-5">Level</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-outline-variant text-sm">
                            {studentMarksData.overallSummary.length === 0 ? (
                              <tr>
                                <td
                                  colSpan={9}
                                  className="py-8 px-5 text-center text-sm text-on-surface-variant"
                                >
                                  No student summary records match your filters.
                                </td>
                              </tr>
                            ) : (
                              studentMarksData.overallSummary.map((r) => (
                                <tr key={r.studentId} className="hover:bg-surface-container-low/60">
                                  <td className="py-3.5 px-5 font-mono text-xs font-semibold text-primary">
                                    {r.rollNo}
                                  </td>
                                  <td className="py-3.5 px-5 font-medium text-on-surface">
                                    {r.studentName}
                                  </td>
                                  <td className="py-3.5 px-5 text-xs text-on-surface-variant">
                                    {r.className} {r.division ? `(${r.division})` : ''}
                                  </td>
                                  <td className="py-3.5 px-5 text-right tabular-nums">
                                    {r.totalLectures}
                                  </td>
                                  <td className="py-3.5 px-5 text-right tabular-nums text-on-tertiary-fixed-variant font-medium">
                                    {r.attendedLectures}
                                  </td>
                                  <td className="py-3.5 px-5 text-right tabular-nums text-error">
                                    {r.absentLectures}
                                  </td>
                                  <td className="py-3.5 px-5 text-right font-mono font-semibold tabular-nums">
                                    {r.formattedPercentage}
                                  </td>
                                  <td className="py-3.5 px-5 text-center">
                                    <MarksOutOfFiveBadge marks={r.marks} hasMarks={r.hasMarks} />
                                  </td>
                                  <td className="py-3.5 px-5">
                                    <AttendanceLevelBadge
                                      level={r.level}
                                      totalLectures={r.totalLectures}
                                    />
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      )
                    ) : (
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-surface-container-low border-b border-outline-variant text-xs font-medium text-on-surface-variant">
                            <th className="py-3 px-5">Roll No.</th>
                            <th className="py-3 px-5">Student Name</th>
                            <th className="py-3 px-5">Class</th>
                            <th className="py-3 px-5 text-right">Total Lectures</th>
                            <th className="py-3 px-5 text-right">Present</th>
                            <th className="py-3 px-5 text-right">Absent</th>
                            <th className="py-3 px-5 text-right">Attendance %</th>
                            <th className="py-3 px-5 text-center">Marks / 5</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-outline-variant text-sm">
                          {studentWiseRows.map((r) => (
                            <tr key={r.studentId} className="hover:bg-surface-container-low/60">
                              <td className="py-3.5 px-5 font-mono text-xs font-semibold text-primary">
                                {r.rollNo}
                              </td>
                              <td className="py-3.5 px-5 font-medium text-on-surface">{r.name}</td>
                              <td className="py-3.5 px-5 text-on-surface-variant">{r.className}</td>
                              <td className="py-3.5 px-5 text-right tabular-nums">{r.eligible}</td>
                              <td className="py-3.5 px-5 text-right tabular-nums text-on-tertiary-fixed-variant">
                                {r.present}
                              </td>
                              <td className="py-3.5 px-5 text-right tabular-nums text-error">
                                {r.absent}
                              </td>
                              <td className="py-3.5 px-5 text-right font-mono font-semibold tabular-nums">
                                {r.formattedPercentage}
                              </td>
                              <td className="py-3.5 px-5 text-center">
                                <MarksOutOfFiveBadge marks={r.marks} hasMarks={r.hasMarks} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
