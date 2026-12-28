import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  CheckCircle2,
  GraduationCap,
  Plus,
  Users,
  X,
} from 'lucide-react';
import { useAttendance } from '../store/AttendanceContext';
import type { AcademicPeriodStatus } from '../types/attendance';

type SetupTab = 'periods' | 'classes' | 'subjects';

export function AcademicSetupPage() {
  const {
    periods,
    selectedPeriodId,
    setSelectedPeriodId,
    classes,
    subjects,
    students,
    faculty,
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
  } = useAttendance();

  const [activeTab, setActiveTab] = useState<SetupTab>('classes');
  const [deptFilter, setDeptFilter] = useState('all');
  const [yearFilter, setYearFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [busyRecordId, setBusyRecordId] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  // Modals
  const [periodModalOpen, setPeriodModalOpen] = useState(false);
  const [pName, setPName] = useState('');
  const [pCode, setPCode] = useState('');
  const [pStart, setPStart] = useState('');
  const [pEnd, setPEnd] = useState('');
  const [pStatus, setPStatus] = useState<AcademicPeriodStatus>('Draft');

  const [classModalOpen, setClassModalOpen] = useState(false);
  const [editingClassId, setEditingClassId] = useState<string | null>(null);
  const [cName, setCName] = useState('');
  const [cDiv, setCDiv] = useState('');
  const [cDept, setCDept] = useState('Computer Science');
  const [cYear, setCYear] = useState('2026 - 2027');
  const [cCoord, setCCoord] = useState('');

  const [subjectModalOpen, setSubjectModalOpen] = useState(false);
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);
  const [sCode, setSCode] = useState('');
  const [sName, setSName] = useState('');
  const [sDept, setSDept] = useState('Computer Science');
  const [sCredits, setSCredits] = useState(4);
  const [sPlanned, setSPlanned] = useState(60);

  const activeClassesCount = useMemo(
    () => classes.filter((c) => c.status === 'Active').length,
    [classes],
  );
  const activeStudentsCount = useMemo(
    () => students.filter((s) => s.status === 'Active').length,
    [students],
  );
  const activeCoordinatorsCount = useMemo(
    () => new Set(classes.filter((c) => c.status === 'Active').map((c) => c.coordinatorName)).size,
    [classes],
  );

  const departments = useMemo(
    () => Array.from(new Set(classes.map((c) => c.department))),
    [classes],
  );
  const years = useMemo(
    () => Array.from(new Set(classes.map((c) => c.academicYear))),
    [classes],
  );

  const filteredClasses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return classes.filter((c) => {
      if (deptFilter !== 'all' && c.department !== deptFilter) return false;
      if (yearFilter !== 'all' && c.academicYear !== yearFilter) return false;
      if (q) {
        const text = `${c.name} ${c.division} ${c.coordinatorName} ${c.department}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [classes, deptFilter, yearFilter, searchQuery]);

  const filteredSubjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return subjects.filter((s) => {
      if (deptFilter !== 'all' && s.department !== deptFilter) return false;
      if (q && !`${s.code} ${s.name} ${s.department}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [subjects, deptFilter, searchQuery]);

  const handleCreatePeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setModalError(null);
    setIsSubmitting(true);

    try {
      const res = await createAcademicPeriod({
        name: pName,
        code: pCode,
        startDate: pStart,
        endDate: pEnd,
        status: pStatus,
      });
      if (!res.ok) {
        setModalError(res.error ?? 'Could not create academic period.');
        return;
      }
      setBanner({ ok: true, text: `Academic period "${pName.trim()}" created.` });
      setPeriodModalOpen(false);
      setPName('');
      setPCode('');
      setPStart('');
      setPEnd('');
    } finally {
      setIsSubmitting(false);
    }
  };

  const openAddClass = () => {
    setModalError(null);
    setEditingClassId(null);
    setCName('');
    setCDiv('Div A');
    setCDept('Computer Science');
    setCYear('2026 - 2027');
    setCCoord(faculty[0]?.name ?? '');
    setClassModalOpen(true);
  };

  const openEditClass = (id: string) => {
    const item = classes.find((c) => c.id === id);
    if (!item) return;
    setModalError(null);
    setEditingClassId(id);
    setCName(item.name);
    setCDiv(item.division);
    setCDept(item.department);
    setCYear(item.academicYear);
    setCCoord(item.coordinatorName);
    setClassModalOpen(true);
  };

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setModalError(null);
    setIsSubmitting(true);

    try {
      const res = editingClassId
        ? await updateClassDivision(editingClassId, {
            name: cName,
            division: cDiv,
            department: cDept,
            academicYear: cYear,
            coordinatorName: cCoord,
          })
        : await createClassDivision({
            periodId: selectedPeriodId,
            name: cName,
            division: cDiv,
            department: cDept,
            academicYear: cYear,
            coordinatorName: cCoord,
            status: 'Active',
          });

      if (!res.ok) {
        setModalError(res.error ?? 'Failed to save class.');
        return;
      }
      setBanner({
        ok: true,
        text: editingClassId ? 'Class division updated.' : 'New class division created.',
      });
      setClassModalOpen(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const openAddSubject = () => {
    setModalError(null);
    setEditingSubjectId(null);
    setSCode('');
    setSName('');
    setSDept('Computer Science');
    setSCredits(4);
    setSPlanned(60);
    setSubjectModalOpen(true);
  };

  const openEditSubject = (id: string) => {
    const item = subjects.find((s) => s.id === id);
    if (!item) return;
    setModalError(null);
    setEditingSubjectId(id);
    setSCode(item.code);
    setSName(item.name);
    setSDept(item.department);
    setSCredits(item.credits);
    setSPlanned(item.plannedLectures);
    setSubjectModalOpen(true);
  };

  const handleSaveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setModalError(null);
    setIsSubmitting(true);

    try {
      const res = editingSubjectId
        ? await updateSubject(editingSubjectId, {
            code: sCode.toUpperCase(),
            name: sName,
            department: sDept,
            credits: Number(sCredits),
            plannedLectures: Number(sPlanned),
          })
        : await createSubject({
            periodId: selectedPeriodId,
            code: sCode,
            name: sName,
            department: sDept,
            credits: Number(sCredits),
            plannedLectures: Number(sPlanned),
            status: 'Active',
          });

      if (!res.ok) {
        setModalError(res.error ?? 'Failed to save subject.');
        return;
      }
      setBanner({
        ok: true,
        text: editingSubjectId ? 'Subject updated.' : 'New subject added.',
      });
      setSubjectModalOpen(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePeriodStatusChange = async (
    id: string,
    name: string,
    status: AcademicPeriodStatus,
  ) => {
    if (busyRecordId) return;
    setBusyRecordId(id);
    try {
      const res = await updateAcademicPeriodStatus(id, status);
      if (!res.ok) {
        setBanner({ ok: false, text: res.error ?? 'Could not update period status.' });
        return;
      }
      if (status === 'Active') {
        setSelectedPeriodId(id);
        setBanner({ ok: true, text: `${name} is now the active academic period.` });
      } else {
        setBanner({ ok: true, text: `${name} closed. Historical records preserved.` });
      }
    } finally {
      setBusyRecordId(null);
    }
  };

  const handleToggleClassStatus = async (id: string) => {
    if (busyRecordId) return;
    setBusyRecordId(id);
    try {
      const res = await toggleClassStatus(id);
      if (!res.ok) {
        setBanner({ ok: false, text: res.error ?? 'Unable to update class status.' });
      } else {
        setBanner({ ok: true, text: 'Class division status updated.' });
      }
    } finally {
      setBusyRecordId(null);
    }
  };

  const handleToggleSubjectStatus = async (id: string) => {
    if (busyRecordId) return;
    setBusyRecordId(id);
    try {
      const res = await toggleSubjectStatus(id);
      if (!res.ok) {
        setBanner({ ok: false, text: res.error ?? 'Unable to update subject status.' });
      } else {
        setBanner({ ok: true, text: 'Subject status updated.' });
      }
    } finally {
      setBusyRecordId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-on-surface tracking-tight">
            Academic Structure &amp; Setup
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Maintain academic periods, class divisions, subjects, and credit-to-lecture configurations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setModalError(null);
              setPeriodModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-outline-variant bg-surface-container-lowest text-sm font-medium text-on-surface hover:border-primary hover:text-primary transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>New Period</span>
          </button>
          <button
            type="button"
            onClick={activeTab === 'subjects' ? openAddSubject : openAddClass}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary text-on-primary rounded-lg text-sm font-medium hover:bg-primary-container transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{activeTab === 'subjects' ? 'New Subject' : 'New Class'}</span>
          </button>
        </div>
      </div>

      {academicError && (
        <div
          role="alert"
          className="p-3.5 rounded-lg bg-error-container text-on-error-container text-xs flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{academicError}</span>
          </div>
          <button
            type="button"
            onClick={() => void refreshAcademicSetup()}
            className="px-2.5 py-1 rounded-md border border-on-error-container/30 font-medium hover:bg-on-error-container/10 whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      )}

      {academicLoading && (
        <div className="p-3 rounded-lg bg-surface-container-low border border-outline-variant text-xs text-on-surface-variant flex items-center gap-2">
          <div className="w-3.5 h-3.5 rounded-full border-2 border-primary border-t-transparent animate-spin" />
          <span>Syncing academic setup with server...</span>
        </div>
      )}

      {banner && (
        <div
          className={`p-3.5 rounded-lg text-xs flex items-center justify-between gap-3 ${
            banner.ok
              ? 'bg-tertiary-fixed text-on-tertiary-fixed-variant'
              : 'bg-error-container text-on-error-container'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.ok ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
            <span>{banner.text}</span>
          </div>
          <button type="button" onClick={() => setBanner(null)} aria-label="Dismiss">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Summary Bento Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-on-surface-variant">Active Classes &amp; Divisions</p>
            <p className="font-display text-2xl font-bold text-on-surface mt-1 tabular-nums">
              {activeClassesCount}
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-primary-fixed flex items-center justify-center text-primary">
            <GraduationCap className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-on-surface-variant">Active Enrolled Students</p>
            <p className="font-display text-2xl font-bold text-on-surface mt-1 tabular-nums">
              {activeStudentsCount}
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-secondary-container flex items-center justify-center text-on-secondary-container">
            <Users className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-on-surface-variant">Active Subjects &amp; Coordinators</p>
            <p className="font-display text-2xl font-bold text-on-surface mt-1 tabular-nums">
              {subjects.filter((s) => s.status === 'Active').length} · {activeCoordinatorsCount}
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-tertiary-fixed flex items-center justify-center text-on-tertiary-fixed-variant">
            <BookOpen className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Tabs Navigation */}
      <div className="border-b border-outline-variant">
        <nav aria-label="Academic Setup Tabs" className="flex gap-8 overflow-x-auto">
          {(
            [
              { id: 'periods', label: 'Academic Periods' },
              { id: 'classes', label: 'Classes & Divisions' },
              { id: 'subjects', label: 'Subjects' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`py-3 px-1 text-sm font-medium border-b-2 whitespace-nowrap transition-colors ${
                activeTab === tab.id
                  ? 'border-primary text-primary font-semibold'
                  : 'border-transparent text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      </div>

      {/* Tab 1: Academic Periods */}
      {activeTab === 'periods' && (
        <section className="bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-outline-variant bg-surface-container-low flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-on-surface">
                Academic Years &amp; Terms
              </h2>
              <p className="text-xs text-on-surface-variant">
                Closing or archiving a period preserves all historical rosters and attendance reports.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-container-low border-b border-outline-variant text-xs font-medium text-on-surface-variant">
                  <th className="py-3 px-5">Code</th>
                  <th className="py-3 px-5">Period Name</th>
                  <th className="py-3 px-5">Start Date</th>
                  <th className="py-3 px-5">End Date</th>
                  <th className="py-3 px-5">Status</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant text-sm">
                {periods.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-sm text-on-surface-variant">
                      No academic periods configured yet. Create a period to begin.
                    </td>
                  </tr>
                ) : (
                  periods.map((p) => (
                    <tr key={p.id} className="hover:bg-surface-container-low/60">
                      <td className="py-3.5 px-5 font-mono text-xs font-semibold text-primary">
                        {p.code}
                      </td>
                      <td className="py-3.5 px-5 font-medium text-on-surface">{p.name}</td>
                      <td className="py-3.5 px-5 text-on-surface-variant tabular-nums">{p.startDate}</td>
                      <td className="py-3.5 px-5 text-on-surface-variant tabular-nums">{p.endDate}</td>
                      <td className="py-3.5 px-5">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${
                            p.status === 'Active'
                              ? 'bg-tertiary-fixed text-on-tertiary-fixed-variant'
                              : p.status === 'Draft'
                                ? 'bg-primary-fixed text-primary'
                                : 'bg-surface-container-high text-on-surface-variant'
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap space-x-3">
                        {p.status !== 'Active' && (
                          <button
                            type="button"
                            disabled={busyRecordId === p.id}
                            onClick={() => void handlePeriodStatusChange(p.id, p.name, 'Active')}
                            className="text-xs font-medium text-primary hover:underline disabled:opacity-50"
                          >
                            Activate
                          </button>
                        )}
                        {p.status === 'Active' && (
                          <button
                            type="button"
                            disabled={busyRecordId === p.id}
                            onClick={() => void handlePeriodStatusChange(p.id, p.name, 'Closed')}
                            className="text-xs font-medium text-error hover:underline disabled:opacity-50"
                          >
                            Close Term
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Tab 2: Classes & Divisions */}
      {activeTab === 'classes' && (
        <section className="space-y-5">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 flex-1">
              <div>
                <label htmlFor="setup-dept" className="block text-xs font-medium text-on-surface-variant mb-1.5">
                  Department
                </label>
                <select
                  id="setup-dept"
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg text-sm"
                >
                  <option value="all">All Departments</option>
                  {departments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="setup-year" className="block text-xs font-medium text-on-surface-variant mb-1.5">
                  Academic Year
                </label>
                <select
                  id="setup-year"
                  value={yearFilter}
                  onChange={(e) => setYearFilter(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg text-sm"
                >
                  <option value="all">All Academic Years</option>
                  {years.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="setup-search" className="block text-xs font-medium text-on-surface-variant mb-1.5">
                  Search Class or Coordinator
                </label>
                <input
                  id="setup-search"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="e.g. B.Tech CSE, Dr. Elena..."
                  className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg text-sm"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setDeptFilter('all');
                setYearFilter('all');
                setSearchQuery('');
              }}
              className="px-3.5 py-2 rounded-lg border border-outline-variant text-sm font-medium text-on-surface-variant hover:text-on-surface shrink-0"
            >
              Reset
            </button>
          </div>

          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-surface-container-low border-b border-outline-variant text-xs font-medium text-on-surface-variant">
                    <th className="py-3.5 px-5">Class &amp; Division</th>
                    <th className="py-3.5 px-5">Department</th>
                    <th className="py-3.5 px-5">Academic Year</th>
                    <th className="py-3.5 px-5">Active Students</th>
                    <th className="py-3.5 px-5">Coordinator</th>
                    <th className="py-3.5 px-5">Status</th>
                    <th className="py-3.5 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant text-sm">
                  {filteredClasses.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-sm text-on-surface-variant">
                        No classes match the active filters.
                      </td>
                    </tr>
                  ) : (
                    filteredClasses.map((cls) => {
                      const count = students.filter(
                        (s) => s.classId === cls.id && s.status === 'Active',
                      ).length;
                      return (
                        <tr key={cls.id} className="hover:bg-surface-container-low/60">
                          <td className="py-3.5 px-5 font-medium text-on-surface">
                            {cls.name} - {cls.division}
                          </td>
                          <td className="py-3.5 px-5 text-on-surface-variant">{cls.department}</td>
                          <td className="py-3.5 px-5 text-on-surface-variant tabular-nums">
                            {cls.academicYear}
                          </td>
                          <td className="py-3.5 px-5 text-on-surface tabular-nums">{count}</td>
                          <td className="py-3.5 px-5 text-on-surface">{cls.coordinatorName}</td>
                          <td className="py-3.5 px-5">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${
                                cls.status === 'Active'
                                  ? 'bg-tertiary-fixed text-on-tertiary-fixed-variant'
                                  : 'bg-surface-container-high text-on-surface-variant'
                              }`}
                            >
                              {cls.status}
                            </span>
                          </td>
                          <td className="py-3.5 px-5 text-right whitespace-nowrap space-x-3">
                            <button
                              type="button"
                              onClick={() => openEditClass(cls.id)}
                              className="text-xs font-medium text-primary hover:underline"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={busyRecordId === cls.id}
                              onClick={() => void handleToggleClassStatus(cls.id)}
                              className={`text-xs font-medium hover:underline disabled:opacity-50 ${
                                cls.status === 'Active' ? 'text-error' : 'text-primary'
                              }`}
                            >
                              {cls.status === 'Active' ? 'Deactivate' : 'Activate'}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <div className="px-5 py-3 bg-surface-container-low border-t border-outline-variant text-xs text-on-surface-variant tabular-nums">
              Showing {filteredClasses.length} of {classes.length} classes
            </div>
          </div>
        </section>
      )}

      {/* Tab 3: Subjects */}
      {activeTab === 'subjects' && (
        <section className="space-y-5">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-outline-variant bg-surface-container-low flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-on-surface">
                  Subject Catalog &amp; Credit-to-Lecture Mapping
                </h2>
                <p className="text-xs text-on-surface-variant">
                  Inactive subjects remain visible in historical reports but cannot be selected for new sessions.
                </p>
              </div>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by code or subject..."
                className="px-3 py-1.5 bg-surface-container-lowest border border-outline-variant rounded-lg text-sm w-full sm:w-64"
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-surface-container-low border-b border-outline-variant text-xs font-medium text-on-surface-variant">
                    <th className="py-3 px-5">Subject Code</th>
                    <th className="py-3 px-5">Subject Name</th>
                    <th className="py-3 px-5">Department</th>
                    <th className="py-3 px-5 text-right">Credits</th>
                    <th className="py-3 px-5 text-right">Planned Lectures</th>
                    <th className="py-3 px-5">Status</th>
                    <th className="py-3 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant text-sm">
                  {filteredSubjects.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-sm text-on-surface-variant">
                        No subjects match the active filters.
                      </td>
                    </tr>
                  ) : (
                    filteredSubjects.map((sub) => (
                      <tr key={sub.id} className="hover:bg-surface-container-low/60">
                        <td className="py-3.5 px-5 font-mono text-xs font-semibold text-primary">
                          {sub.code}
                        </td>
                        <td className="py-3.5 px-5 font-medium text-on-surface">{sub.name}</td>
                        <td className="py-3.5 px-5 text-on-surface-variant">{sub.department}</td>
                        <td className="py-3.5 px-5 text-right tabular-nums">{sub.credits}</td>
                        <td className="py-3.5 px-5 text-right tabular-nums">{sub.plannedLectures}</td>
                        <td className="py-3.5 px-5">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${
                              sub.status === 'Active'
                                ? 'bg-tertiary-fixed text-on-tertiary-fixed-variant'
                                : 'bg-surface-container-high text-on-surface-variant'
                            }`}
                          >
                            {sub.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap space-x-3">
                          <button
                            type="button"
                            onClick={() => openEditSubject(sub.id)}
                            className="text-xs font-medium text-primary hover:underline"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={busyRecordId === sub.id}
                            onClick={() => void handleToggleSubjectStatus(sub.id)}
                            className={`text-xs font-medium hover:underline disabled:opacity-50 ${
                              sub.status === 'Active' ? 'text-error' : 'text-primary'
                            }`}
                          >
                            {sub.status === 'Active' ? 'Deactivate' : 'Activate'}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* New Academic Period Modal */}
      {periodModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/40 p-4">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl w-full max-w-md p-6 space-y-4 shadow-lg">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calendar className="w-5 h-5 text-primary" />
                <h2 className="font-display text-lg font-semibold text-on-surface">
                  Create Academic Period
                </h2>
              </div>
              <button type="button" onClick={() => setPeriodModalOpen(false)}>
                <X className="w-5 h-5 text-on-surface-variant" />
              </button>
            </div>
            <form onSubmit={handleCreatePeriod} noValidate className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">Period Name</label>
                <input
                  type="text"
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  placeholder="e.g. Spring Semester 2026-27"
                  className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">Period Code</label>
                <input
                  type="text"
                  value={pCode}
                  onChange={(e) => setPCode(e.target.value)}
                  placeholder="e.g. 2027-SPRING"
                  className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-on-surface-variant mb-1">Start Date</label>
                  <input
                    type="date"
                    value={pStart}
                    onChange={(e) => setPStart(e.target.value)}
                    className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-on-surface-variant mb-1">End Date</label>
                  <input
                    type="date"
                    value={pEnd}
                    onChange={(e) => setPEnd(e.target.value)}
                    className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">Initial Status</label>
                <select
                  value={pStatus}
                  onChange={(e) => setPStatus(e.target.value as AcademicPeriodStatus)}
                  className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                >
                  <option value="Draft">Draft</option>
                  <option value="Active">Active (closes current active period)</option>
                </select>
              </div>
              {modalError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-error-container text-on-error-container text-xs flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPeriodModalOpen(false)}
                  className="px-4 py-2 border border-outline-variant rounded-lg text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 bg-primary text-on-primary rounded-lg text-sm font-medium hover:bg-primary-container disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isSubmitting ? 'Creating...' : 'Create Period'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add/Edit Class Modal */}
      {classModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/40 p-4">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl w-full max-w-md p-6 space-y-4 shadow-lg">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-on-surface">
                {editingClassId ? 'Edit Class Division' : 'New Class Division'}
              </h2>
              <button type="button" onClick={() => setClassModalOpen(false)}>
                <X className="w-5 h-5 text-on-surface-variant" />
              </button>
            </div>
            <form onSubmit={handleSaveClass} noValidate className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">Class Name</label>
                <input
                  type="text"
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  placeholder="e.g. B.Tech CSE 2nd Year"
                  className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-on-surface-variant mb-1">Division</label>
                  <input
                    type="text"
                    value={cDiv}
                    onChange={(e) => setCDiv(e.target.value)}
                    placeholder="e.g. Div A"
                    className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-on-surface-variant mb-1">Academic Year</label>
                  <input
                    type="text"
                    value={cYear}
                    onChange={(e) => setCYear(e.target.value)}
                    placeholder="2026 - 2027"
                    className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">Department</label>
                <input
                  type="text"
                  value={cDept}
                  onChange={(e) => setCDept(e.target.value)}
                  className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">Assigned Coordinator</label>
                <input
                  type="text"
                  value={cCoord}
                  onChange={(e) => setCCoord(e.target.value)}
                  placeholder="e.g. Dr. Elena Vance"
                  className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                />
              </div>
              {modalError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-error-container text-on-error-container text-xs flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setClassModalOpen(false)}
                  className="px-4 py-2 border border-outline-variant rounded-lg text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 bg-primary text-on-primary rounded-lg text-sm font-medium hover:bg-primary-container disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isSubmitting ? 'Saving...' : 'Save Class'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add/Edit Subject Modal */}
      {subjectModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/40 p-4">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl w-full max-w-md p-6 space-y-4 shadow-lg">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-on-surface">
                {editingSubjectId ? 'Edit Subject' : 'New Subject'}
              </h2>
              <button type="button" onClick={() => setSubjectModalOpen(false)}>
                <X className="w-5 h-5 text-on-surface-variant" />
              </button>
            </div>
            <form onSubmit={handleSaveSubject} noValidate className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-on-surface-variant mb-1">Subject Code</label>
                  <input
                    type="text"
                    value={sCode}
                    onChange={(e) => setSCode(e.target.value)}
                    placeholder="e.g. CS-504"
                    className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-on-surface-variant mb-1">Department</label>
                  <input
                    type="text"
                    value={sDept}
                    onChange={(e) => setSDept(e.target.value)}
                    className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">Subject Name</label>
                <input
                  type="text"
                  value={sName}
                  onChange={(e) => setSName(e.target.value)}
                  placeholder="e.g. Distributed Systems"
                  className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-on-surface-variant mb-1">
                    Credits (1 = 15 lectures)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={sCredits}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setSCredits(next);
                      setSPlanned(Math.max(0, Math.round(next * 15)));
                    }}
                    className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-on-surface-variant mb-1">Planned Lectures</label>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    value={sPlanned}
                    onChange={(e) => setSPlanned(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm tabular-nums"
                  />
                </div>
              </div>
              {modalError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-error-container text-on-error-container text-xs flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSubjectModalOpen(false)}
                  className="px-4 py-2 border border-outline-variant rounded-lg text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 bg-primary text-on-primary rounded-lg text-sm font-medium hover:bg-primary-container disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isSubmitting ? 'Saving...' : 'Save Subject'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
