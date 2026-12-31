import React from 'react';
import type { AttendanceLevel } from '../api/reportsAndSupportApi';

export const ATTENDANCE_GRADING_TIERS = [
  { label: '0% to < 20%', marks: 0 },
  { label: '20% to < 40%', marks: 1 },
  { label: '40% to < 60%', marks: 2 },
  { label: '60% to < 80%', marks: 3 },
  { label: '80% to < 100%', marks: 4 },
  { label: 'Exactly 100%', marks: 5 },
] as const;

export function AttendanceLevelBadge({
  level,
  totalLectures,
}: {
  level?: AttendanceLevel;
  totalLectures: number;
}) {
  if (totalLectures <= 0 || !level || level === 'No Data') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-surface-container-high text-on-surface-variant">
        No Lectures
      </span>
    );
  }

  const styles: Record<Exclude<AttendanceLevel, 'No Data'>, string> = {
    Excellent: 'bg-tertiary-fixed text-on-tertiary-fixed-variant',
    Good: 'bg-primary-fixed text-primary',
    Average: 'bg-warning-container text-on-warning-container',
    'At Risk': 'bg-error-container text-on-error-container',
  };

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${styles[level]}`}
    >
      {level}
    </span>
  );
}

export function MarksOutOfFiveBadge({
  marks,
  hasMarks,
}: {
  marks: number | null | undefined;
  hasMarks?: boolean;
}) {
  if (!hasMarks || marks === null || marks === undefined) {
    return (
      <span
        className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-surface-container-high text-on-surface-variant tabular-nums"
        title="Marks will be generated after at least one lecture is conducted"
      >
        Pending (0 lectures)
      </span>
    );
  }

  const tone =
    marks >= 4
      ? 'bg-tertiary-fixed text-on-tertiary-fixed-variant border-outline-variant/50'
      : marks >= 3
        ? 'bg-primary-fixed text-primary border-outline-variant/50'
        : marks >= 2
          ? 'bg-warning-container text-on-warning-container border-outline-variant/50'
          : 'bg-error-container text-on-error-container border-outline-variant/50';

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-md border text-xs font-bold tabular-nums ${tone}`}
    >
      {marks}/5
    </span>
  );
}
