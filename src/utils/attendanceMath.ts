import type {
  AttendanceCalculation,
  CsvImportPreview,
  ParsedCsvRow,
} from '../types/attendance';

/**
 * PRD FR-REP-01:
 * Percentage = present eligible sessions ÷ total eligible recorded sessions × 100.
 * Zero denominator displays N/A, never 0%.
 */
export function calculateAttendancePercentage(
  presentCount: number,
  eligibleCount: number,
): AttendanceCalculation {
  if (eligibleCount <= 0) {
    return {
      presentCount: 0,
      eligibleCount: 0,
      percentage: null,
      formattedPercentage: 'N/A',
    };
  }
  const percentage = Math.round((presentCount / eligibleCount) * 1000) / 10;
  return {
    presentCount,
    eligibleCount,
    percentage,
    formattedPercentage: `${percentage.toFixed(1)}%`,
  };
}

export function formatUtcTimestamp(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toISOString().replace('T', ' ').slice(0, 19);
}

export function formatLocalDateTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getTodayLocalIsoDate(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function generateCorrelationId(prefix = 'REQ'): string {
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  const num = Date.now().toString().slice(-5);
  return `${prefix}-${num}-${rand}`;
}

export function buildSessionKey(
  periodId: string,
  classId: string,
  subjectId: string,
  date: string,
  timeSlot: string,
): string {
  return `${periodId}::${classId}::${subjectId}::${date}::${timeSlot.trim()}`;
}

export function exportToCsv(
  filename: string,
  headers: string[],
  rows: (string | number)[][],
  metadataLines: string[] = [],
): void {
  const escapeCell = (cell: string | number) => {
    const str = String(cell ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines: string[] = [];
  for (const meta of metadataLines) {
    lines.push(escapeCell(meta));
  }
  if (metadataLines.length > 0) {
    lines.push('');
  }
  lines.push(headers.map(escapeCell).join(','));
  for (const row of rows) {
    lines.push(row.map(escapeCell).join(','));
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface StudentCsvCandidate {
  rollNo: string;
  name: string;
  email: string;
  status: 'Active' | 'Transferred' | 'Inactive';
}

export function parseStudentCsvPreview(
  csvText: string,
  existingRollNos: Set<string>,
): CsvImportPreview<StudentCsvCandidate> {
  const lines = csvText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return {
      headersValid: true,
      missingHeaders: [],
      rows: [],
      validCount: 0,
      duplicateCount: 0,
      errorCount: 0,
    };
  }

  const headerCells = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const rollIdx = headerCells.findIndex((h) => h.includes('roll'));
  const nameIdx = headerCells.findIndex((h) => h.includes('name'));
  const emailIdx = headerCells.findIndex((h) => h.includes('email'));
  const statusIdx = headerCells.findIndex((h) => h.includes('status'));

  const seenInFile = new Set<string>();
  const rows: ParsedCsvRow<StudentCsvCandidate>[] = [];
  let validCount = 0;
  let duplicateCount = 0;

  const startIndex = rollIdx !== -1 || nameIdx !== -1 || emailIdx !== -1 ? 1 : 0;

  for (let i = startIndex; i < lines.length; i++) {
    const cells = lines[i].split(',').map((c) => c.trim());
    const rollNo = (cells[rollIdx !== -1 ? rollIdx : 0] ?? `STU-${i + 1}`).toUpperCase();
    const name = cells[nameIdx !== -1 ? nameIdx : 1] ?? `Student ${i + 1}`;
    const email = cells[emailIdx !== -1 ? emailIdx : 2] ?? '';
    const rawStatus = statusIdx !== -1 ? cells[statusIdx] ?? 'Active' : 'Active';

    const normalizedStatus: 'Active' | 'Transferred' | 'Inactive' =
      rawStatus.toLowerCase() === 'transferred'
        ? 'Transferred'
        : rawStatus.toLowerCase() === 'inactive'
          ? 'Inactive'
          : 'Active';

    const candidate: StudentCsvCandidate = {
      rollNo,
      name,
      email,
      status: normalizedStatus,
    };

    if (seenInFile.has(rollNo) || existingRollNos.has(rollNo)) {
      duplicateCount++;
      rows.push({
        rowNumber: i + 1,
        raw: cells,
        parsed: candidate,
        status: 'duplicate',
        message: `Existing Roll No (${rollNo})`,
      });
      seenInFile.add(rollNo);
      continue;
    }

    seenInFile.add(rollNo);
    validCount++;
    rows.push({
      rowNumber: i + 1,
      raw: cells,
      parsed: candidate,
      status: 'valid',
      message: 'Ready to import',
    });
  }

  return {
    headersValid: true,
    missingHeaders: [],
    rows,
    validCount,
    duplicateCount,
    errorCount: 0,
  };
}

export interface FacultyCsvCandidate {
  employeeId: string;
  name: string;
  email: string;
  department: string;
  title: string;
}

export function parseFacultyCsvPreview(
  csvText: string,
  existingEmails: Set<string>,
  existingEmployeeIds: Set<string>,
): CsvImportPreview<FacultyCsvCandidate> {
  const lines = csvText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return {
      headersValid: true,
      missingHeaders: [],
      rows: [],
      validCount: 0,
      duplicateCount: 0,
      errorCount: 0,
    };
  }

  const headerCells = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const empIdx = headerCells.findIndex((h) => h.includes('employee') || h.includes('id'));
  const nameIdx = headerCells.findIndex((h) => h.includes('name'));
  const emailIdx = headerCells.findIndex((h) => h.includes('email'));
  const deptIdx = headerCells.findIndex((h) => h.includes('department') || h.includes('dept'));
  const titleIdx = headerCells.findIndex((h) => h.includes('title'));

  const seenEmails = new Set<string>();
  const rows: ParsedCsvRow<FacultyCsvCandidate>[] = [];
  let validCount = 0;
  let duplicateCount = 0;

  const startIndex = empIdx !== -1 || nameIdx !== -1 || emailIdx !== -1 ? 1 : 0;

  for (let i = startIndex; i < lines.length; i++) {
    const cells = lines[i].split(',').map((c) => c.trim());
    const employeeId = (cells[empIdx !== -1 ? empIdx : 0] ?? `EMP-${i + 1}`).toUpperCase();
    const name = cells[nameIdx !== -1 ? nameIdx : 1] ?? `Faculty ${i + 1}`;
    const email = (cells[emailIdx !== -1 ? emailIdx : 2] ?? '').toLowerCase();
    const department = cells[deptIdx !== -1 ? deptIdx : 3] ?? 'General';
    const title = titleIdx !== -1 && cells[titleIdx] ? cells[titleIdx] : 'Assistant Professor';

    const candidate: FacultyCsvCandidate = {
      employeeId,
      name,
      email,
      department,
      title,
    };

    if (
      (email && (seenEmails.has(email) || existingEmails.has(email))) ||
      existingEmployeeIds.has(employeeId)
    ) {
      duplicateCount++;
      rows.push({
        rowNumber: i + 1,
        raw: cells,
        parsed: candidate,
        status: 'duplicate',
        message: `Existing Employee ID or email (${employeeId})`,
      });
      if (email) seenEmails.add(email);
      continue;
    }

    if (email) seenEmails.add(email);
    validCount++;
    rows.push({
      rowNumber: i + 1,
      raw: cells,
      parsed: candidate,
      status: 'valid',
      message: 'Ready to import',
    });
  }

  return {
    headersValid: true,
    missingHeaders: [],
    rows,
    validCount,
    duplicateCount,
    errorCount: 0,
  };
}
