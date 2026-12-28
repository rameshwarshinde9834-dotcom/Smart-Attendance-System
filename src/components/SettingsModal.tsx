import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, RotateCcw, Settings, ShieldAlert, Upload, X } from 'lucide-react';
import { useAttendance } from '../store/AttendanceContext';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}

export function SettingsModal({ open, onClose }: SettingsModalProps) {
  const {
    currentUser,
    institution,
    updateInstitutionConfig,
    exportBackupJson,
    restoreBackupJson,
    refreshWorkspaceData,
    expireSessionNow,
  } = useAttendance();

  const [threshold, setThreshold] = useState(institution.attendanceThresholdPercent);
  const [timeoutMins, setTimeoutMins] = useState(institution.inactivityTimeoutMinutes);
  const [creditTracking, setCreditTracking] = useState(institution.creditTrackingEnabled);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setThreshold(institution.attendanceThresholdPercent);
      setTimeoutMins(institution.inactivityTimeoutMinutes);
      setCreditTracking(institution.creditTrackingEnabled);
      setSavedMsg(null);
      setErrorMsg(null);
    }
  }, [
    open,
    institution.attendanceThresholdPercent,
    institution.inactivityTimeoutMinutes,
    institution.creditTrackingEnabled,
  ]);

  if (!open || !currentUser) return null;

  const isAdmin = currentUser.role === 'admin';

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || isSaving) return;
    setSavedMsg(null);
    setErrorMsg(null);
    setIsSaving(true);
    try {
      const res = await updateInstitutionConfig({
        attendanceThresholdPercent: Number(threshold),
        inactivityTimeoutMinutes: Number(timeoutMins),
        creditTrackingEnabled: creditTracking,
      });
      if (res.ok) {
        setSavedMsg('Institutional policy settings saved and recorded in the audit log.');
      } else {
        setErrorMsg(res.error ?? 'Unable to save policy settings.');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleDownloadBackup = async () => {
    if (isSaving) return;
    setErrorMsg(null);
    setSavedMsg(null);
    setIsSaving(true);
    try {
      const res = await exportBackupJson();
      if (!res.ok || !res.data) {
        setErrorMsg(res.error ?? 'Unable to export backup.');
        return;
      }
      const blob = new Blob([res.data], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `attendance-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setSavedMsg('Institutional backup exported and recorded in the audit log.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !isAdmin || isSaving) return;
    setErrorMsg(null);
    setSavedMsg(null);
    setIsSaving(true);
    try {
      const text = await file.text();
      const res = await restoreBackupJson(text);
      if (!res.ok || !res.data) {
        setErrorMsg(res.error ?? 'Unable to restore backup file.');
        return;
      }
      setSavedMsg(
        `Backup restored cleanly (${res.data.students ?? 0} students, ${res.data.sessions ?? 0} sessions, ${res.data.subjects ?? 0} subjects).`,
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/40 p-4">
      <div className="bg-surface-container-lowest border border-outline-variant rounded-xl w-full max-w-lg p-6 space-y-5 shadow-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-primary-fixed text-primary flex items-center justify-center">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold text-on-surface">
                {isAdmin ? 'Institution & Policy Settings' : 'Account & Session Preferences'}
              </h2>
              <p className="text-xs text-on-surface-variant">
                {institution.campus} · {institution.timezone}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings modal"
            className="text-on-surface-variant hover:text-on-surface"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {isAdmin ? (
          <form onSubmit={handleSave} noValidate className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="cfg-threshold" className="block text-xs font-medium text-on-surface-variant mb-1">
                  Display Threshold (%)
                </label>
                <input
                  id="cfg-threshold"
                  type="number"
                  value={threshold}
                  onChange={(e) => setThreshold(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm tabular-nums focus:outline-none focus:border-primary"
                />
                <p className="text-[11px] text-on-surface-variant mt-1">
                  Advisory highlight only; never triggers automatic punitive action.
                </p>
              </div>
              <div>
                <label htmlFor="cfg-timeout" className="block text-xs font-medium text-on-surface-variant mb-1">
                  Inactivity Timeout (mins)
                </label>
                <input
                  id="cfg-timeout"
                  type="number"
                  value={timeoutMins}
                  onChange={(e) => setTimeoutMins(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-outline-variant rounded-lg text-sm tabular-nums focus:outline-none focus:border-primary"
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 cursor-pointer p-3 rounded-lg bg-surface-container-low border border-outline-variant">
              <input
                type="checkbox"
                checked={creditTracking}
                onChange={(e) => setCreditTracking(e.target.checked)}
                className="w-4 h-4 text-primary border-outline-variant rounded"
              />
              <div>
                <p className="text-sm font-medium text-on-surface">
                  Enable Credit-to-Lecture Tracking
                </p>
                <p className="text-xs text-on-surface-variant">
                  Displays planned vs recorded lecture counts in faculty and oversight reports.
                </p>
              </div>
            </label>

            {savedMsg && (
              <div className="p-3 rounded-lg bg-tertiary-fixed text-on-tertiary-fixed-variant text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{savedMsg}</span>
              </div>
            )}

            {errorMsg && (
              <div className="p-3 rounded-lg bg-error-container text-on-error-container text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isSaving}
                className="px-4 py-2 bg-primary text-on-primary rounded-lg text-sm font-medium hover:bg-primary-container disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isSaving ? 'Saving...' : 'Save Policy Settings'}
              </button>
            </div>
          </form>
        ) : (
          <div className="p-4 rounded-lg bg-surface-container-low border border-outline-variant text-sm space-y-1">
            <p className="font-medium text-on-surface">{currentUser.name}</p>
            <p className="text-xs text-on-surface-variant">{currentUser.email}</p>
            <p className="text-xs text-on-surface-variant">{currentUser.title}</p>
          </div>
        )}

        <div className="pt-4 border-t border-outline-variant space-y-3">
          <h3 className="text-xs font-semibold text-on-surface-variant">
            Session &amp; Data Controls
          </h3>
          <div className="flex flex-wrap gap-2.5">
            {isAdmin && (
              <>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleDownloadBackup()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 border border-outline-variant rounded-lg text-xs font-medium text-on-surface hover:border-primary hover:text-primary disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export JSON Backup</span>
                </button>
                <label className="inline-flex items-center gap-1.5 px-3 py-2 border border-outline-variant rounded-lg text-xs font-medium text-on-surface hover:border-primary hover:text-primary cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Restore JSON Backup</span>
                  <input
                    type="file"
                    accept=".json,application/json"
                    disabled={isSaving}
                    onChange={(e) => void handleRestoreFile(e)}
                    className="hidden"
                  />
                </label>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                onClose();
                void expireSessionNow();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-outline-variant rounded-lg text-xs font-medium text-on-surface hover:border-primary hover:text-primary"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Test Session Expiry</span>
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => {
                void refreshWorkspaceData().then(() => {
                  setSavedMsg('Workspace synchronized with server database.');
                });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-outline-variant rounded-lg text-xs font-medium text-on-surface hover:border-primary hover:text-primary disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Sync Server Data</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
