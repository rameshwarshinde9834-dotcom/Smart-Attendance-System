import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Plus,
  Search,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { useAttendance } from '../store/AttendanceContext';
import type { CsvImportPreview } from '../types/attendance';
import { type FacultyCsvCandidate, parseFacultyCsvPreview } from '../utils/attendanceMath';

const SAMPLE_FACULTY_CSV = `Employee ID,Name,Email,Department,Title
EMP-1201,Dr. Vikram Sethi,v.sethi@college.edu,Computer Science,Assistant Professor
EMP-1202,Prof. Kavita Nair,k.nair@college.edu,Electronics & Comm.,Lecturer`;

export function FacultyManagementPage() {
  const {
    faculty,
    assignments,
    subjects,
    classes,
    selectedPeriodId,
    createFaculty,
    updateFaculty,
    toggleFacultyStatus,
    importFacultyRows,
    createAssignment,
    endAssignment,
  } = useAttendance();

  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);

  // Add/Edit Faculty modal
  const [facultyModalOpen, setFacultyModalOpen] = useState(false);
  const [editingFacultyId, setEditingFacultyId] = useState<string | null>(null);
  const [fEmpId, setFEmpId] = useState('');
  const [fName, setFName] = useState('');
  const [fEmail, setFEmail] = useState('');
  const [fDept, setFDept] = useState('Computer Science');
  const [fTitle, setFTitle] = useState('Assistant Professor');

  // Assign Subject modal
  const [assignFacultyId, setAssignFacultyId] = useState<string | null>(null);
  const [aSubjectId, setASubjectId] = useState('');
  const [aClassId, setAClassId] = useState('');
  const [aRoom, setARoom] = useState('Hall 204');
  const [aSlot, setASlot] = useState('11:30 AM - 01:00 PM');

  // Deactivate/Reactivate modal
  const [statusTargetId, setStatusTargetId] = useState<string | null>(null);
  const [statusReason, setStatusReason] = useState('');

  // CSV Import modal
  const [importOpen, setImportOpen] = useState(false);
  const [csvText, setCsvText] = useState(SAMPLE_FACULTY_CSV);
  const [csvPreview, setCsvPreview] = useState<CsvImportPreview<FacultyCsvCandidate> | null>(null);

  const departments = useMemo(
    () => Array.from(new Set(faculty.map((f) => f.department))),
    [faculty],
  );

  const filteredFaculty = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return faculty.filter((f) => {
      if (deptFilter !== 'All' && f.department !== deptFilter) return false;
      if (statusFilter !== 'All' && f.status !== statusFilter) return false;
      if (q) {
        const facAsgs = assignments
          .filter((a) => a.facultyId === f.id && a.status === 'Active')
          .map((a) => subjects.find((s) => s.id === a.subjectId)?.code ?? '')
          .join(' ');
        const haystack = `${f.name} ${f.employeeId} ${f.email} ${facAsgs}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [faculty, deptFilter, statusFilter, searchQuery, assignments, subjects]);

  const activeSubjects = useMemo(
    () => subjects.filter((s) => s.status === 'Active'),
    [subjects],
  );
  const activeClasses = useMemo(
    () => classes.filter((c) => c.status === 'Active'),
    [classes],
  );

  const openAddFaculty = () => {
    setEditingFacultyId(null);
    setFEmpId('');
    setFName('');
    setFEmail('');
    setFDept('Computer Science');
    setFTitle('Assistant Professor');
    setFacultyModalOpen(true);
  };

  const openEditFaculty = (id: string) => {
    const f = faculty.find((item) => item.id === id);
    if (!f) return;
    setEditingFacultyId(id);
    setFEmpId(f.employeeId);
    setFName(f.name);
    setFEmail(f.email);
    setFDept(f.department);
    setFTitle(f.title);
    setFacultyModalOpen(true);
  };

  const handleSaveFaculty = (e: React.FormEvent) => {
    e.preventDefault();
    const res = editingFacultyId
      ? updateFaculty(editingFacultyId, {
          name: fName,
          email: fEmail,
          department: fDept,
          title: fTitle,
        })
      : createFaculty({
          employeeId: fEmpId,
          name: fName,
          email: fEmail,
          department: fDept,
          title: fTitle,
        });

    if (!res.ok) {
      setBanner({ ok: false, text: res.error ?? 'Failed to save faculty account.' });
      return;
    }
    setBanner({
      ok: true,
      text: editingFacultyId ? 'Faculty profile updated.' : 'Faculty account provisioned.',
    });
    setFacultyModalOpen(false);
  };

  const openAssignModal = (facId: string) => {
    setAssignFacultyId(facId);
    setASubjectId(activeSubjects[0]?.id ?? '');
    setAClassId(activeClasses[0]?.id ?? '');
    setARoom('Hall 301');
    setASlot('11:30 AM - 01:00 PM');
  };

  const handleCreateAssignment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignFacultyId) return;
    const res = createAssignment({
      periodId: selectedPeriodId,
      facultyId: assignFacultyId,
      subjectId: aSubjectId,
      classId: aClassId,
      room: aRoom,
      timeSlot: aSlot,
    });
    if (!res.ok) {
      setBanner({ ok: false, text: res.error ?? 'Unable to assign subject.' });
      return;
    }
    setBanner({ ok: true, text: 'Subject and class assignment saved.' });
    setAssignFacultyId(null);
  };

  const handleConfirmStatusToggle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusTargetId) return;
    const res = toggleFacultyStatus(statusTargetId, statusReason);
    if (!res.ok) {
      setBanner({ ok: false, text: res.error ?? 'Unable to update status.' });
      return;
    }
    setBanner({ ok: true, text: 'Faculty account status updated and logged.' });
    setStatusTargetId(null);
    setStatusReason('');
  };

  const handlePreviewCsv = () => {
    const existingEmails = new Set(faculty.map((f) => f.email.toLowerCase()));
    const existingIds = new Set(faculty.map((f) => f.employeeId.toUpperCase()));
    setCsvPreview(parseFacultyCsvPreview(csvText, existingEmails, existingIds));
  };

  const handleCommitCsv = () => {
    const existingEmails = new Set(faculty.map((f) => f.email.toLowerCase()));
    const existingIds = new Set(faculty.map((f) => f.employeeId.toUpperCase()));
    const preview = csvPreview ?? parseFacultyCsvPreview(csvText, existingEmails, existingIds);
    const validRows = preview.rows
      .filter((r) => r.parsed)
      .map((r) => r.parsed!);
    const res = importFacultyRows(validRows);
    if (res.ok && res.data) {
      setBanner({
        ok: true,
        text: `Faculty CSV imported: ${res.data.created} created, ${res.data.skipped} skipped.`,
      });
      setImportOpen(false);
      setCsvPreview(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-on-surface tracking-tight">
            Faculty &amp; Subject Assignments
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Provision faculty accounts, manage teaching assignments, and preserve historical attribution.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setCsvPreview(null);
              setImportOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-surface-container-lowest border border-outline-variant text-sm font-medium text-on-surface hover:border-primary hover:text-primary transition-colors whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            <span>Import CSV</span>
          </button>
          <button
            type="button"
            onClick={openAddFaculty}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-on-primary text-sm font-medium hover:bg-primary-container transition-colors whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" />
            <span>Add Faculty</span>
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

      {/* Search & Filters */}
      <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by faculty name, Employee ID, or subject code..."
            className="w-full pl-9 pr-4 py-2 bg-surface border border-outline-variant rounded-lg text-sm text-on-surface focus:outline-none focus:border-primary"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            aria-label="Filter by department"
            className="px-3.5 py-2 bg-surface border border-outline-variant rounded-lg text-sm text-on-surface"
          >
            <option value="All">All Departments</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by account status"
            className="px-3.5 py-2 bg-surface border border-outline-variant rounded-lg text-sm text-on-surface"
          >
            <option value="All">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Deactivated">Deactivated</option>
          </select>
        </div>
      </div>

      {/* Faculty Table */}
      <div className="bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface-container-low border-b border-outline-variant text-xs font-medium text-on-surface-variant">
                <th className="py-3.5 px-5">Faculty Member</th>
                <th className="py-3.5 px-5">Employee ID</th>
                <th className="py-3.5 px-5">Department</th>
                <th className="py-3.5 px-5">Active Assignments</th>
                <th className="py-3.5 px-5">Account Status</th>
                <th className="py-3.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant text-sm">
              {filteredFaculty.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-sm text-on-surface-variant">
                    No faculty records match your filters.
                  </td>
                </tr>
              ) : (
                filteredFaculty.map((f) => {
                  const initials = f.name
                    .split(' ')
                    .filter((part) => !part.endsWith('.'))
                    .slice(0, 2)
                    .map((n) => n[0])
                    .join('')
                    .toUpperCase();
                  const facAssignments = assignments.filter(
                    (a) => a.facultyId === f.id && a.status === 'Active',
                  );

                  return (
                    <tr key={f.id} className="hover:bg-surface-container-low/60 transition-colors">
                      <td className="py-4 px-5">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-lg bg-primary-fixed text-primary flex items-center justify-center text-xs font-bold shrink-0">
                            {initials}
                          </div>
                          <div>
                            <div className="font-semibold text-on-surface">{f.name}</div>
                            <div className="text-xs text-on-surface-variant">{f.email}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-4 px-5 font-mono text-xs font-medium text-on-surface tabular-nums">
                        {f.employeeId}
                      </td>
                      <td className="py-4 px-5 text-on-surface-variant">{f.department}</td>
                      <td className="py-4 px-5">
                        {facAssignments.length === 0 ? (
                          <span className="text-xs text-on-surface-variant">No active assignments</span>
                        ) : (
                          <div className="space-y-1">
                            {facAssignments.map((a) => {
                              const sub = subjects.find((s) => s.id === a.subjectId);
                              const cls = classes.find((c) => c.id === a.classId);
                              return (
                                <div
                                  key={a.id}
                                  className="flex items-center justify-between gap-2 text-xs bg-surface-container-low px-2.5 py-1 rounded-md border border-outline-variant"
                                >
                                  <span className="text-on-surface">
                                    <strong>{sub?.code}</strong> · {cls?.name} ({cls?.division})
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => endAssignment(a.id)}
                                    title="End assignment"
                                    className="text-outline hover:text-error"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </td>
                      <td className="py-4 px-5">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${
                            f.status === 'Active'
                              ? 'bg-tertiary-fixed text-on-tertiary-fixed-variant'
                              : 'bg-error-container text-on-error-container'
                          }`}
                        >
                          {f.status}
                        </span>
                      </td>
                      <td className="py-4 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={f.status !== 'Active'}
                            onClick={() => openAssignModal(f.id)}
                            className="px-2.5 py-1.5 rounded-lg border border-outline-variant text-xs font-medium text-primary hover:bg-primary-fixed disabled:opacity-40"
                          >
                            Assign
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditFaculty(f.id)}
                            className="px-2.5 py-1.5 rounded-lg border border-outline-variant text-xs font-medium text-on-surface-variant hover:text-on-surface"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setStatusTargetId(f.id);
                              setStatusReason('');
                            }}
                            className={`px-2.5 py-1.5 rounded-lg border border-outline-variant text-xs font-medium ${
                              f.status === 'Active'
                                ? 'text-error hover:bg-error-container'
                                : 'text-on-tertiary-fixed-variant hover:bg-tertiary-fixed'
                            }`}
                          >
                            {f.status === 'Active' ? 'Deactivate' : 'Reactivate'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="px-5 py-3 bg-surface-container-low border-t border-outline-variant text-xs text-on-surface-variant tabular-nums">
          Showing {filteredFaculty.length} of {faculty.length} faculty members
        </div>
      </div>

      {/* Add/Edit Faculty Modal */}
      {facultyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/40 p-4">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl w-full max-w-md p-6 space-y-4 shadow-lg">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-on-surface">
                {editingFacultyId ? 'Edit Faculty Profile' : 'Provision Faculty Account'}
              </h2>
              <button type="button" onClick={() => setFacultyModalOpen(false)}>
                <X className="w-5 h-5 text-on-surface-variant" />
              </button>
            </div>
            <form onSubmit={handleSaveFaculty} noValidate className="space-y-4">
              {!editingFacultyId && (
                <div>
                  <label className="block text-xs font-medium text-on-surface-variant mb-1">Employee ID</label>
                  <input
                    type="text"
                    value={fEmpId}
                    onChange={(e) => setFEmpId(e.target.value)}
                    placeholder="e.g. EMP-1250"
                    className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">Full Name</label>
                <input
                  type="text"
                  value={fName}
                  onChange={(e) => setFName(e.target.value)}
                  placeholder="e.g. Dr. Ananya Rao"
                  className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">Institutional Email</label>
                <input
                  type="text"
                  value={fEmail}
                  onChange={(e) => setFEmail(e.target.value)}
                  placeholder="name@college.edu"
                  className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-on-surface-variant mb-1">Department</label>
                  <input
                    type="text"
                    value={fDept}
                    onChange={(e) => setFDept(e.target.value)}
                    className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-on-surface-variant mb-1">Title</label>
                  <input
                    type="text"
                    value={fTitle}
                    onChange={(e) => setFTitle(e.target.value)}
                    className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setFacultyModalOpen(false)}
                  className="px-4 py-2 border border-outline-variant rounded-lg text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-primary text-on-primary rounded-lg text-sm font-medium hover:bg-primary-container"
                >
                  Save Faculty
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Assign Subject Modal */}
      {assignFacultyId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/40 p-4">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl w-full max-w-md p-6 space-y-4 shadow-lg">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Plus className="w-5 h-5 text-primary" />
                <h2 className="font-display text-lg font-semibold text-on-surface">
                  Assign Subject &amp; Class
                </h2>
              </div>
              <button type="button" onClick={() => setAssignFacultyId(null)}>
                <X className="w-5 h-5 text-on-surface-variant" />
              </button>
            </div>
            <p className="text-xs text-on-surface-variant">
              Faculty: <strong>{faculty.find((f) => f.id === assignFacultyId)?.name}</strong> · Only active subjects and classes are available.
            </p>
            <form onSubmit={handleCreateAssignment} noValidate className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">Active Subject</label>
                <select
                  value={aSubjectId}
                  onChange={(e) => setASubjectId(e.target.value)}
                  className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                >
                  {activeSubjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">Active Class &amp; Division</label>
                <select
                  value={aClassId}
                  onChange={(e) => setAClassId(e.target.value)}
                  className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                >
                  {activeClasses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} - {c.division}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-on-surface-variant mb-1">Room / Hall</label>
                  <input
                    type="text"
                    value={aRoom}
                    onChange={(e) => setARoom(e.target.value)}
                    className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-on-surface-variant mb-1">Time Slot</label>
                  <input
                    type="text"
                    value={aSlot}
                    onChange={(e) => setASlot(e.target.value)}
                    className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAssignFacultyId(null)}
                  className="px-4 py-2 border border-outline-variant rounded-lg text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-primary text-on-primary rounded-lg text-sm font-medium hover:bg-primary-container"
                >
                  Save Assignment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Deactivate / Reactivate Modal */}
      {statusTargetId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/40 p-4">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl w-full max-w-md p-6 space-y-4 shadow-lg">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-on-surface">
                Confirm Account Status Change
              </h2>
              <button type="button" onClick={() => setStatusTargetId(null)}>
                <X className="w-5 h-5 text-on-surface-variant" />
              </button>
            </div>
            <p className="text-xs text-on-surface-variant">
              Deactivated faculty cannot sign in or record new sessions. Historical attendance remains attributed and auditable.
            </p>
            <form onSubmit={handleConfirmStatusToggle} noValidate className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">
                  Reason
                </label>
                <input
                  type="text"
                  value={statusReason}
                  onChange={(e) => setStatusReason(e.target.value)}
                  placeholder="e.g. Sabbatical leave / Contract completed"
                  className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setStatusTargetId(null)}
                  className="px-4 py-2 border border-outline-variant rounded-lg text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-primary text-on-primary rounded-lg text-sm font-medium hover:bg-primary-container"
                >
                  Confirm &amp; Audit
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Faculty CSV Import Modal (FR-FAC-04) */}
      {importOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/40 p-4">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl w-full max-w-2xl p-6 space-y-4 shadow-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-on-surface">
                Bulk Import Faculty CSV
              </h2>
              <button type="button" onClick={() => setImportOpen(false)}>
                <X className="w-5 h-5 text-on-surface-variant" />
              </button>
            </div>
            <p className="text-xs text-on-surface-variant">
              Required headers: <code>Employee ID, Name, Email, Department</code> (optional: <code>Title</code>). Preview identifies row-level errors and duplicates before commit.
            </p>
            <textarea
              rows={5}
              value={csvText}
              onChange={(e) => {
                setCsvText(e.target.value);
                setCsvPreview(null);
              }}
              className="w-full px-3 py-2 border border-outline-variant rounded-lg font-mono text-xs bg-surface-container-low"
            />
            <div className="flex justify-between items-center">
              <button
                type="button"
                onClick={handlePreviewCsv}
                className="px-4 py-2 border border-primary text-primary rounded-lg text-xs font-medium hover:bg-primary-fixed"
              >
                Validate &amp; Preview Rows
              </button>
              {csvPreview && (
                <span className="text-xs text-on-surface-variant tabular-nums">
                  Valid: <strong>{csvPreview.validCount}</strong> · Duplicates:{' '}
                  <strong>{csvPreview.duplicateCount}</strong> · Errors:{' '}
                  <strong className="text-error">{csvPreview.errorCount}</strong>
                </span>
              )}
            </div>

            {csvPreview && !csvPreview.headersValid && (
              <div className="p-3 rounded-lg bg-error-container text-on-error-container text-xs">
                Missing required headers: {csvPreview.missingHeaders.join(', ')}
              </div>
            )}

            {csvPreview && csvPreview.headersValid && (
              <div className="border border-outline-variant rounded-lg overflow-hidden max-h-48 overflow-y-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-surface-container-low border-b border-outline-variant">
                      <th className="py-2 px-3">Row</th>
                      <th className="py-2 px-3">Employee ID</th>
                      <th className="py-2 px-3">Name</th>
                      <th className="py-2 px-3">Validation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant">
                    {csvPreview.rows.map((r) => (
                      <tr key={r.rowNumber}>
                        <td className="py-2 px-3 tabular-nums">{r.rowNumber}</td>
                        <td className="py-2 px-3 font-mono">{r.parsed?.employeeId ?? r.raw[0]}</td>
                        <td className="py-2 px-3">{r.parsed?.name ?? r.raw[1]}</td>
                        <td
                          className={`py-2 px-3 ${
                            r.status === 'valid'
                              ? 'text-on-tertiary-fixed-variant'
                              : r.status === 'duplicate'
                                ? 'text-on-warning-container'
                                : 'text-error'
                          }`}
                        >
                          {r.message}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="px-4 py-2 border border-outline-variant rounded-lg text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCommitCsv}
                className="px-4 py-2 bg-primary text-on-primary rounded-lg text-sm font-medium hover:bg-primary-container"
              >
                Import Rows
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
