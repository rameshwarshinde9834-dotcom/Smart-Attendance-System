import React, { useMemo, useState } from 'react';
import { Calendar, Eye, FilterX, History, RotateCcw } from 'lucide-react';
import { useAttendance } from '../store/AttendanceContext';
import { calculateAttendancePercentage } from '../utils/attendanceMath';

export function FacultyHistoryPage() {
  const {
    currentUser,
    sessions,
    subjects,
    classes,
    assignments,
    setSelectedSessionForDetailId,
    navigateTo,
  } = useAttendance();

  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [classFilter, setClassFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>('');

  const mySessions = useMemo(() => {
    if (!currentUser?.facultyId) return [];
    return sessions
      .filter((s) => s.facultyId === currentUser.facultyId)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [sessions, currentUser]);

  const mySubjects = useMemo(() => {
    if (!currentUser?.facultyId) return [];
    const ids = new Set(
      assignments.filter((a) => a.facultyId === currentUser.facultyId).map((a) => a.subjectId),
    );
    return subjects.filter((s) => ids.has(s.id));
  }, [assignments, subjects, currentUser]);

  const myClasses = useMemo(() => {
    if (!currentUser?.facultyId) return [];
    const ids = new Set(
      assignments.filter((a) => a.facultyId === currentUser.facultyId).map((a) => a.classId),
    );
    return classes.filter((c) => ids.has(c.id));
  }, [assignments, classes, currentUser]);

  const filteredSessions = useMemo(() => {
    return mySessions.filter((s) => {
      if (subjectFilter !== 'all' && s.subjectId !== subjectFilter) return false;
      if (classFilter !== 'all' && s.classId !== classFilter) return false;
      if (dateFilter && s.date !== dateFilter) return false;
      return true;
    });
  }, [mySessions, subjectFilter, classFilter, dateFilter]);

  const clearFilters = () => {
    setSubjectFilter('all');
    setClassFilter('all');
    setDateFilter('');
  };

  if (!currentUser) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-on-surface">
            Lecture Session History
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Review committed lecture rosters and perform authorized post-submission corrections with audit reasons.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigateTo('take-attendance')}
          className="px-4 py-2.5 rounded-lg bg-primary text-on-primary text-sm font-medium hover:bg-primary-container transition-colors whitespace-nowrap self-start sm:self-auto"
        >
          New Attendance Session
        </button>
      </div>

      {/* Filters Bar */}
      <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
        <div>
          <label htmlFor="hist-subject" className="block text-xs font-medium text-on-surface-variant mb-1">
            Subject
          </label>
          <select
            id="hist-subject"
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="w-full px-3 py-2 bg-background border border-outline-variant rounded-lg text-sm focus:outline-none focus:border-primary"
          >
            <option value="all">All Assigned Subjects</option>
            {mySubjects.map((sub) => (
              <option key={sub.id} value={sub.id}>
                {sub.code} — {sub.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="hist-class" className="block text-xs font-medium text-on-surface-variant mb-1">
            Class / Division
          </label>
          <select
            id="hist-class"
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="w-full px-3 py-2 bg-background border border-outline-variant rounded-lg text-sm focus:outline-none focus:border-primary"
          >
            <option value="all">All Assigned Classes</option>
            {myClasses.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name} - Div {cls.division}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="hist-date" className="block text-xs font-medium text-on-surface-variant mb-1">
            Lecture Date
          </label>
          <div className="relative">
            <Calendar className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              id="hist-date"
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="w-full pl-9 pr-3 py-2 bg-background border border-outline-variant rounded-lg text-sm focus:outline-none focus:border-primary tabular-nums"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={clearFilters}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-outline-variant bg-surface-container-low text-sm font-medium text-on-surface hover:border-primary hover:text-primary transition-colors"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Reset Filters</span>
        </button>
      </div>

      {/* Results Table */}
      <div className="bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden">
        {filteredSessions.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            {mySessions.length === 0 ? (
              <>
                <History className="w-8 h-8 text-on-surface-variant mx-auto" />
                <p className="font-medium text-on-surface">No Lecture Sessions Saved Yet</p>
                <p className="text-sm text-on-surface-variant">
                  Once you submit an attendance roster, it will appear here for inspection and audit.
                </p>
              </>
            ) : (
              <>
                <FilterX className="w-8 h-8 text-on-surface-variant mx-auto" />
                <p className="font-medium text-on-surface">No Matching Sessions Found</p>
                <button
                  type="button"
                  onClick={clearFilters}
                  className="text-sm font-medium text-primary hover:underline"
                >
                  Clear all filters
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-container-low border-b border-outline-variant text-xs font-medium text-on-surface-variant">
                  <th className="py-3 px-6">Lecture Date</th>
                  <th className="py-3 px-6">Subject</th>
                  <th className="py-3 px-6">Class &amp; Room</th>
                  <th className="py-3 px-6 text-right">Present / Eligible</th>
                  <th className="py-3 px-6 text-right">Rate</th>
                  <th className="py-3 px-6">State</th>
                  <th className="py-3 px-6 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant text-sm">
                {filteredSessions.map((ses) => {
                  const present = ses.rosterSnapshot.filter((r) => r.outcome === 'Present').length;
                  const eligible = ses.rosterSnapshot.length;
                  const calc = calculateAttendancePercentage(present, eligible);
                  return (
                    <tr key={ses.id} className="hover:bg-surface-container-low/60 transition-colors">
                      <td className="py-3.5 px-6 tabular-nums">
                        <div className="font-medium text-on-surface">{ses.date}</div>
                        <div className="text-xs text-on-surface-variant">{ses.timeSlot}</div>
                      </td>
                      <td className="py-3.5 px-6">
                        <span className="font-mono text-xs font-semibold text-primary mr-1.5">
                          {ses.subjectCode}
                        </span>
                        <span className="text-on-surface">{ses.subjectName}</span>
                      </td>
                      <td className="py-3.5 px-6">
                        <div className="text-on-surface">{ses.className}</div>
                        <div className="text-xs text-on-surface-variant">{ses.room}</div>
                      </td>
                      <td className="py-3.5 px-6 text-right tabular-nums text-on-surface">
                        {present} / {eligible}
                      </td>
                      <td className="py-3.5 px-6 text-right tabular-nums font-semibold text-on-surface">
                        {calc.formattedPercentage}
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
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-outline-variant text-xs font-medium text-primary hover:border-primary whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Inspect / Correct</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
