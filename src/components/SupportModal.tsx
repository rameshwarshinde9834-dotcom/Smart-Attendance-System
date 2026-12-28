import React, { useState } from 'react';
import { CheckCircle2, LifeBuoy, X } from 'lucide-react';
import { useAttendance } from '../store/AttendanceContext';

interface SupportModalProps {
  open: boolean;
  onClose: () => void;
}

export function SupportModal({ open, onClose }: SupportModalProps) {
  const { currentUser, supportTickets, submitSupportTicket } = useAttendance();
  const [category, setCategory] = useState('Roster Discrepancy');
  const [description, setDescription] = useState('');
  const [submittedNotice, setSubmittedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!open || !currentUser) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setError(null);
    setSubmittedNotice(null);
    setIsSubmitting(true);
    try {
      const res = await submitSupportTicket(category, description);
      if (!res.ok) {
        setError(res.error ?? 'Failed to submit support ticket.');
        return;
      }
      setSubmittedNotice('Support request recorded. An institutional administrator will follow up.');
      setDescription('');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/40 p-4">
      <div className="bg-surface-container-lowest border border-outline-variant rounded-xl w-full max-w-lg p-6 space-y-5 shadow-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-primary-fixed text-primary flex items-center justify-center">
              <LifeBuoy className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold text-on-surface">Help &amp; Support</h2>
              <p className="text-xs text-on-surface-variant">
                Role: {currentUser.role === 'admin' ? 'College Administrator' : 'Faculty Member'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close support modal"
            className="text-on-surface-variant hover:text-on-surface"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label htmlFor="support-cat" className="block text-xs font-medium text-on-surface-variant mb-1">
              Issue Category
            </label>
            <select
              id="support-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg text-sm focus:outline-none focus:border-primary"
            >
              <option value="Roster Discrepancy">Roster Discrepancy</option>
              <option value="Attendance Correction Request">Attendance Correction Request</option>
              <option value="Assignment or Subject Mapping">Assignment or Subject Mapping</option>
              <option value="Save or Network Recovery">Save or Network Recovery</option>
              <option value="Report Export Question">Report Export Question</option>
            </select>
          </div>

          <div>
            <label htmlFor="support-desc" className="block text-xs font-medium text-on-surface-variant mb-1">
              Description (do not include passwords or sensitive credentials)
            </label>
            <textarea
              id="support-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the class, date, or issue encountered..."
              className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg text-sm focus:outline-none focus:border-primary"
            />
          </div>

          {error && <p className="text-xs text-error font-medium">{error}</p>}
          {submittedNotice && (
            <div className="p-3 rounded-lg bg-tertiary-fixed text-on-tertiary-fixed-variant text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{submittedNotice}</span>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-outline-variant rounded-lg text-sm font-medium text-on-surface-variant hover:text-on-surface"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 bg-primary text-on-primary rounded-lg text-sm font-medium hover:bg-primary-container disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isSubmitting ? 'Submitting...' : 'Submit Request'}
            </button>
          </div>
        </form>

        {supportTickets.length > 0 && (
          <div className="pt-4 border-t border-outline-variant space-y-2.5">
            <h3 className="text-xs font-semibold text-on-surface-variant">Recent Support Requests</h3>
            <div className="space-y-2 max-h-40 overflow-y-auto">
              {supportTickets.slice(0, 5).map((t) => (
                <div
                  key={t.id}
                  className="p-3 rounded-lg bg-surface-container-low border border-outline-variant text-xs space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-on-surface">
                      {t.id} · {t.category}
                    </span>
                    <span className="font-medium text-primary">{t.status}</span>
                  </div>
                  <p className="text-on-surface-variant">{t.description}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
