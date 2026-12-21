import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  CheckCircle2,
  Edit3,
  Plus,
  Search,
  Upload,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { useAttendance } from '../store/AttendanceContext';
import type { CsvImportPreview, StudentStatus } from '../types/attendance';
import { parseStudentCsvPreview, type StudentCsvCandidate } from '../utils/attendanceMath';

const SAMPLE_STUDENT_CSV = `Roll No,Name,Email,Status
CS2026011,Riya Deshpande,riya.deshpande@university.edu,Active
CS2026012,Siddharth Verma,siddharth.verma@university.edu,Active
CS2026001,Aarav Sharma,aarav.sharma@university.edu,Active`;

export function StudentRosterPage() {
  const {
    periods,
    selectedPeriodId,
    setSelectedPeriodId,
    classes,
    students,
    createStudent,
    updateStudent,
    importStudentRows,
  } = useAttendance();

  const periodClasses = useMemo(
    () => classes.filter((c) => c.periodId === selectedPeriodId),
    [classes, selectedPeriodId],
  );

  const [selectedClassId, setSelectedClassId] = useState<string>(
    periodClasses[0]?.id ?? 'cls-cse-3a',
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);

  // Add/Edit Student modal
  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [sRoll, setSRoll] = useState('');
  const [sName, setSName] = useState('');
  const [sEmail, setSEmail] = useState('');
  const [sStatus, setSStatus] = useState<StudentStatus>('Active');

  // Transfer/Status modal
  const [transferStudentId, setTransferStudentId] = useState<string | null>(null);
  const [transferClassId, setTransferClassId] = useState('');
  const [transferStatus, setTransferStatus] = useState<StudentStatus>('Transferred');
  const [transferReason, setTransferReason] = useState('');

  // Bulk CSV Import modal
  const [importOpen, setImportOpen] = useState(false);
  const [csvText, setCsvText] = useState(SAMPLE_STUDENT_CSV);
  const [duplicatePolicy, setDuplicatePolicy] = useState<'skip' | 'update'>('skip');
  const [csvPreview, setCsvPreview] = useState<CsvImportPreview<StudentCsvCandidate> | null>(null);

  const activeClassId = periodClasses.some((c) => c.id === selectedClassId)
    ? selectedClassId
    : periodClasses[0]?.id ?? '';

  const currentClass = classes.find((c) => c.id === activeClassId);

  const classStudents = useMemo(
    () => students.filter((s) => s.periodId === selectedPeriodId && s.classId === activeClassId),
    [students, selectedPeriodId, activeClassId],
  );

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return classStudents;
    return classStudents.filter(
      (s) =>
        s.rollNo.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q),
    );
  }, [classStudents, searchQuery]);

  const counts = useMemo(() => {
    return {
      total: classStudents.length,
      active: classStudents.filter((s) => s.status === 'Active').length,
      transferred: classStudents.filter((s) => s.status === 'Transferred').length,
      inactive: classStudents.filter((s) => s.status === 'Inactive').length,
    };
  }, [classStudents]);

  const openAddStudent = () => {
    setEditingStudentId(null);
    setSRoll('');
    setSName('');
    setSEmail('');
    setSStatus('Active');
    setStudentModalOpen(true);
  };

  const openEditStudent = (id: string) => {
    const stu = students.find((s) => s.id === id);
    if (!stu) return;
    setEditingStudentId(id);
    setSRoll(stu.rollNo);
    setSName(stu.name);
    setSEmail(stu.email);
    setSStatus(stu.status);
    setStudentModalOpen(true);
  };

  const handleSaveStudent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClassId) return;
    const res = editingStudentId
      ? updateStudent(editingStudentId, {
          name: sName,
          email: sEmail,
          status: sStatus,
        })
      : createStudent({
          rollNo: sRoll,
          name: sName,
          email: sEmail,
          classId: activeClassId,
          periodId: selectedPeriodId,
          status: sStatus,
          statusNote: 'Added via roster management',
        });

    if (!res.ok) {
      setBanner({ ok: false, text: res.error ?? 'Failed to save student record.' });
      return;
    }
    setBanner({
      ok: true,
      text: editingStudentId ? 'Student record updated.' : 'Student added to active roster.',
    });
    setStudentModalOpen(false);
  };

  const openTransferModal = (id: string) => {
    const stu = students.find((s) => s.id === id);
    if (!stu) return;
    setTransferStudentId(id);
    setTransferClassId(stu.classId);
    setTransferStatus(stu.status === 'Active' ? 'Transferred' : 'Active');
    setTransferReason('');
  };

  const handleConfirmTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferStudentId) return;
    const res = updateStudent(
      transferStudentId,
      {
        classId: transferClassId,
        status: transferStatus,
        statusNote: transferReason.trim() || `Status updated to ${transferStatus}`,
      },
      transferReason.trim() || `Student status updated to ${transferStatus}`,
    );
    if (res.ok) {
      setBanner({
        ok: true,
        text: 'Student status/transfer updated. Future rosters reflect this change while historical sessions remain intact.',
      });
      setTransferStudentId(null);
    }
  };

  const handlePreviewCsv = () => {
    const existingRolls = new Set(
      students
        .filter((s) => s.periodId === selectedPeriodId)
        .map((s) => s.rollNo.toUpperCase()),
    );
    setCsvPreview(parseStudentCsvPreview(csvText, existingRolls));
  };

  const handleCommitCsv = () => {
    if (!activeClassId) return;
    const existingRolls = new Set(
      students
        .filter((s) => s.periodId === selectedPeriodId)
        .map((s) => s.rollNo.toUpperCase()),
    );
    const preview = csvPreview ?? parseStudentCsvPreview(csvText, existingRolls);
    const candidates = preview.rows
      .filter((r) => r.parsed)
      .map((r) => r.parsed!);

    const res = importStudentRows(activeClassId, selectedPeriodId, candidates, duplicatePolicy);
    if (res.ok && res.data) {
      setBanner({
        ok: true,
        text: `Import complete: ${res.data.created} created, ${res.data.updated} updated, ${res.data.skipped} skipped.`,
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
            Student Roster Management
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Maintain class enrollments, handle transfers, and validate CSV roster imports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setCsvPreview(null);
              setImportOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 bg-surface-container-lowest border border-outline-variant text-on-surface text-sm font-medium rounded-lg hover:border-primary hover:text-primary transition-colors whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            <span>Bulk Import CSV</span>
          </button>
          <button
            type="button"
            disabled={!activeClassId}
            onClick={openAddStudent}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary text-on-primary text-sm font-medium rounded-lg hover:bg-primary-container transition-colors disabled:opacity-40 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Student</span>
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

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-on-surface-variant">Total in Class</div>
            <div className="font-display text-2xl font-bold text-on-surface mt-1 tabular-nums">
              {counts.total}
            </div>
          </div>
          <div className="w-10 h-10 rounded-lg bg-primary-fixed flex items-center justify-center text-primary">
            <Users className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-on-surface-variant">Active Students</div>
            <div className="font-display text-2xl font-bold text-on-tertiary-fixed-variant mt-1 tabular-nums">
              {counts.active}
            </div>
          </div>
          <div className="w-10 h-10 rounded-lg bg-tertiary-fixed flex items-center justify-center text-on-tertiary-fixed-variant">
            <UserCheck className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-on-surface-variant">Transferred</div>
            <div className="font-display text-2xl font-bold text-secondary mt-1 tabular-nums">
              {counts.transferred}
            </div>
          </div>
          <div className="w-10 h-10 rounded-lg bg-secondary-fixed flex items-center justify-center text-on-secondary-fixed-variant">
            <ArrowLeftRight className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-on-surface-variant">Inactive</div>
            <div className="font-display text-2xl font-bold text-error mt-1 tabular-nums">
              {counts.inactive}
            </div>
          </div>
          <div className="w-10 h-10 rounded-lg bg-error-container flex items-center justify-center text-on-error-container">
            <UserX className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-3">
            <label htmlFor="roster-period" className="block text-xs font-medium text-on-surface-variant mb-1.5">
              Academic Period
            </label>
            <select
              id="roster-period"
              value={selectedPeriodId}
              onChange={(e) => setSelectedPeriodId(e.target.value)}
              className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg text-sm"
            >
              {periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-4">
            <label htmlFor="roster-class" className="block text-xs font-medium text-on-surface-variant mb-1.5">
              Class / Division
            </label>
            <select
              id="roster-class"
              value={activeClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg text-sm"
            >
              {periodClasses.length === 0 ? (
                <option value="">No classes configured for period</option>
              ) : (
                periodClasses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} - {c.division}
                  </option>
                ))
              )}
            </select>
          </div>
          <div className="md:col-span-5">
            <label htmlFor="roster-search" className="block text-xs font-medium text-on-surface-variant mb-1.5">
              Search by Roll No or Name
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="roster-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="e.g. CS2026001 or Aarav Sharma..."
                className="w-full pl-9 pr-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg text-sm"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Roster Data Table */}
      <section className="bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-outline-variant flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-surface-container-low">
          <div className="flex items-center gap-2 text-sm">
            <span className="font-display font-semibold text-on-surface">Enrolled Students</span>
            <span className="text-on-surface-variant">·</span>
            <span className="text-xs text-on-surface-variant tabular-nums">
              {filteredStudents.length} record{filteredStudents.length === 1 ? '' : 's'}
            </span>
          </div>
          {currentClass && (
            <div className="text-xs text-on-surface-variant">
              Division: <strong className="text-on-surface">{currentClass.name} - {currentClass.division}</strong>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-outline-variant bg-surface-container-low text-xs font-medium text-on-surface-variant">
                <th className="py-3 px-5">Roll No</th>
                <th className="py-3 px-5">Student Name</th>
                <th className="py-3 px-5">Email</th>
                <th className="py-3 px-5">Status</th>
                <th className="py-3 px-5">Effective Date</th>
                <th className="py-3 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant text-sm">
              {filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center space-y-2">
                    <p className="font-medium text-on-surface">No students in this view</p>
                    <p className="text-xs text-on-surface-variant">
                      Add students manually or import a validated CSV roster for this division.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredStudents.map((stu) => (
                  <tr key={stu.id} className="hover:bg-surface-container-low/60 transition-colors">
                    <td className="py-3.5 px-5 font-mono text-xs font-semibold text-primary tabular-nums whitespace-nowrap">
                      {stu.rollNo}
                    </td>
                    <td className="py-3.5 px-5 font-medium text-on-surface whitespace-nowrap">
                      {stu.name}
                    </td>
                    <td className="py-3.5 px-5 text-on-surface-variant whitespace-nowrap">
                      {stu.email}
                    </td>
                    <td className="py-3.5 px-5 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${
                          stu.status === 'Active'
                            ? 'bg-tertiary-fixed text-on-tertiary-fixed-variant'
                            : stu.status === 'Transferred'
                              ? 'bg-secondary-fixed text-on-secondary-fixed-variant'
                              : 'bg-error-container text-on-error-container'
                        }`}
                      >
                        {stu.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-5 text-xs text-on-surface-variant tabular-nums whitespace-nowrap">
                      {stu.effectiveDate}
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => openEditStudent(stu.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 border border-outline-variant rounded-lg text-xs font-medium text-on-surface-variant hover:text-primary hover:border-primary"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openTransferModal(stu.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 border border-outline-variant rounded-lg text-xs font-medium text-on-surface-variant hover:text-primary hover:border-primary"
                      >
                        <ArrowLeftRight className="w-3.5 h-3.5" />
                        <span>Transfer / Status</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Add/Edit Student Modal */}
      {studentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/40 p-4">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl w-full max-w-md p-6 space-y-4 shadow-lg">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-on-surface">
                {editingStudentId ? 'Edit Student Record' : 'Add New Student'}
              </h2>
              <button type="button" onClick={() => setStudentModalOpen(false)}>
                <X className="w-5 h-5 text-on-surface-variant" />
              </button>
            </div>
            <form onSubmit={handleSaveStudent} noValidate className="space-y-4">
              {!editingStudentId && (
                <div>
                  <label className="block text-xs font-medium text-on-surface-variant mb-1">Roll No</label>
                  <input
                    type="text"
                    value={sRoll}
                    onChange={(e) => setSRoll(e.target.value)}
                    placeholder="e.g. CS2026015"
                    className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">Full Name</label>
                <input
                  type="text"
                  value={sName}
                  onChange={(e) => setSName(e.target.value)}
                  placeholder="e.g. Priya Deshmukh"
                  className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">Institutional Email</label>
                <input
                  type="text"
                  value={sEmail}
                  onChange={(e) => setSEmail(e.target.value)}
                  placeholder="priya.deshmukh@university.edu"
                  className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">Status</label>
                <select
                  value={sStatus}
                  onChange={(e) => setSStatus(e.target.value as StudentStatus)}
                  className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                >
                  <option value="Active">Active</option>
                  <option value="Transferred">Transferred</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setStudentModalOpen(false)}
                  className="px-4 py-2 border border-outline-variant rounded-lg text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-primary text-on-primary rounded-lg text-sm font-medium hover:bg-primary-container"
                >
                  Save Student
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Transfer / Deactivate Modal */}
      {transferStudentId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/40 p-4">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl w-full max-w-md p-6 space-y-4 shadow-lg">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-on-surface">
                Transfer or Deactivate Student
              </h2>
              <button type="button" onClick={() => setTransferStudentId(null)}>
                <X className="w-5 h-5 text-on-surface-variant" />
              </button>
            </div>
            <p className="text-xs text-on-surface-variant">
              Students marked Transferred or Inactive are excluded from future eligible rosters while preserving all historical attendance records.
            </p>
            <form onSubmit={handleConfirmTransfer} noValidate className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">Target Status</label>
                <select
                  value={transferStatus}
                  onChange={(e) => setTransferStatus(e.target.value as StudentStatus)}
                  className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                >
                  <option value="Active">Active</option>
                  <option value="Transferred">Transferred</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
              {transferStatus === 'Active' && (
                <div>
                  <label className="block text-xs font-medium text-on-surface-variant mb-1">Class / Division</label>
                  <select
                    value={transferClassId}
                    onChange={(e) => setTransferClassId(e.target.value)}
                    className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                  >
                    {periodClasses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} - {c.division}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-on-surface-variant mb-1">Effective Reason / Note</label>
                <input
                  type="text"
                  value={transferReason}
                  onChange={(e) => setTransferReason(e.target.value)}
                  placeholder="e.g. Approved division transfer / Leave of absence"
                  className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTransferStudentId(null)}
                  className="px-4 py-2 border border-outline-variant rounded-lg text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-primary text-on-primary rounded-lg text-sm font-medium hover:bg-primary-container"
                >
                  Confirm Update
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk CSV Import Modal (FR-STU-04) */}
      {importOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/40 p-4">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl w-full max-w-2xl p-6 space-y-4 shadow-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-on-surface">
                Bulk Import Student Roster CSV
              </h2>
              <button type="button" onClick={() => setImportOpen(false)}>
                <X className="w-5 h-5 text-on-surface-variant" />
              </button>
            </div>
            <p className="text-xs text-on-surface-variant">
              Target Class: <strong>{currentClass?.name} - {currentClass?.division}</strong> · Required headers: <code>Roll No, Name, Email</code> (optional: <code>Status</code>).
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
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={handlePreviewCsv}
                className="px-4 py-2 border border-primary text-primary rounded-lg text-xs font-medium hover:bg-primary-fixed"
              >
                Validate &amp; Preview CSV
              </button>
              <div className="flex items-center gap-2 text-xs">
                <label htmlFor="dup-policy" className="text-on-surface-variant">Duplicate Roll No Policy:</label>
                <select
                  id="dup-policy"
                  value={duplicatePolicy}
                  onChange={(e) => setDuplicatePolicy(e.target.value as 'skip' | 'update')}
                  className="px-2.5 py-1.5 border border-outline-variant rounded-lg bg-surface-container-lowest"
                >
                  <option value="skip">Skip existing records</option>
                  <option value="update">Update existing records</option>
                </select>
              </div>
            </div>

            {csvPreview && !csvPreview.headersValid && (
              <div className="p-3 rounded-lg bg-error-container text-on-error-container text-xs">
                Invalid CSV headers. Missing: {csvPreview.missingHeaders.join(', ')}
              </div>
            )}

            {csvPreview && csvPreview.headersValid && (
              <div className="space-y-2">
                <div className="text-xs text-on-surface-variant tabular-nums">
                  Preview Summary — Valid: <strong>{csvPreview.validCount}</strong> · Duplicates:{' '}
                  <strong>{csvPreview.duplicateCount}</strong> · Errors:{' '}
                  <strong className="text-error">{csvPreview.errorCount}</strong>
                </div>
                <div className="border border-outline-variant rounded-lg overflow-hidden max-h-48 overflow-y-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-surface-container-low border-b border-outline-variant">
                        <th className="py-2 px-3">Row</th>
                        <th className="py-2 px-3">Roll No</th>
                        <th className="py-2 px-3">Name</th>
                        <th className="py-2 px-3">Validation</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant">
                      {csvPreview.rows.map((r) => (
                        <tr key={r.rowNumber}>
                          <td className="py-2 px-3 tabular-nums">{r.rowNumber}</td>
                          <td className="py-2 px-3 font-mono">{r.parsed?.rollNo ?? r.raw[0]}</td>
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
                Confirm Import
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
