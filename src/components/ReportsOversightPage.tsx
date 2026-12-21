import React, { useMemo, useState } from 'react';
import {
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
import { useAttendance } from '../store/AttendanceContext';
import { calculateAttendancePercentage, exportToCsv } from '../utils/attendanceMath';

interface SummaryRow {
  key: string;
  facultyId: string;
  facultyName: string;
  department: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  classId: string;
  className: string;
  lecturesRecorded: number;
  plannedLectures: number;
  presentTotal: number;
  eligibleTotal: number;
  percentage: number | null;
  formattedPercentage: string;
}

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
    students,
    setSelectedSessionForDetailId,
    logReportExport,
  } = useAttendance();

  const [deptFilter, setDeptFilter] = useState('All');
  const [subjectFilter, setSubjectFilter] = useState('All');
  const [classFilter, setClassFilter] = useState('All');
  const [startDate, setStartDate] = useState('2026-08-01');
  const [endDate, setEndDate] = useState('2026-12-31');
  const [searchQuery, setSearchQuery] = useState('');
  const [drilldownKey, setDrilldownKey] = useState<string | null>(null);

  const selectedPeriod = periods.find((p) => p.id === selectedPeriodId) ?? periods[0];

  const departments = useMemo(
    () => Array.from(new Set(subjects.map((s) => s.department))),
    [subjects],
  );

  // Filter authoritative lecture sessions
  const filteredSessions = useMemo(() => {
    return sessions.filter((ses) => {
      if (ses.periodId !== selectedPeriodId) return false;
      if (startDate && ses.date < startDate) return false;
      if (endDate && ses.date > endDate) return false;
      if (subjectFilter !== 'All' && ses.subjectId !== subjectFilter) return false;
      if (classFilter !== 'All' && ses.classId !== classFilter) return false;
      if (deptFilter !== 'All') {
        const sub = subjects.find((s) => s.id === ses.subjectId);
        if (sub?.department !== deptFilter) return false;
      }
      return true;
    });
  }, [sessions, selectedPeriodId, startDate, endDate, subjectFilter, classFilter, deptFilter, subjects]);

  // Aggregate Faculty + Subject + Class summary rows
  const summaryRows = useMemo<SummaryRow[]>(() => {
    const grouped = new Map<string, SummaryRow>();

    for (const ses of filteredSessions) {
      const key = `${ses.facultyId}::${ses.subjectId}::${ses.classId}`;
      const sub = subjects.find((s) => s.id === ses.subjectId);
      const fac = faculty.find((f) => f.id === ses.facultyId);
      const present = ses.rosterSnapshot.filter((r) => r.outcome === 'Present').length;
      const eligible = ses.rosterSnapshot.length;

      const existing = grouped.get(key);
      if (existing) {
        existing.lecturesRecorded += 1;
        existing.presentTotal += present;
        existing.eligibleTotal += eligible;
        const calc = calculateAttendancePercentage(existing.presentTotal, existing.eligibleTotal);
        existing.percentage = calc.percentage;
        existing.formattedPercentage = calc.formattedPercentage;
      } else {
        const calc = calculateAttendancePercentage(present, eligible);
        grouped.set(key, {
          key,
          facultyId: ses.facultyId,
          facultyName: ses.facultyName,
          department: fac?.department ?? sub?.department ?? 'Academic',
          subjectId: ses.subjectId,
          subjectCode: ses.subjectCode,
          subjectName: ses.subjectName,
          classId: ses.classId,
          className: ses.className,
          lecturesRecorded: 1,
          plannedLectures: sub?.plannedLectures ?? 0,
          presentTotal: present,
          eligibleTotal: eligible,
          percentage: calc.percentage,
          formattedPercentage: calc.formattedPercentage,
        });
      }
    }

    const q = searchQuery.trim().toLowerCase();
    return Array.from(grouped.values()).filter((row) => {
      if (!q) return true;
      return `${row.facultyName} ${row.subjectCode} ${row.subjectName} ${row.className}`
        .toLowerCase()
        .includes(q);
    });
  }, [filteredSessions, subjects, faculty, searchQuery]);

  // Overall KPI metrics derived strictly from filtered sessions
  const overallCalc = useMemo(() => {
    let present = 0;
    let eligible = 0;
    for (const s of filteredSessions) {
      present += s.rosterSnapshot.filter((r) => r.outcome === 'Present').length;
      eligible += s.rosterSnapshot.length;
    }
    return calculateAttendancePercentage(present, eligible);
  }, [filteredSessions]);

  const activeStudentsInPeriod = useMemo(
    () => students.filter((s) => s.periodId === selectedPeriodId && s.status === 'Active').length,
    [students, selectedPeriodId],
  );

  const pendingCorrectionsCount = useMemo(
    () => filteredSessions.filter((s) => s.status === 'Pending Review').length,
    [filteredSessions],
  );

  // Drill-down detail for selected faculty + subject + class
  const drilldownSummary = useMemo(
    () => summaryRows.find((r) => r.key === drilldownKey) ?? null,
    [summaryRows, drilldownKey],
  );

  const drilldownSessions = useMemo(() => {
    if (!drilldownSummary) return [];
    return filteredSessions.filter(
      (s) =>
        s.facultyId === drilldownSummary.facultyId &&
        s.subjectId === drilldownSummary.subjectId &&
        s.classId === drilldownSummary.classId,
    );
  }, [filteredSessions, drilldownSummary]);

  const drilldownStudentStats = useMemo(() => {
    if (!drilldownSummary) return [];
    const map = new Map<
      string,
      { studentId: string; rollNo: string; name: string; present: number; eligible: number }
    >();

    // Include students from the class roster so zero-session students show N/A cleanly (PRD §10)
    const rosterStudents = students.filter(
      (st) => st.periodId === selectedPeriodId && st.classId === drilldownSummary.classId,
    );
    for (const st of rosterStudents) {
      map.set(st.id, {
        studentId: st.id,
        rollNo: st.rollNo,
        name: st.name,
        present: 0,
        eligible: 0,
      });
    }

    for (const ses of drilldownSessions) {
      for (const row of ses.rosterSnapshot) {
        const entry = map.get(row.studentId) ?? {
          studentId: row.studentId,
          rollNo: row.rollNo,
          name: row.studentName,
          present: 0,
          eligible: 0,
        };
        entry.eligible += 1;
        if (row.outcome === 'Present') entry.present += 1;
        map.set(row.studentId, entry);
      }
    }

    return Array.from(map.values()).map((st) => {
      const calc = calculateAttendancePercentage(st.present, st.eligible);
      return { ...st, ...calc };
    });
  }, [drilldownSummary, drilldownSessions, students, selectedPeriodId]);

  const handleResetFilters = () => {
    setDeptFilter('All');
    setSubjectFilter('All');
    setClassFilter('All');
    setStartDate('2026-08-01');
    setEndDate('2026-12-31');
    setSearchQuery('');
    setDrilldownKey(null);
  };

  const handleExportCsv = () => {
    const filterSummary = `Period=${selectedPeriod?.name}; Dept=${deptFilter}; Subject=${subjectFilter}; Class=${classFilter}; Dates=${startDate}..${endDate}`;

    if (drilldownSummary) {
      const headers = [
        'Roll No',
        'Student Name',
        'Present Eligible Sessions',
        'Total Eligible Sessions',
        'Attendance Percentage',
      ];
      const rows = drilldownStudentStats.map((st) => [
        st.rollNo,
        st.name,
        st.present,
        st.eligible,
        st.formattedPercentage,
      ]);
      exportToCsv(
        `student-attendance-${drilldownSummary.subjectCode}.csv`,
        headers,
        rows,
        [
          `Report: Student Drill-Down (${drilldownSummary.subjectCode} - ${drilldownSummary.className})`,
          `Faculty: ${drilldownSummary.facultyName}`,
          `Filters: ${filterSummary}`,
          `Formula: Present eligible sessions / Total eligible recorded sessions * 100 (N/A if 0)`,
          `Generated At: ${new Date().toISOString()}`,
        ],
      );
      logReportExport('Student Drill-Down Report', rows.length, filterSummary);
      return;
    }

    const headers = [
      'Faculty',
      'Department',
      'Subject Code',
      'Subject Name',
      'Class & Division',
      'Lectures Recorded',
      'Planned Lectures',
      'Present Marks',
      'Eligible Marks',
      'Attendance Percentage',
    ];
    const rows = summaryRows.map((r) => [
      r.facultyName,
      r.department,
      r.subjectCode,
      r.subjectName,
      r.className,
      r.lecturesRecorded,
      institution.creditTrackingEnabled ? r.plannedLectures : 'N/A',
      r.presentTotal,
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
    logReportExport('Faculty & Subject Summary Report', rows.length, filterSummary);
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
            Filterable class, subject, and faculty summaries with student-level drill-down and CSV export.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-on-primary rounded-lg text-sm font-medium hover:bg-primary-container transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>{drilldownSummary ? 'Export Drill-Down CSV' : 'Export Filtered CSV'}</span>
        </button>
      </div>

      {/* Formula & Denominator Disclosure Banner (PRD FR-REP-06) */}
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

      {/* Filter Bar */}
      <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label htmlFor="rep-period" className="block text-xs font-medium text-on-surface-variant mb-1">
              Academic Period
            </label>
            <select
              id="rep-period"
              value={selectedPeriodId}
              onChange={(e) => {
                setSelectedPeriodId(e.target.value);
                setDrilldownKey(null);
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
              placeholder="Search faculty, subject code, or class..."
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
            {activeStudentsInPeriod}
          </div>
          <div className="text-xs text-on-surface-variant mt-1">Eligible for new sessions</div>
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
            <span className="text-xs font-medium">Recorded Lectures</span>
            <BookOpen className="w-4 h-4 text-primary" />
          </div>
          <div className="font-display text-2xl font-bold text-on-surface tabular-nums">
            {filteredSessions.length}
          </div>
          <div className="text-xs text-on-surface-variant mt-1">Matching active filters</div>
        </div>

        <div className="bg-surface-container-lowest p-5 rounded-xl border border-outline-variant">
          <div className="flex items-center justify-between text-on-surface-variant mb-2">
            <span className="text-xs font-medium">Pending Review</span>
            <AlertTriangle className="w-4 h-4 text-error" />
          </div>
          <div className="font-display text-2xl font-bold text-on-surface tabular-nums">
            {pendingCorrectionsCount}
          </div>
          <div className="text-xs text-on-surface-variant mt-1">Flagged lecture sessions</div>
        </div>
      </section>

      {/* Drill-Down View OR Faculty & Subject Summaries */}
      {drilldownSummary ? (
        <section className="space-y-5">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <button
                type="button"
                onClick={() => setDrilldownKey(null)}
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline mb-1"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Back to Faculty &amp; Subject Summaries</span>
              </button>
              <h2 className="font-display text-xl font-bold text-on-surface">
                {drilldownSummary.subjectCode}: {drilldownSummary.subjectName} — {drilldownSummary.className}
              </h2>
              <p className="text-xs text-on-surface-variant mt-0.5 tabular-nums">
                Faculty: {drilldownSummary.facultyName} · {drilldownSummary.lecturesRecorded} recorded lecture(s) · Overall:{' '}
                {drilldownSummary.formattedPercentage} ({drilldownSummary.presentTotal}/{drilldownSummary.eligibleTotal})
              </p>
            </div>
          </div>

          {/* Student-level standing table */}
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-outline-variant bg-surface-container-low flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-on-surface">
                Student-Level Attendance Breakdown
              </h3>
              <span className="text-xs text-on-surface-variant tabular-nums">
                {drilldownStudentStats.length} students
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-surface-container-low border-b border-outline-variant text-xs font-medium text-on-surface-variant">
                    <th className="py-3 px-5">Roll No</th>
                    <th className="py-3 px-5">Student Name</th>
                    <th className="py-3 px-5 text-right">Present</th>
                    <th className="py-3 px-5 text-right">Eligible Sessions</th>
                    <th className="py-3 px-5 text-right">Attendance %</th>
                    <th className="py-3 px-5">Threshold ({institution.attendanceThresholdPercent}%)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant text-sm">
                  {drilldownStudentStats.map((st) => {
                    const belowThreshold =
                      st.percentage !== null && st.percentage < institution.attendanceThresholdPercent;
                    return (
                      <tr key={st.studentId} className="hover:bg-surface-container-low/60">
                        <td className="py-3 px-5 font-mono text-xs font-semibold text-primary tabular-nums">
                          {st.rollNo}
                        </td>
                        <td className="py-3 px-5 font-medium text-on-surface">{st.name}</td>
                        <td className="py-3 px-5 text-right tabular-nums">{st.present}</td>
                        <td className="py-3 px-5 text-right tabular-nums">{st.eligible}</td>
                        <td className="py-3 px-5 text-right font-mono font-semibold tabular-nums">
                          {st.formattedPercentage}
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
          </div>

          {/* Individual Lecture Sessions for this Drill-Down */}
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
                    <th className="py-3 px-5">Time Slot</th>
                    <th className="py-3 px-5">Present / Eligible</th>
                    <th className="py-3 px-5">Status</th>
                    <th className="py-3 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant text-sm">
                  {drilldownSessions.map((ses) => {
                    const p = ses.rosterSnapshot.filter((r) => r.outcome === 'Present').length;
                    return (
                      <tr key={ses.id} className="hover:bg-surface-container-low/60">
                        <td className="py-3 px-5 font-mono text-xs tabular-nums">{ses.date}</td>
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
        <section className="bg-surface-container-lowest rounded-xl border border-outline-variant overflow-hidden">
          <div className="px-6 py-4 border-b border-outline-variant bg-surface-container-low flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-on-surface">
                Faculty &amp; Subject Summaries
              </h2>
              <p className="text-xs text-on-surface-variant">
                Select Drill-Down on any row to review class-level sessions and individual student percentages.
              </p>
            </div>
            <span className="text-xs text-on-surface-variant tabular-nums">
              {summaryRows.length} summary row{summaryRows.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-container-low border-b border-outline-variant text-xs font-medium text-on-surface-variant">
                  <th className="py-3.5 px-5">Faculty Member</th>
                  <th className="py-3.5 px-5">Subject &amp; Class</th>
                  <th className="py-3.5 px-5 text-right">Recorded</th>
                  {institution.creditTrackingEnabled && (
                    <th className="py-3.5 px-5 text-right">Remaining Plan</th>
                  )}
                  <th className="py-3.5 px-5 text-right">Denominator</th>
                  <th className="py-3.5 px-5 text-right">Avg Attendance</th>
                  <th className="py-3.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant text-sm">
                {summaryRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={institution.creditTrackingEnabled ? 7 : 6}
                      className="py-10 text-center space-y-2"
                    >
                      <p className="font-medium text-on-surface">
                        No attendance sessions match the selected filters
                      </p>
                      <button
                        type="button"
                        onClick={handleResetFilters}
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        Reset all filters
                      </button>
                    </td>
                  </tr>
                ) : (
                  summaryRows.map((row) => {
                    const remaining = Math.max(0, row.plannedLectures - row.lecturesRecorded);
                    const belowThreshold =
                      row.percentage !== null &&
                      row.percentage < institution.attendanceThresholdPercent;
                    return (
                      <tr key={row.key} className="hover:bg-surface-container-low/60 transition-colors">
                        <td className="py-3.5 px-5">
                          <div className="font-medium text-on-surface">{row.facultyName}</div>
                          <div className="text-xs text-on-surface-variant">{row.department}</div>
                        </td>
                        <td className="py-3.5 px-5">
                          <div className="font-medium text-on-surface">
                            {row.subjectCode}: {row.subjectName}
                          </div>
                          <div className="text-xs text-on-surface-variant">{row.className}</div>
                        </td>
                        <td className="py-3.5 px-5 text-right font-medium tabular-nums">
                          {row.lecturesRecorded}
                        </td>
                        {institution.creditTrackingEnabled && (
                          <td className="py-3.5 px-5 text-right text-xs text-on-surface-variant tabular-nums">
                            {remaining} of {row.plannedLectures}
                          </td>
                        )}
                        <td className="py-3.5 px-5 text-right text-xs text-on-surface-variant tabular-nums">
                          {row.presentTotal}/{row.eligibleTotal}
                        </td>
                        <td className="py-3.5 px-5 text-right">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-mono font-semibold tabular-nums ${
                              row.percentage === null
                                ? 'bg-surface-container-high text-on-surface-variant'
                                : belowThreshold
                                  ? 'bg-error-container text-on-error-container'
                                  : 'bg-tertiary-fixed text-on-tertiary-fixed-variant'
                            }`}
                          >
                            {row.formattedPercentage}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-right">
                          <button
                            type="button"
                            onClick={() => setDrilldownKey(row.key)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline whitespace-nowrap"
                          >
                            <span>Drill-down</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
