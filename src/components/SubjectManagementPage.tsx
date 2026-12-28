import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Edit3,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { useAttendance } from '../store/AttendanceContext';

export function SubjectManagementPage() {
  const {
    periods,
    selectedPeriodId,
    setSelectedPeriodId,
    subjects,
    classes,
    sessions,
    academicLoading,
    academicError,
    refreshAcademicSetup,
    createSubject,
    updateSubject,
    toggleSubjectStatus,
  } = useAttendance();

  const [deptFilter, setDeptFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [department, setDepartment] = useState('Computer Science');
  const [credits, setCredits] = useState(4);
  const [plannedLectures, setPlannedLectures] = useState(60);
  const [assignedClassIds, setAssignedClassIds] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  const periodSubjects = useMemo(
    () => subjects.filter((s) => s.periodId === selectedPeriodId),
    [subjects, selectedPeriodId],
  );

  const periodClasses = useMemo(
    () => classes.filter((c) => c.periodId === selectedPeriodId && c.status === 'Active'),
    [classes, selectedPeriodId],
  );

  const departments = useMemo(
    () => Array.from(new Set(periodSubjects.map((s) => s.department))),
    [periodSubjects],
  );

  const filteredSubjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return periodSubjects.filter((s) => {
      if (deptFilter !== 'all' && s.department !== deptFilter) return false;
      if (q && !`${s.code} ${s.name} ${s.department}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [periodSubjects, deptFilter, searchQuery]);

  const handleCreditsChange = (nextCredits: number) => {
    setCredits(nextCredits);
    setPlannedLectures(Math.max(0, Math.round(nextCredits * 15)));
  };

  const openAddSubject = () => {
    setEditingId(null);
    setModalError(null);
    setCode('');
    setName('');
    setDepartment('Computer Science');
    setCredits(4);
    setPlannedLectures(60);
    setAssignedClassIds([]);
    setModalOpen(true);
  };

  const openEditSubject = (id: string) => {
    const sub = subjects.find((s) => s.id === id);
    if (!sub) return;
    setEditingId(id);
    setModalError(null);
    setCode(sub.code);
    setName(sub.name);
    setDepartment(sub.department);
    setCredits(sub.credits);
    setPlannedLectures(sub.plannedLectures);
    setAssignedClassIds(sub.assignedClassIds ?? []);
    setModalOpen(true);
  };

  const toggleClassAssignment = (classId: string) => {
    setAssignedClassIds((prev) =>
      prev.includes(classId) ? prev.filter((id) => id !== classId) : [...prev, classId],
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    setModalError(null);
    try {
      const res = editingId
        ? await updateSubject(editingId, {
            code,
            name,
            department,
            credits,
            plannedLectures,
            assignedClassIds,
          })
        : await createSubject({
            periodId: selectedPeriodId,
            code,
            name,
            department,
            credits,
            plannedLectures,
            assignedClassIds,
            status: 'Active',
          });

      if (!res.ok) {
        setModalError(res.error ?? 'Unable to save subject.');
        return;
      }
      setBanner({
        ok: true,
        text: editingId
          ? 'Subject details and class mappings updated.'
          : 'Subject created with consistent credit-to-lecture mapping.',
      });
      setModalOpen(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-on-surface tracking-tight">
            Subject Management
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Configure course codes, lecture credit limits (1 credit = 15 lectures), and class curriculum mappings.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <select
            aria-label="Academic period filter"
            value={selectedPeriodId}
            onChange={(e) => setSelectedPeriodId(e.target.value)}
            className="bg-surface-container-lowest border border-outline-variant rounded-lg px-3 py-2 text-sm font-medium"
          >
            {periods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.status})
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!selectedPeriodId}
            onClick={openAddSubject}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary text-on-primary text-sm font-medium rounded-lg hover:bg-primary-container disabled:opacity-50 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Subject</span>
          </button>
        </div>
      </div>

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

      {academicError && (
        <div className="p-3.5 rounded-lg text-xs flex items-center justify-between gap-3 bg-error-container text-on-error-container">
          <span>{academicError}</span>
          <button
            type="button"
            onClick={() => void refreshAcademicSetup()}
            className="px-2.5 py-1 rounded bg-surface-container-lowest text-on-surface font-medium"
          >
            Retry
          </button>
        </div>
      )}

      <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by subject code, title, or department..."
            className="w-full pl-9 pr-3 py-2 bg-surface-bright border border-outline-variant rounded-lg text-sm"
          />
        </div>
        <select
          aria-label="Filter by department"
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          className="px-3 py-2 bg-surface-bright border border-outline-variant rounded-lg text-sm"
        >
          <option value="all">All Departments</option>
          {departments.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </section>

      <div className="bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden">
        {academicLoading ? (
          <div className="p-8 text-center text-sm text-on-surface-variant">Loading subjects...</div>
        ) : filteredSubjects.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <BookOpen className="w-8 h-8 text-on-surface-variant mx-auto" />
            <p className="text-sm font-semibold text-on-surface">No matching subjects found</p>
            <p className="text-xs text-on-surface-variant">
              Create a subject with standardized credit limits (1 credit = 15 lectures).
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-container-low border-b border-outline-variant text-xs font-medium text-on-surface-variant">
                  <th className="py-3 px-5">Code</th>
                  <th className="py-3 px-5">Subject Name</th>
                  <th className="py-3 px-5">Department</th>
                  <th className="py-3 px-5 text-right">Credits</th>
                  <th className="py-3 px-5 text-right">Conducted / Limit</th>
                  <th className="py-3 px-5">Assigned Classes</th>
                  <th className="py-3 px-5">Status</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant text-sm">
                {filteredSubjects.map((sub) => {
                  const conducted = sessions.filter((s) => s.subjectId === sub.id).length;
                  const mappedNames = (sub.assignedClassIds ?? [])
                    .map((cid) => classes.find((c) => c.id === cid))
                    .filter(Boolean)
                    .map((c) => `${c!.name} - ${c!.division}`);
                  return (
                    <tr key={sub.id} className="hover:bg-surface-container-low/60">
                      <td className="py-3.5 px-5 font-mono text-xs font-semibold text-primary">
                        {sub.code}
                      </td>
                      <td className="py-3.5 px-5 font-medium text-on-surface">{sub.name}</td>
                      <td className="py-3.5 px-5 text-on-surface-variant">{sub.department}</td>
                      <td className="py-3.5 px-5 text-right tabular-nums">{sub.credits}</td>
                      <td className="py-3.5 px-5 text-right tabular-nums">
                        {conducted} / {sub.plannedLectures}
                      </td>
                      <td className="py-3.5 px-5 text-xs text-on-surface-variant">
                        {mappedNames.length > 0 ? mappedNames.join(', ') : 'Period-wide'}
                      </td>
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
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditSubject(sub.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 border border-outline-variant rounded-md text-xs font-medium hover:border-primary hover:text-primary"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyId === sub.id}
                            onClick={() => {
                              setBusyId(sub.id);
                              void toggleSubjectStatus(sub.id).finally(() => setBusyId(null));
                            }}
                            className="px-2.5 py-1 border border-outline-variant rounded-md text-xs font-medium hover:border-primary hover:text-primary disabled:opacity-50"
                          >
                            {sub.status === 'Active' ? 'Deactivate' : 'Activate'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/40 p-4">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl w-full max-w-lg p-6 space-y-4 shadow-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-on-surface">
                {editingId ? 'Edit Subject & Class Mapping' : 'Add Subject'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} aria-label="Close">
                <X className="w-5 h-5 text-on-surface-variant" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="sm-code" className="block text-xs font-medium text-on-surface-variant mb-1">
                    Subject Code
                  </label>
                  <input
                    id="sm-code"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="e.g., CS305"
                    className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm uppercase"
                  />
                </div>
                <div>
                  <label htmlFor="sm-dept" className="block text-xs font-medium text-on-surface-variant mb-1">
                    Department
                  </label>
                  <input
                    id="sm-dept"
                    required
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="sm-name" className="block text-xs font-medium text-on-surface-variant mb-1">
                  Subject Title
                </label>
                <input
                  id="sm-name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Operating Systems"
                  className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="sm-credits" className="block text-xs font-medium text-on-surface-variant mb-1">
                    Credits (1 = 15 lectures)
                  </label>
                  <select
                    id="sm-credits"
                    value={credits}
                    onChange={(e) => handleCreditsChange(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm bg-surface-container-lowest"
                  >
                    <option value={1}>1 Credit (15 Lectures)</option>
                    <option value={2}>2 Credits (30 Lectures)</option>
                    <option value={3}>3 Credits (45 Lectures)</option>
                    <option value={4}>4 Credits (60 Lectures)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="sm-planned" className="block text-xs font-medium text-on-surface-variant mb-1">
                    Planned Lectures Limit
                  </label>
                  <input
                    id="sm-planned"
                    type="number"
                    min={0}
                    max={500}
                    value={plannedLectures}
                    onChange={(e) => setPlannedLectures(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm tabular-nums"
                  />
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-on-surface-variant mb-1.5">
                  Curriculum Class Assignments (Optional)
                </span>
                <div className="max-h-36 overflow-y-auto border border-outline-variant rounded-lg p-2.5 space-y-1.5 bg-surface-container-low">
                  {periodClasses.length === 0 ? (
                    <p className="text-xs text-on-surface-variant">No active classes in selected period.</p>
                  ) : (
                    periodClasses.map((cls) => (
                      <label key={cls.id} className="flex items-center gap-2 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={assignedClassIds.includes(cls.id)}
                          onChange={() => toggleClassAssignment(cls.id)}
                          className="rounded border-outline-variant text-primary"
                        />
                        <span className="text-on-surface font-medium">
                          {cls.name} — {cls.division}
                        </span>
                        <span className="text-on-surface-variant">({cls.yearLevel ?? 'TY'})</span>
                      </label>
                    ))
                  )}
                </div>
              </div>

              {modalError && (
                <div className="p-2.5 rounded-lg text-xs bg-error-container text-on-error-container flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 border border-outline-variant rounded-lg text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 bg-primary text-on-primary rounded-lg text-sm font-medium hover:bg-primary-container disabled:opacity-50"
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
