import React, { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Edit3, History, Trash2, X } from 'lucide-react';
import { useAttendance } from '../store/AttendanceContext';
import type { AttendanceOutcome } from '../types/attendance';
import { calculateAttendancePercentage, formatLocalDateTime, formatUtcTimestamp } from '../utils/attendanceMath';

export function SessionDetailModal() {
  const {
    currentUser,
    sessions,
    auditEvents,
    selectedSessionForDetailId,
    setSelectedSessionForDetailId,
    correctAttendanceOutcome,
    deleteLectureSession,
  } = useAttendance();

  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [targetOutcome, setTargetOutcome] = useState<AttendanceOutcome>('Present');
  const [reason, setReason] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleteReason, setDeleteReason] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

  const session = useMemo(
    () => sessions.find((s) => s.id === selectedSessionForDetailId) ?? null,
    [sessions, selectedSessionForDetailId],
  );

  const sessionAudits = useMemo(
    () =>
      session
        ? auditEvents.filter((e) => e.targetId === session.id)
        : [],
    [auditEvents, session],
  );

  if (!session || !currentUser) return null;

  const canCorrect =
    currentUser.role === 'admin' ||
    (currentUser.role === 'faculty' && currentUser.facultyId === session.facultyId);

  const presentCount = session.rosterSnapshot.filter((r) => r.outcome === 'Present').length;
  const totalCount = session.rosterSnapshot.length;
  const calc = calculateAttendancePercentage(presentCount, totalCount);

  const startCorrection = (studentId: string, currentOutcome: AttendanceOutcome) => {
    setEditingStudentId(studentId);
    setTargetOutcome(currentOutcome === 'Present' ? 'Absent' : 'Present');
    setReason('');
    setFeedback(null);
  };

  const submitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudentId || isSaving) return;
    setIsSaving(true);
    try {
      const res = await correctAttendanceOutcome({
        sessionId: session.id,
        studentId: editingStudentId,
        newOutcome: targetOutcome,
        reason,
      });
      if (!res.ok) {
        setFeedback({ ok: false, text: res.error ?? 'Could not save correction.' });
        return;
      }
      setFeedback({
        ok: true,
        text: 'Attendance updated and appended to the institutional audit ledger.',
      });
      setEditingStudentId(null);
      setReason('');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteLecture = async () => {
    if (isDeleting) return;
    setIsDeleting(true);
    setFeedback(null);
    try {
      const res = await deleteLectureSession(session.id, deleteReason.trim() || undefined);
      if (!res.ok) {
        setFeedback({ ok: false, text: res.error ?? 'Could not delete lecture session.' });
      }
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/40 p-4">
      <div className="bg-surface-container-lowest border border-outline-variant rounded-xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-lg overflow-hidden">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-outline-variant bg-surface-container-low flex items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-on-surface-variant">
              <span className="font-mono font-medium text-primary">{session.subjectCode}</span>
              <span aria-hidden="true">·</span>
              <span>{session.className}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{session.date}</span>
              <span aria-hidden="true">·</span>
              <span>{session.timeSlot}</span>
            </div>
            <h2 className="font-display text-lg font-bold text-on-surface mt-0.5">
              {session.subjectName} — Lecture Session Detail
            </h2>
            <p className="text-xs text-on-surface-variant mt-0.5">
              Recorded by {session.facultyName} · Room: {session.room} · Status: {session.status}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {canCorrect && !confirmDeleteOpen && (
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteOpen(true);
                  setDeleteReason('');
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-outline-variant bg-surface-container-lowest text-xs font-medium text-error hover:bg-error-container transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete / Cancel Lecture</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSelectedSessionForDetailId(null);
                setEditingStudentId(null);
                setConfirmDeleteOpen(false);
                setFeedback(null);
              }}
              aria-label="Close session detail"
              className="text-on-surface-variant hover:text-on-surface p-1"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Summary Strip */}
        <div className="px-6 py-3 bg-surface-container-lowest border-b border-outline-variant flex flex-wrap items-center justify-between gap-4 text-sm">
          <div className="flex flex-wrap items-center gap-6 tabular-nums">
            <span>
              Present: <strong className="text-on-tertiary-fixed-variant">{presentCount}</strong>
            </span>
            <span>
              Absent: <strong className="text-error">{totalCount - presentCount}</strong>
            </span>
            <span>
              Eligible Roster: <strong className="text-on-surface">{totalCount}</strong>
            </span>
            <span>
              Session Rate: <strong className="text-primary">{calc.formattedPercentage}</strong>
            </span>
          </div>
          <div className="text-xs text-on-surface-variant tabular-nums">
            Committed: {formatLocalDateTime(session.submittedAt)}
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {feedback && (
            <div
              className={`p-3 rounded-lg text-xs flex items-center gap-2 ${
                feedback.ok
                  ? 'bg-tertiary-fixed text-on-tertiary-fixed-variant'
                  : 'bg-error-container text-on-error-container'
              }`}
            >
              {feedback.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {confirmDeleteOpen && (
            <div className="p-4 rounded-xl bg-error-container/60 border border-outline-variant space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-on-error-container">
                  Delete / Cancel Lecture Session?
                </h3>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOpen(false)}
                  className="text-xs font-medium text-on-surface-variant hover:text-on-surface"
                >
                  Keep Lecture
                </button>
              </div>
              <p className="text-xs text-on-surface-variant">
                Removing this lecture permanently deletes its attendance records and automatically
                recalculates student attendance percentages and marks.
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                  placeholder="Optional reason (e.g., Holiday declared / Lecture cancelled)"
                  className="flex-1 px-3 py-1.5 rounded-lg border border-outline-variant bg-surface-container-lowest text-xs"
                />
                <button
                  type="button"
                  onClick={() => void handleDeleteLecture()}
                  disabled={isDeleting}
                  className="px-4 py-1.5 rounded-lg bg-error text-on-error text-xs font-semibold hover:opacity-90 disabled:opacity-60"
                >
                  {isDeleting ? 'Deleting...' : 'Confirm Delete & Recalculate'}
                </button>
              </div>
            </div>
          )}

          {/* Correction Form Drawer */}
          {editingStudentId && (
            <form
              onSubmit={submitCorrection}
              noValidate
              className="p-4 rounded-xl bg-surface-container-low border border-outline-variant space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-on-surface">
                  Authorized Attendance Correction —{' '}
                  {session.rosterSnapshot.find((r) => r.studentId === editingStudentId)?.studentName}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingStudentId(null)}
                  className="text-xs text-on-surface-variant hover:text-on-surface"
                >
                  Cancel
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
                <div>
                  <label className="block text-xs font-medium text-on-surface-variant mb-1">
                    Corrected Status
                  </label>
                  <div className="inline-flex bg-surface-container-lowest p-1 rounded-lg border border-outline-variant">
                    <button
                      type="button"
                      onClick={() => setTargetOutcome('Present')}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                        targetOutcome === 'Present'
                          ? 'bg-primary text-on-primary'
                          : 'text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      Present
                    </button>
                    <button
                      type="button"
                      onClick={() => setTargetOutcome('Absent')}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                        targetOutcome === 'Absent'
                          ? 'bg-error text-on-error'
                          : 'text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      Absent
                    </button>
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="correction-reason" className="block text-xs font-medium text-on-surface-variant mb-1">
                    Correction Reason
                  </label>
                  <input
                    id="correction-reason"
                    type="text"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="e.g. Medical leave certificate verified / Roll call error"
                    className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg text-sm focus:outline-none focus:border-primary"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-2 bg-primary text-on-primary rounded-lg text-xs font-medium hover:bg-primary-container disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isSaving ? 'Saving...' : 'Confirm Correction & Log Audit'}
                </button>
              </div>
            </form>
          )}

          {/* Saved Roster Table */}
          <div className="border border-outline-variant rounded-xl overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-container-low border-b border-outline-variant text-xs font-medium text-on-surface-variant">
                  <th className="py-2.5 px-4">Roll No</th>
                  <th className="py-2.5 px-4">Student Name</th>
                  <th className="py-2.5 px-4">Recorded Outcome</th>
                  {canCorrect && <th className="py-2.5 px-4 text-right">Correction</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant text-sm">
                {session.rosterSnapshot.map((row) => (
                  <tr key={row.studentId} className="hover:bg-surface-container-low/60">
                    <td className="py-2.5 px-4 font-mono text-xs font-medium text-primary tabular-nums">
                      {row.rollNo}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-on-surface">{row.studentName}</td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${
                          row.outcome === 'Present'
                            ? 'bg-tertiary-fixed text-on-tertiary-fixed-variant'
                            : 'bg-error-container text-on-error-container'
                        }`}
                      >
                        {row.outcome}
                      </span>
                    </td>
                    {canCorrect && (
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => startCorrection(row.studentId, row.outcome)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-outline-variant rounded-md text-xs font-medium text-on-surface-variant hover:text-primary hover:border-primary"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Correct</span>
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Session Audit Trail */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-on-surface">
              <History className="w-4 h-4 text-primary" />
              <span>Session Change History</span>
            </div>
            {sessionAudits.length === 0 ? (
              <p className="text-xs text-on-surface-variant">
                No post-submission corrections have been recorded for this lecture session.
              </p>
            ) : (
              <div className="space-y-2">
                {sessionAudits.map((evt) => (
                  <div
                    key={evt.id}
                    className="p-3 rounded-lg bg-surface-container-low border border-outline-variant text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="space-y-0.5">
                      <p className="font-medium text-on-surface">
                        {evt.action}: {evt.targetEntity} ({evt.beforeSummary} → {evt.afterSummary})
                      </p>
                      <p className="text-on-surface-variant">
                        Reason: {evt.reason} · Actor: {evt.actorName}
                      </p>
                    </div>
                    <span className="font-mono text-[11px] text-on-surface-variant tabular-nums shrink-0">
                      {formatUtcTimestamp(evt.timestamp)} UTC
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
