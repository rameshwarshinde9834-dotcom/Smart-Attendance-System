import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Download,
  FileCheck2,
  Lock,
  RotateCcw,
  Search,
  ShieldCheck,
  UserCog,
} from 'lucide-react';
import { useAttendance } from '../store/AttendanceContext';
import { exportToCsv, formatUtcTimestamp } from '../utils/attendanceMath';

export function AuditHistoryPage() {
  const { auditEvents, logReportExport } = useAttendance();

  const [dateRange, setDateRange] = useState<'7d' | '30d' | 'all'>('30d');
  const [actorQuery, setActorQuery] = useState('');
  const [actionFilter, setActionFilter] = useState('all');

  const actionTypes = useMemo(
    () => Array.from(new Set(auditEvents.map((e) => e.action))),
    [auditEvents],
  );

  const filteredEvents = useMemo(() => {
    const now = Date.now();
    const maxAgeMs =
      dateRange === '7d'
        ? 7 * 24 * 60 * 60 * 1000
        : dateRange === '30d'
          ? 30 * 24 * 60 * 60 * 1000
          : null;
    const q = actorQuery.trim().toLowerCase();

    return auditEvents.filter((evt) => {
      if (actionFilter !== 'all' && evt.action !== actionFilter) return false;
      if (maxAgeMs !== null) {
        const ts = new Date(evt.timestamp).getTime();
        if (!Number.isNaN(ts) && now - ts > maxAgeMs) return false;
      }
      if (q) {
        const text = `${evt.actorName} ${evt.actorRole} ${evt.targetEntity} ${evt.reason}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [auditEvents, dateRange, actorQuery, actionFilter]);

  const correctionsCount = useMemo(
    () => auditEvents.filter((e) => e.action === 'Attendance Corrected').length,
    [auditEvents],
  );
  const accessEventsCount = useMemo(
    () =>
      auditEvents.filter((e) =>
        ['Auth Sign-In', 'Auth Sign-Out', 'Auth Throttled', 'Faculty Deactivated', 'Faculty Reactivated'].includes(
          e.action,
        ),
      ).length,
    [auditEvents],
  );
  const rosterSetupCount = useMemo(
    () =>
      auditEvents.filter((e) =>
        ['Roster Imported', 'Student Updated', 'Academic Setup Changed'].includes(e.action),
      ).length,
    [auditEvents],
  );

  const handleExportAudit = () => {
    const headers = [
      'Audit ID',
      'Timestamp (UTC)',
      'Actor',
      'Role',
      'Action',
      'Target Entity',
      'Before',
      'After',
      'Mandatory Reason',
      'Correlation ID',
    ];
    const rows = filteredEvents.map((e) => [
      e.id,
      formatUtcTimestamp(e.timestamp),
      e.actorName,
      e.actorRole,
      e.action,
      e.targetEntity,
      e.beforeSummary,
      e.afterSummary,
      e.reason,
      e.correlationId,
    ]);
    exportToCsv(
      `audit-ledger-${new Date().toISOString().slice(0, 10)}.csv`,
      headers,
      rows,
      [
        `Export: Append-Only Institutional Audit Ledger`,
        `Filters: Range=${dateRange}; Action=${actionFilter}; Search=${actorQuery || 'None'}`,
        `Generated At: ${new Date().toISOString()}`,
      ],
    );
    void logReportExport('Audit Ledger Export', rows.length, `Action=${actionFilter}`);
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-primary">
            <ShieldCheck className="w-4 h-4" />
            <span>Append-Only Institutional Audit Ledger</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-on-surface tracking-tight">
            System Audit &amp; Correction History
          </h1>
          <p className="text-sm text-on-surface-variant">
            Chronological record of attendance submissions, corrections, faculty status changes, and roster updates.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportAudit}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-primary text-on-primary hover:bg-primary-container transition-colors text-sm font-medium whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>Export Audit Log</span>
        </button>
      </div>

      {/* Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 flex items-start justify-between">
          <div>
            <p className="text-xs font-medium text-on-surface-variant">Total Audit Events</p>
            <p className="font-display text-2xl font-bold text-on-surface mt-1 tabular-nums">
              {auditEvents.length}
            </p>
          </div>
          <div className="p-2 rounded-lg bg-surface-container-low text-primary">
            <FileCheck2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 flex items-start justify-between">
          <div>
            <p className="text-xs font-medium text-on-surface-variant">Attendance Corrections</p>
            <p className="font-display text-2xl font-bold text-on-surface mt-1 tabular-nums">
              {correctionsCount}
            </p>
          </div>
          <div className="p-2 rounded-lg bg-secondary-container text-on-secondary-container">
            <UserCog className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 flex items-start justify-between">
          <div>
            <p className="text-xs font-medium text-on-surface-variant">Auth &amp; Access Events</p>
            <p className="font-display text-2xl font-bold text-on-surface mt-1 tabular-nums">
              {accessEventsCount}
            </p>
          </div>
          <div className="p-2 rounded-lg bg-primary-fixed text-primary">
            <Lock className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 flex items-start justify-between">
          <div>
            <p className="text-xs font-medium text-on-surface-variant">Roster &amp; Setup Updates</p>
            <p className="font-display text-2xl font-bold text-on-surface mt-1 tabular-nums">
              {rosterSetupCount}
            </p>
          </div>
          <div className="p-2 rounded-lg bg-tertiary-fixed text-on-tertiary-fixed-variant">
            <Calendar className="w-5 h-5" />
          </div>
        </div>
      </section>

      {/* Filter Bar */}
      <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-3 space-y-1.5">
            <label htmlFor="audit-range" className="block text-xs font-medium text-on-surface-variant">
              Date Range
            </label>
            <select
              id="audit-range"
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value as '7d' | '30d' | 'all')}
              className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg text-sm"
            >
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
              <option value="all">All Recorded History</option>
            </select>
          </div>

          <div className="md:col-span-4 space-y-1.5">
            <label htmlFor="audit-actor" className="block text-xs font-medium text-on-surface-variant">
              Actor, Target, or Reason
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="audit-actor"
                type="text"
                value={actorQuery}
                onChange={(e) => setActorQuery(e.target.value)}
                placeholder="Search actor, target, or reason..."
                className="w-full pl-9 pr-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg text-sm"
              />
            </div>
          </div>

          <div className="md:col-span-3 space-y-1.5">
            <label htmlFor="audit-action" className="block text-xs font-medium text-on-surface-variant">
              Action Type
            </label>
            <select
              id="audit-action"
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg text-sm"
            >
              <option value="all">All Action Types</option>
              {actionTypes.map((act) => (
                <option key={act} value={act}>
                  {act}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <button
              type="button"
              onClick={() => {
                setDateRange('30d');
                setActorQuery('');
                setActionFilter('all');
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-outline-variant text-sm font-medium text-on-surface-variant hover:text-primary hover:border-primary"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reset</span>
            </button>
          </div>
        </div>
      </section>

      {/* Append-Only Ledger Table */}
      <section className="bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-outline-variant flex items-center justify-between bg-surface-container-low">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-primary" />
            <h2 className="font-display text-sm font-semibold text-on-surface">
              Append-Only Audit Ledger
            </h2>
          </div>
          <span className="text-xs text-on-surface-variant tabular-nums">
            Showing {filteredEvents.length} of {auditEvents.length} entries
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-outline-variant bg-surface-container-low text-xs font-medium text-on-surface-variant">
                <th className="px-4 py-3 whitespace-nowrap">Timestamp (UTC)</th>
                <th className="px-4 py-3 whitespace-nowrap">Actor</th>
                <th className="px-4 py-3 whitespace-nowrap">Action</th>
                <th className="px-4 py-3 whitespace-nowrap">Target Entity</th>
                <th className="px-4 py-3 whitespace-nowrap">Before → After</th>
                <th className="px-4 py-3">Mandatory Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant text-sm">
              {filteredEvents.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-on-surface-variant">
                    No audit entries match the selected filters.
                  </td>
                </tr>
              ) : (
                filteredEvents.map((evt) => (
                  <tr key={evt.id} className="hover:bg-surface-container-low/60 transition-colors">
                    <td className="px-4 py-3.5 whitespace-nowrap font-mono text-xs text-on-surface-variant tabular-nums">
                      <div className="text-on-surface font-medium">{formatUtcTimestamp(evt.timestamp)}</div>
                      <div className="text-[11px]">{evt.id} · {evt.correlationId}</div>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <div className="font-medium text-on-surface">{evt.actorName}</div>
                      <div className="text-xs text-on-surface-variant">{evt.actorRole}</div>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${
                          evt.action === 'Attendance Corrected'
                            ? 'bg-secondary-container text-on-secondary-container'
                            : evt.action.includes('Deactivated') || evt.action === 'Auth Throttled'
                              ? 'bg-error-container text-on-error-container'
                              : 'bg-tertiary-fixed text-on-tertiary-fixed-variant'
                        }`}
                      >
                        {evt.action}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <div className="font-medium text-on-surface">{evt.targetEntity}</div>
                      <div className="text-xs font-mono text-on-surface-variant">{evt.targetId}</div>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-xs">
                      <span className="px-2 py-0.5 rounded bg-surface-container text-on-surface-variant">
                        {evt.beforeSummary}
                      </span>
                      <span className="mx-1.5 text-on-surface-variant">→</span>
                      <span className="px-2 py-0.5 rounded bg-primary-fixed text-primary font-medium">
                        {evt.afterSummary}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-on-surface min-w-[220px] text-xs">
                      {evt.reason}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
