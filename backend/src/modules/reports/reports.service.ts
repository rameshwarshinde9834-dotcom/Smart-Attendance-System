import type { TenantContext } from '@/common/tenantContext.js';
import { BadRequestError, ForbiddenError } from '@/common/errors.js';
import { scopeFilterByTenant } from '@/common/tenantContext.js';
import { academicRepository } from '@/modules/academic/academic.repository.js';
import { AcademicPeriodModel } from '@/modules/academic/academicPeriod.model.js';
import { inferYearLevel, type AuditActor } from '@/modules/academic/academic.service.js';
import { ClassDivisionModel } from '@/modules/academic/classDivision.model.js';
import { SubjectModel } from '@/modules/academic/subject.model.js';
import { attendanceRepository } from '@/modules/attendance/attendance.repository.js';
import { AttendanceRecordModel } from '@/modules/attendance/attendanceRecord.model.js';
import { LectureSessionModel } from '@/modules/attendance/lectureSession.model.js';
import { attendanceService } from '@/modules/attendance/attendance.service.js';
import { auditService } from '@/modules/audit/audit.service.js';
import { facultyRepository } from '@/modules/faculty/faculty.repository.js';
import { FacultyAssignmentModel } from '@/modules/faculty/facultyAssignment.model.js';
import { StudentModel } from '@/modules/students/student.model.js';
import { studentRepository } from '@/modules/students/student.repository.js';
import { SupportTicketModel } from '@/modules/support/supportTicket.model.js';
import { supportRepository } from '@/modules/support/support.repository.js';
import { tenantService } from '@/modules/tenant/tenant.service.js';

export interface AttendanceCalculation {
  presentCount: number;
  eligibleCount: number;
  percentage: number | null;
  formattedPercentage: string;
}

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
  const pct = Math.round((presentCount / eligibleCount) * 1000) / 10;
  return {
    presentCount,
    eligibleCount,
    percentage: pct,
    formattedPercentage: `${pct.toFixed(1)}%`,
  };
}

export interface OversightSummaryRow {
  key: string;
  facultyId: string;
  facultyName: string;
  department: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  credits: number;
  classId: string;
  className: string;
  yearLevel: 'FY' | 'SY' | 'TY';
  lecturesRecorded: number;
  lecturesConducted: number;
  plannedLectures: number;
  lecturesRemaining: number;
  presentTotal: number;
  absentTotal: number;
  eligibleTotal: number;
  percentage: number | null;
  formattedPercentage: string;
}

export type AttendanceLevel = 'Excellent' | 'Good' | 'Average' | 'At Risk' | 'No Data';

export interface AttendanceMarksCalculation {
  totalLectures: number;
  attendedLectures: number;
  absentLectures: number;
  exactPercentage: number;
  formattedPercentage: string;
  marks: number | null;
  hasMarks: boolean;
  level: AttendanceLevel;
  isLowAttendance: boolean;
}

export const ATTENDANCE_MARKS_SCALE = [
  { range: '0% to < 20%', min: 0, maxExclusive: 20, marks: 0 },
  { range: '20% to < 40%', min: 20, maxExclusive: 40, marks: 1 },
  { range: '40% to < 60%', min: 40, maxExclusive: 60, marks: 2 },
  { range: '60% to < 80%', min: 60, maxExclusive: 80, marks: 3 },
  { range: '80% to < 100%', min: 80, maxExclusive: 100, marks: 4 },
  { range: 'Exactly 100%', min: 100, maxExclusive: 101, marks: 5 },
] as const;

/**
 * Dynamically calculates attendance percentage (unrounded) and marks out of 5.
 * Uses exact integer cross-multiplication to prevent floating-point threshold drift.
 */
export function calculateAttendanceMarks(
  attendedLectures: number,
  totalLectures: number,
  lowAttendanceThreshold = 75,
): AttendanceMarksCalculation {
  if (!Number.isFinite(totalLectures) || totalLectures <= 0) {
    return {
      totalLectures: 0,
      attendedLectures: 0,
      absentLectures: 0,
      exactPercentage: 0,
      formattedPercentage: '0%',
      marks: null,
      hasMarks: false,
      level: 'No Data',
      isLowAttendance: false,
    };
  }

  const safeTotal = Math.max(0, Math.floor(totalLectures));
  const safeAttended = Math.max(0, Math.min(Math.floor(attendedLectures), safeTotal));
  const absentLectures = safeTotal - safeAttended;
  const exactPercentage = (safeAttended / safeTotal) * 100;

  let marks = 0;
  if (safeAttended === safeTotal) {
    marks = 5;
  } else if (safeAttended * 100 >= 80 * safeTotal) {
    marks = 4;
  } else if (safeAttended * 100 >= 60 * safeTotal) {
    marks = 3;
  } else if (safeAttended * 100 >= 40 * safeTotal) {
    marks = 2;
  } else if (safeAttended * 100 >= 20 * safeTotal) {
    marks = 1;
  }

  const level: AttendanceLevel =
    exactPercentage >= 80
      ? 'Excellent'
      : exactPercentage >= 60
        ? 'Good'
        : exactPercentage >= 40
          ? 'Average'
          : 'At Risk';

  const formattedPercentage = Number.isInteger(exactPercentage)
    ? `${exactPercentage}%`
    : `${(Math.round(exactPercentage * 100) / 100).toFixed(2).replace(/\.?0+$/, '')}%`;

  const isLowAttendance = safeAttended * 100 < lowAttendanceThreshold * safeTotal;

  return {
    totalLectures: safeTotal,
    attendedLectures: safeAttended,
    absentLectures,
    exactPercentage,
    formattedPercentage,
    marks,
    hasMarks: true,
    level,
    isLowAttendance,
  };
}

export interface AttendanceAndMarksFilters {
  periodId?: string;
  subjectId?: string;
  classId?: string;
  division?: string;
  studentId?: string;
  search?: string;
  lowAttendanceOnly?: boolean;
  lowAttendanceThreshold?: number;
  startDate?: string;
  endDate?: string;
}

export interface AttendanceAndMarksRow extends AttendanceMarksCalculation {
  key: string;
  studentId: string;
  rollNo: string;
  studentName: string;
  studentStatus: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  classId: string;
  className: string;
  division: string;
}

export interface StudentOverallMarksSummary extends AttendanceMarksCalculation {
  studentId: string;
  rollNo: string;
  studentName: string;
  studentStatus: string;
  classId: string;
  className: string;
  division: string;
  subjectsCount: number;
}

export interface OversightReportFilters {
  periodId?: string;
  department?: string;
  facultyId?: string;
  subjectId?: string;
  classId?: string;
  academicYear?: 'FY' | 'SY' | 'TY';
  date?: string;
  startDate?: string;
  endDate?: string;
}

export const reportsService = {
  async getOversightReport(tenantCtx: TenantContext, filters: OversightReportFilters) {
    const [sessions, subjects, classes, facultyDocs, assignments, activeStudents] =
      await Promise.all([
        attendanceService.listSessions(tenantCtx, 'admin', undefined, {
          periodId: filters.periodId,
          facultyId: filters.facultyId,
          subjectId: filters.subjectId,
          classId: filters.classId,
          date: filters.date,
          startDate: filters.startDate,
          endDate: filters.endDate,
        }),
        academicRepository.listSubjects(tenantCtx, { periodId: filters.periodId }),
        academicRepository.listClasses(tenantCtx, { periodId: filters.periodId }),
        facultyRepository.listFaculty(tenantCtx),
        facultyRepository.listAssignments(tenantCtx, {
          periodId: filters.periodId,
          status: 'Active',
        }),
        studentRepository.listStudents(tenantCtx, {
          periodId: filters.periodId,
          status: 'Active',
        }),
      ]);

    const subjectById = new Map(subjects.map((s) => [s.id, s]));
    const classById = new Map(classes.map((c) => [c.id, c]));
    const facultyById = new Map(facultyDocs.map((f) => [f.facultyId ?? f._id.toString(), f]));

    const filteredSessions = sessions.filter((ses) => {
      if (filters.department && filters.department !== 'All') {
        if (subjectById.get(ses.subjectId)?.department !== filters.department) {
          return false;
        }
      }
      if (filters.academicYear) {
        const cls = classById.get(ses.classId);
        const yearLevel = cls
          ? inferYearLevel(cls.name, cls.academicYear, cls.yearLevel ?? undefined)
          : 'TY';
        if (yearLevel !== filters.academicYear) {
          return false;
        }
      }
      return true;
    });

    const grouped = new Map<string, OversightSummaryRow>();
    const facultyGroupMap = new Map<
      string,
      {
        facultyId: string;
        facultyName: string;
        department: string;
        lecturesConducted: number;
        presentTotal: number;
        eligibleTotal: number;
        subjectClassKeys: Set<string>;
        plannedLectures: number;
        yearLevels: Set<'FY' | 'SY' | 'TY'>;
      }
    >();
    const subjectGroupMap = new Map<
      string,
      {
        subjectId: string;
        subjectCode: string;
        subjectName: string;
        department: string;
        credits: number;
        plannedLectures: number;
        lecturesConducted: number;
        presentTotal: number;
        eligibleTotal: number;
      }
    >();
    const classGroupMap = new Map<
      string,
      {
        classId: string;
        className: string;
        yearLevel: 'FY' | 'SY' | 'TY';
        department: string;
        lecturesConducted: number;
        presentTotal: number;
        eligibleTotal: number;
      }
    >();
    const dateGroupMap = new Map<
      string,
      { date: string; sessionsCount: number; presentTotal: number; eligibleTotal: number }
    >();
    const studentGroupMap = new Map<
      string,
      {
        studentId: string;
        rollNo: string;
        name: string;
        classId: string;
        className: string;
        yearLevel: 'FY' | 'SY' | 'TY';
        present: number;
        eligible: number;
      }
    >();

    let overallPresent = 0;
    let overallEligible = 0;
    let pendingReviewCount = 0;

    for (const ses of filteredSessions) {
      if (ses.status === 'Pending Review') {
        pendingReviewCount += 1;
      }

      const present = ses.rosterSnapshot.filter((r) => r.outcome === 'Present').length;
      const eligible = ses.rosterSnapshot.length;
      overallPresent += present;
      overallEligible += eligible;

      const sub = subjectById.get(ses.subjectId);
      const fac = facultyById.get(ses.facultyId);
      const cls = classById.get(ses.classId);
      const yearLevel = cls
        ? inferYearLevel(cls.name, cls.academicYear, cls.yearLevel ?? undefined)
        : 'TY';
      const planned = sub?.plannedLectures ?? 0;

      // 1. Faculty + Subject + Class summary row
      const key = `${ses.facultyId}::${ses.subjectId}::${ses.classId}`;
      const existing = grouped.get(key);
      if (existing) {
        existing.lecturesRecorded += 1;
        existing.lecturesConducted += 1;
        existing.lecturesRemaining = Math.max(
          0,
          existing.plannedLectures - existing.lecturesConducted,
        );
        existing.presentTotal += present;
        existing.eligibleTotal += eligible;
        existing.absentTotal = existing.eligibleTotal - existing.presentTotal;
        const calc = calculateAttendancePercentage(existing.presentTotal, existing.eligibleTotal);
        existing.percentage = calc.percentage;
        existing.formattedPercentage = calc.formattedPercentage;
      } else {
        const calc = calculateAttendancePercentage(present, eligible);
        grouped.set(key, {
          key,
          facultyId: ses.facultyId,
          facultyName: ses.facultyName,
          department: fac?.department ?? sub?.department ?? 'Academic',
          subjectId: ses.subjectId,
          subjectCode: ses.subjectCode,
          subjectName: ses.subjectName,
          credits: sub?.credits ?? 0,
          classId: ses.classId,
          className: ses.className,
          yearLevel,
          lecturesRecorded: 1,
          lecturesConducted: 1,
          plannedLectures: planned,
          lecturesRemaining: Math.max(0, planned - 1),
          presentTotal: present,
          absentTotal: eligible - present,
          eligibleTotal: eligible,
          percentage: calc.percentage,
          formattedPercentage: calc.formattedPercentage,
        });
      }

      // 2. Faculty-wise aggregation
      const fEntry = facultyGroupMap.get(ses.facultyId) ?? {
        facultyId: ses.facultyId,
        facultyName: ses.facultyName,
        department: fac?.department ?? sub?.department ?? 'Academic',
        lecturesConducted: 0,
        presentTotal: 0,
        eligibleTotal: 0,
        subjectClassKeys: new Set<string>(),
        plannedLectures: 0,
        yearLevels: new Set<'FY' | 'SY' | 'TY'>(),
      };
      fEntry.lecturesConducted += 1;
      fEntry.presentTotal += present;
      fEntry.eligibleTotal += eligible;
      fEntry.yearLevels.add(yearLevel);
      const pairKey = `${ses.subjectId}::${ses.classId}`;
      if (!fEntry.subjectClassKeys.has(pairKey)) {
        fEntry.subjectClassKeys.add(pairKey);
        fEntry.plannedLectures += planned;
      }
      facultyGroupMap.set(ses.facultyId, fEntry);

      // 3. Subject-wise aggregation
      const sEntry = subjectGroupMap.get(ses.subjectId) ?? {
        subjectId: ses.subjectId,
        subjectCode: ses.subjectCode,
        subjectName: ses.subjectName,
        department: sub?.department ?? 'Academic',
        credits: sub?.credits ?? 0,
        plannedLectures: planned,
        lecturesConducted: 0,
        presentTotal: 0,
        eligibleTotal: 0,
      };
      sEntry.lecturesConducted += 1;
      sEntry.presentTotal += present;
      sEntry.eligibleTotal += eligible;
      subjectGroupMap.set(ses.subjectId, sEntry);

      // 4. Class-wise aggregation
      const cEntry = classGroupMap.get(ses.classId) ?? {
        classId: ses.classId,
        className: ses.className,
        yearLevel,
        department: cls?.department ?? sub?.department ?? 'Academic',
        lecturesConducted: 0,
        presentTotal: 0,
        eligibleTotal: 0,
      };
      cEntry.lecturesConducted += 1;
      cEntry.presentTotal += present;
      cEntry.eligibleTotal += eligible;
      classGroupMap.set(ses.classId, cEntry);

      // 5. Date-wise aggregation
      const dEntry = dateGroupMap.get(ses.date) ?? {
        date: ses.date,
        sessionsCount: 0,
        presentTotal: 0,
        eligibleTotal: 0,
      };
      dEntry.sessionsCount += 1;
      dEntry.presentTotal += present;
      dEntry.eligibleTotal += eligible;
      dateGroupMap.set(ses.date, dEntry);

      // 6. Student-wise aggregation
      for (const row of ses.rosterSnapshot) {
        const stEntry = studentGroupMap.get(row.studentId) ?? {
          studentId: row.studentId,
          rollNo: row.rollNo,
          name: row.studentName,
          classId: ses.classId,
          className: ses.className,
          yearLevel,
          present: 0,
          eligible: 0,
        };
        stEntry.eligible += 1;
        if (row.outcome === 'Present') stEntry.present += 1;
        studentGroupMap.set(row.studentId, stEntry);
      }
    }

    // Include total planned lectures across active assignments so faculty/admin dashboards know remaining workload
    let totalPlannedFromAssignments = 0;
    const countedAssignmentPairs = new Set<string>();
    for (const asg of assignments) {
      const pairKey = `${asg.facultyId}::${asg.subjectId}::${asg.classId}`;
      if (countedAssignmentPairs.has(pairKey)) continue;
      countedAssignmentPairs.add(pairKey);
      const sub = subjectById.get(asg.subjectId);
      totalPlannedFromAssignments += sub?.plannedLectures ?? 0;
    }

    const activeFacultyCount = facultyDocs.filter((f) => f.status === 'Active').length;
    const activeSubjectsCount = subjects.filter((s) => s.status === 'Active').length;
    const activeClassesCount = classes.filter((c) => c.status === 'Active').length;

    return {
      overall: calculateAttendancePercentage(overallPresent, overallEligible),
      summaryRows: Array.from(grouped.values()),
      activeStudentsCount: activeStudents.length,
      pendingReviewCount,
      sessionsCount: filteredSessions.length,
      totals: {
        totalFaculty: facultyDocs.length,
        activeFaculty: activeFacultyCount,
        totalSubjects: subjects.length,
        activeSubjects: activeSubjectsCount,
        activeClasses: activeClassesCount,
        totalStudents: activeStudents.length,
        totalLecturesConducted: filteredSessions.length,
        totalPlannedLectures: totalPlannedFromAssignments,
        totalLecturesRemaining: Math.max(0, totalPlannedFromAssignments - filteredSessions.length),
      },
      facultyWise: Array.from(facultyGroupMap.values()).map((f) => {
        const calc = calculateAttendancePercentage(f.presentTotal, f.eligibleTotal);
        return {
          facultyId: f.facultyId,
          facultyName: f.facultyName,
          department: f.department,
          lecturesConducted: f.lecturesConducted,
          plannedLectures: f.plannedLectures,
          lecturesRemaining: Math.max(0, f.plannedLectures - f.lecturesConducted),
          presentTotal: f.presentTotal,
          absentTotal: f.eligibleTotal - f.presentTotal,
          eligibleTotal: f.eligibleTotal,
          academicYears: Array.from(f.yearLevels),
          percentage: calc.percentage,
          formattedPercentage: calc.formattedPercentage,
        };
      }),
      subjectWise: Array.from(subjectGroupMap.values()).map((s) => {
        const calc = calculateAttendancePercentage(s.presentTotal, s.eligibleTotal);
        return {
          ...s,
          lecturesRemaining: Math.max(0, s.plannedLectures - s.lecturesConducted),
          absentTotal: s.eligibleTotal - s.presentTotal,
          percentage: calc.percentage,
          formattedPercentage: calc.formattedPercentage,
        };
      }),
      classWise: Array.from(classGroupMap.values()).map((c) => {
        const calc = calculateAttendancePercentage(c.presentTotal, c.eligibleTotal);
        return {
          ...c,
          absentTotal: c.eligibleTotal - c.presentTotal,
          percentage: calc.percentage,
          formattedPercentage: calc.formattedPercentage,
        };
      }),
      dateWise: Array.from(dateGroupMap.values())
        .sort((a, b) => b.date.localeCompare(a.date))
        .map((d) => {
          const calc = calculateAttendancePercentage(d.presentTotal, d.eligibleTotal);
          return {
            ...d,
            absentTotal: d.eligibleTotal - d.presentTotal,
            percentage: calc.percentage,
            formattedPercentage: calc.formattedPercentage,
          };
        }),
      studentWise: Array.from(studentGroupMap.values())
        .sort((a, b) => a.rollNo.localeCompare(b.rollNo))
        .map((st) => {
          const calc = calculateAttendancePercentage(st.present, st.eligible);
          const marksCalc = calculateAttendanceMarks(st.present, st.eligible);
          return {
            ...st,
            absent: st.eligible - st.present,
            percentage: calc.percentage,
            formattedPercentage: calc.formattedPercentage,
            marks: marksCalc.marks,
            hasMarks: marksCalc.hasMarks,
            level: marksCalc.level,
            isLowAttendance: marksCalc.isLowAttendance,
          };
        }),
      disclosure: {
        periodId: filters.periodId ?? 'all',
        startDate: filters.startDate ?? null,
        endDate: filters.endDate ?? null,
        formula: 'Present eligible sessions / Total eligible recorded sessions * 100 (N/A if 0)',
      },
    };
  },

  async getDrilldownReport(
    tenantCtx: TenantContext,
    params: {
      periodId: string;
      facultyId?: string;
      subjectId?: string;
      classId?: string;
      academicYear?: 'FY' | 'SY' | 'TY';
      startDate?: string;
      endDate?: string;
    },
  ) {
    const [sessions, allClasses, rosterStudents] = await Promise.all([
      attendanceService.listSessions(tenantCtx, 'admin', undefined, {
        periodId: params.periodId,
        facultyId: params.facultyId,
        subjectId: params.subjectId,
        classId: params.classId,
        startDate: params.startDate,
        endDate: params.endDate,
      }),
      academicRepository.listClasses(tenantCtx, { periodId: params.periodId }),
      studentRepository.listStudents(tenantCtx, {
        periodId: params.periodId,
        classId: params.classId,
      }),
    ]);

    const classById = new Map(allClasses.map((c) => [c.id, c]));
    const yearMatchingClassIds = new Set(
      allClasses
        .filter((c) => {
          if (!params.academicYear) return true;
          return (
            inferYearLevel(c.name, c.academicYear, c.yearLevel ?? undefined) === params.academicYear
          );
        })
        .map((c) => c.id),
    );

    const filteredSessions = sessions.filter((ses) => yearMatchingClassIds.has(ses.classId));
    const filteredRoster = params.academicYear
      ? rosterStudents.filter((s) => yearMatchingClassIds.has(s.classId))
      : rosterStudents;

    const studentMap = new Map<
      string,
      {
        studentId: string;
        rollNo: string;
        name: string;
        classId: string;
        present: number;
        eligible: number;
      }
    >();

    if (params.classId) {
      for (const st of filteredRoster) {
        studentMap.set(st.id, {
          studentId: st.id,
          rollNo: st.rollNo,
          name: st.name,
          classId: st.classId,
          present: 0,
          eligible: 0,
        });
      }
    }

    for (const ses of filteredSessions) {
      for (const row of ses.rosterSnapshot) {
        const entry = studentMap.get(row.studentId) ?? {
          studentId: row.studentId,
          rollNo: row.rollNo,
          name: row.studentName,
          classId: ses.classId,
          present: 0,
          eligible: 0,
        };
        entry.eligible += 1;
        if (row.outcome === 'Present') entry.present += 1;
        studentMap.set(row.studentId, entry);
      }
    }

    const students = Array.from(studentMap.values())
      .sort((a, b) => a.rollNo.localeCompare(b.rollNo))
      .map((entry) => {
        const marksCalc = calculateAttendanceMarks(entry.present, entry.eligible);
        return {
          ...entry,
          absent: entry.eligible - entry.present,
          ...calculateAttendancePercentage(entry.present, entry.eligible),
          marks: marksCalc.marks,
          hasMarks: marksCalc.hasMarks,
          level: marksCalc.level,
          isLowAttendance: marksCalc.isLowAttendance,
        };
      });

    const availableClasses = Array.from(
      new Map(
        filteredSessions.map((ses) => {
          const cls = classById.get(ses.classId);
          return [
            ses.classId,
            {
              id: ses.classId,
              name: ses.className,
              yearLevel: cls
                ? inferYearLevel(cls.name, cls.academicYear, cls.yearLevel ?? undefined)
                : 'TY',
            },
          ];
        }),
      ).values(),
    );

    return {
      students,
      sessions: filteredSessions,
      availableClasses,
    };
  },

  async getAttendanceAndMarksReport(
    tenantCtx: TenantContext,
    actor: { role: 'admin' | 'faculty'; facultyId?: string },
    filters: AttendanceAndMarksFilters,
  ) {
    const threshold =
      typeof filters.lowAttendanceThreshold === 'number' &&
      Number.isFinite(filters.lowAttendanceThreshold)
        ? Math.max(0, Math.min(100, filters.lowAttendanceThreshold))
        : 75;

    const [subjects, classes, allAssignments, students] = await Promise.all([
      academicRepository.listSubjects(tenantCtx, { periodId: filters.periodId }),
      academicRepository.listClasses(tenantCtx, { periodId: filters.periodId }),
      facultyRepository.listAssignments(tenantCtx, {
        periodId: filters.periodId,
        status: 'Active',
      }),
      studentRepository.listStudents(tenantCtx, {
        periodId: filters.periodId,
      }),
    ]);

    const subjectById = new Map(subjects.map((s) => [s.id, s]));
    const classById = new Map(classes.map((c) => [c.id, c]));
    const studentById = new Map(students.map((st) => [st.id, st]));

    let scopedAssignments = allAssignments;
    if (actor.role === 'faculty') {
      if (!actor.facultyId) {
        throw new ForbiddenError('Faculty profile is required to view attendance marks');
      }
      scopedAssignments = allAssignments.filter((a) => a.facultyId === actor.facultyId);
      const allowedSubjectIds = new Set(scopedAssignments.map((a) => a.subjectId));
      const allowedClassIds = new Set(scopedAssignments.map((a) => a.classId));

      if (filters.subjectId && !allowedSubjectIds.has(filters.subjectId)) {
        throw new ForbiddenError(
          'You are not authorized to access attendance and marks for this subject',
        );
      }
      if (filters.classId && !allowedClassIds.has(filters.classId)) {
        throw new ForbiddenError(
          'You are not authorized to access attendance and marks for this class',
        );
      }
    }

    const allowedPairKeys = new Set<string>();
    if (actor.role === 'faculty') {
      for (const a of scopedAssignments) {
        allowedPairKeys.add(`${a.subjectId}::${a.classId}`);
      }
    }

    const availableSubjectIds =
      actor.role === 'faculty'
        ? new Set(scopedAssignments.map((a) => a.subjectId))
        : new Set(subjects.map((s) => s.id));
    const availableClassIds =
      actor.role === 'faculty'
        ? new Set(scopedAssignments.map((a) => a.classId))
        : new Set(classes.map((c) => c.id));

    const availableSubjects = subjects
      .filter((s) => availableSubjectIds.has(s.id))
      .map((s) => ({
        id: s.id,
        code: s.code,
        name: s.name,
        department: s.department,
        credits: s.credits,
        plannedLectures: s.plannedLectures,
        assignedClassIds: s.assignedClassIds ?? [],
        status: s.status,
      }));

    const availableClasses = classes
      .filter((c) => availableClassIds.has(c.id))
      .map((c) => ({
        id: c.id,
        name: c.name,
        division: c.division,
        department: c.department,
        academicYear: c.academicYear,
        yearLevel: inferYearLevel(c.name, c.academicYear, c.yearLevel ?? undefined),
      }));

    const availableStudents = students
      .filter((st) => availableClassIds.has(st.classId))
      .sort((a, b) => a.rollNo.localeCompare(b.rollNo))
      .map((st) => ({
        id: st.id,
        rollNo: st.rollNo,
        name: st.name,
        classId: st.classId,
        status: st.status,
      }));

    // Build MongoDB aggregation match filters
    const matchFilter: Record<string, unknown> = scopeFilterByTenant(tenantCtx, {});
    if (filters.periodId) matchFilter.periodId = filters.periodId;
    if (filters.subjectId) matchFilter.subjectId = filters.subjectId;
    if (filters.classId) matchFilter.classId = filters.classId;
    if (filters.startDate || filters.endDate) {
      const dateCond: Record<string, string> = {};
      if (filters.startDate) dateCond.$gte = filters.startDate;
      if (filters.endDate) dateCond.$lte = filters.endDate;
      matchFilter.date = dateCond;
    }

    if (actor.role === 'faculty') {
      const pairOr = scopedAssignments.map((a) => ({
        subjectId: a.subjectId,
        classId: a.classId,
      }));
      if (pairOr.length === 0) {
        return {
          rows: [],
          overallSummary: [],
          subjects: availableSubjects,
          classes: availableClasses,
          students: availableStudents,
          stats: {
            totalRecords: 0,
            totalStudents: 0,
            totalLecturesConducted: 0,
            averagePercentage: 0,
            lowAttendanceCount: 0,
            gradedCount: 0,
            lowAttendanceThreshold: threshold,
          },
          gradingScale: ATTENDANCE_MARKS_SCALE,
        };
      }
      matchFilter.$or = pairOr;
    }

    const recordMatchFilter: Record<string, unknown> = { ...matchFilter };
    if (filters.studentId) {
      recordMatchFilter.studentId = filters.studentId;
    }

    interface SessionAggDoc {
      _id: { subjectId: string; classId: string };
      totalLectures: number;
    }
    interface RecordAggDoc {
      _id: { studentId: string; subjectId: string; classId: string };
      attendedLectures: number;
      recordedLectures: number;
      rollNo: string;
      studentName: string;
    }

    const [sessionAgg, recordAgg] = await Promise.all([
      LectureSessionModel.aggregate<SessionAggDoc>([
        { $match: matchFilter },
        {
          $group: {
            _id: { subjectId: '$subjectId', classId: '$classId' },
            totalLectures: { $sum: 1 },
          },
        },
      ]).exec(),
      AttendanceRecordModel.aggregate<RecordAggDoc>([
        { $match: recordMatchFilter },
        {
          $group: {
            _id: {
              studentId: '$studentId',
              subjectId: '$subjectId',
              classId: '$classId',
            },
            attendedLectures: {
              $sum: { $cond: [{ $eq: ['$outcome', 'Present'] }, 1, 0] },
            },
            recordedLectures: { $sum: 1 },
            rollNo: { $first: '$rollNo' },
            studentName: { $first: '$studentName' },
          },
        },
      ]).exec(),
    ]);

    // Map conducted lectures per (subjectId, classId)
    const conductedByPair = new Map<string, number>();
    for (const s of sessionAgg) {
      const pairKey = `${s._id.subjectId}::${s._id.classId}`;
      conductedByPair.set(pairKey, s.totalLectures);
    }

    // Collect every active (subjectId, classId) pair in scope so zero-lecture subjects still show 0% and null marks
    const scopePairs = new Map<string, { subjectId: string; classId: string }>();
    const addScopePair = (subjectId: string, classId: string) => {
      if (filters.subjectId && subjectId !== filters.subjectId) return;
      if (filters.classId && classId !== filters.classId) return;
      const pairKey = `${subjectId}::${classId}`;
      if (actor.role === 'faculty' && !allowedPairKeys.has(pairKey)) return;
      scopePairs.set(pairKey, { subjectId, classId });
    };

    for (const a of scopedAssignments) {
      addScopePair(a.subjectId, a.classId);
    }
    if (actor.role === 'admin') {
      for (const sub of subjects) {
        for (const cId of sub.assignedClassIds ?? []) {
          addScopePair(sub.id, cId);
        }
      }
    }
    for (const s of sessionAgg) {
      addScopePair(s._id.subjectId, s._id.classId);
    }

    // Index student attendance records by (studentId::subjectId::classId)
    const recordMap = new Map<string, RecordAggDoc>();
    for (const rec of recordAgg) {
      const key = `${rec._id.studentId}::${rec._id.subjectId}::${rec._id.classId}`;
      recordMap.set(key, rec);
    }

    const rowMap = new Map<string, AttendanceAndMarksRow>();

    const upsertRow = (
      studentId: string,
      rollNo: string,
      studentName: string,
      studentStatus: string,
      subjectId: string,
      classId: string,
    ) => {
      const cls = classById.get(classId);
      const sub = subjectById.get(subjectId);
      const division = cls?.division ?? '';
      if (filters.division && filters.division !== 'All' && division !== filters.division) {
        return;
      }
      if (filters.studentId && studentId !== filters.studentId) {
        return;
      }

      const key = `${studentId}::${subjectId}::${classId}`;
      if (rowMap.has(key)) return;

      const pairKey = `${subjectId}::${classId}`;
      const totalLectures = conductedByPair.get(pairKey) ?? 0;
      const rec = recordMap.get(key);
      const attendedLectures = rec?.attendedLectures ?? 0;
      const calc = calculateAttendanceMarks(attendedLectures, totalLectures, threshold);

      rowMap.set(key, {
        key,
        studentId,
        rollNo,
        studentName,
        studentStatus,
        subjectId,
        subjectCode: sub?.code ?? subjectId,
        subjectName: sub?.name ?? 'Unknown Subject',
        classId,
        className: cls?.name ?? classId,
        division,
        ...calc,
      });
    };

    // Seed rows from active students enrolled in each scoped pair's class
    for (const pair of scopePairs.values()) {
      for (const st of students) {
        if (st.classId !== pair.classId) continue;
        if (st.status !== 'Active') continue;
        upsertRow(st.id, st.rollNo, st.name, st.status, pair.subjectId, pair.classId);
      }
    }

    // Preserve historical attendance rows for transferred/inactive students who have recorded attendance
    for (const rec of recordAgg) {
      const st = studentById.get(rec._id.studentId);
      upsertRow(
        rec._id.studentId,
        st?.rollNo ?? rec.rollNo,
        st?.name ?? rec.studentName,
        st?.status ?? 'Active',
        rec._id.subjectId,
        rec._id.classId,
      );
    }

    const searchNormalized = filters.search?.trim().toLowerCase() ?? '';
    const allUnfilteredRows = Array.from(rowMap.values()).sort((a, b) => {
      const rollCmp = a.rollNo.localeCompare(b.rollNo);
      if (rollCmp !== 0) return rollCmp;
      return a.subjectCode.localeCompare(b.subjectCode);
    });

    const rows = allUnfilteredRows.filter((row) => {
      if (searchNormalized) {
        const hay =
          `${row.rollNo} ${row.studentName} ${row.subjectCode} ${row.subjectName} ${row.className}`.toLowerCase();
        if (!hay.includes(searchNormalized)) return false;
      }
      if (filters.lowAttendanceOnly && !row.isLowAttendance) {
        return false;
      }
      return true;
    });

    // Overall summary per student across subjects matching current filters
    const overallStudentMap = new Map<
      string,
      {
        studentId: string;
        rollNo: string;
        studentName: string;
        studentStatus: string;
        classId: string;
        className: string;
        division: string;
        totalLectures: number;
        attendedLectures: number;
        subjectIds: Set<string>;
      }
    >();

    for (const row of allUnfilteredRows) {
      if (searchNormalized) {
        const hay =
          `${row.rollNo} ${row.studentName} ${row.subjectCode} ${row.subjectName} ${row.className}`.toLowerCase();
        if (!hay.includes(searchNormalized)) continue;
      }
      const existing = overallStudentMap.get(row.studentId);
      if (existing) {
        existing.totalLectures += row.totalLectures;
        existing.attendedLectures += row.attendedLectures;
        existing.subjectIds.add(row.subjectId);
      } else {
        overallStudentMap.set(row.studentId, {
          studentId: row.studentId,
          rollNo: row.rollNo,
          studentName: row.studentName,
          studentStatus: row.studentStatus,
          classId: row.classId,
          className: row.className,
          division: row.division,
          totalLectures: row.totalLectures,
          attendedLectures: row.attendedLectures,
          subjectIds: new Set([row.subjectId]),
        });
      }
    }

    const overallSummary: StudentOverallMarksSummary[] = Array.from(overallStudentMap.values())
      .sort((a, b) => a.rollNo.localeCompare(b.rollNo))
      .map((item) => {
        const calc = calculateAttendanceMarks(item.attendedLectures, item.totalLectures, threshold);
        return {
          studentId: item.studentId,
          rollNo: item.rollNo,
          studentName: item.studentName,
          studentStatus: item.studentStatus,
          classId: item.classId,
          className: item.className,
          division: item.division,
          subjectsCount: item.subjectIds.size,
          ...calc,
        };
      })
      .filter((item) => !filters.lowAttendanceOnly || item.isLowAttendance);

    // Aggregate high-level stats across displayed rows
    let totalLecturesConducted = 0;
    const seenPairs = new Set<string>();
    let gradedPctSum = 0;
    let gradedCount = 0;
    let lowAttendanceCount = 0;

    for (const row of rows) {
      const pKey = `${row.subjectId}::${row.classId}`;
      if (!seenPairs.has(pKey)) {
        seenPairs.add(pKey);
        totalLecturesConducted += row.totalLectures;
      }
      if (row.hasMarks) {
        gradedPctSum += row.exactPercentage;
        gradedCount += 1;
      }
      if (row.isLowAttendance) {
        lowAttendanceCount += 1;
      }
    }

    const averagePercentage =
      gradedCount > 0 ? Math.round((gradedPctSum / gradedCount) * 100) / 100 : 0;

    return {
      rows,
      overallSummary,
      subjects: availableSubjects,
      classes: availableClasses,
      students: availableStudents,
      stats: {
        totalRecords: rows.length,
        totalStudents: new Set(rows.map((r) => r.studentId)).size,
        totalLecturesConducted,
        averagePercentage,
        lowAttendanceCount,
        gradedCount,
        lowAttendanceThreshold: threshold,
      },
      gradingScale: ATTENDANCE_MARKS_SCALE,
    };
  },

  async logExport(
    tenantCtx: TenantContext,
    actor: AuditActor,
    input: { reportType: string; rowCount: number; filterSummary: string },
    correlationId: string,
  ): Promise<void> {
    await auditService.recordEvent({
      tenantId: tenantCtx.tenantId,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role === 'admin' ? 'College Admin' : 'Faculty',
      action: 'Report Exported',
      entityType: 'ReportExport',
      entityId: 'EXPORT-CSV',
      beforeSummary: 'On-screen view',
      afterSummary: `${input.reportType} (${input.rowCount} rows CSV)`,
      reason: input.filterSummary,
      correlationId,
      outcome: 'success',
    });
  },

  async exportTenantBackup(tenantCtx: TenantContext, actor: AuditActor, correlationId: string) {
    const [
      institution,
      periods,
      classes,
      subjects,
      facultyDocs,
      assignments,
      students,
      sessions,
      auditEvents,
      supportTickets,
    ] = await Promise.all([
      tenantService.getCurrentTenant(tenantCtx),
      academicRepository.listPeriods(tenantCtx),
      academicRepository.listClasses(tenantCtx),
      academicRepository.listSubjects(tenantCtx),
      facultyRepository.listFaculty(tenantCtx),
      facultyRepository.listAssignments(tenantCtx),
      studentRepository.listStudents(tenantCtx),
      attendanceRepository
        .listSessions(tenantCtx)
        .then((s) => attendanceService.hydrateSessions(tenantCtx, s)),
      auditService.listEvents(tenantCtx, { limit: 200 }),
      supportRepository.listByTenant(tenantCtx),
    ]);

    await auditService.recordEvent({
      tenantId: tenantCtx.tenantId,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role === 'admin' ? 'College Admin' : actor.role,
      action: 'Report Exported',
      entityType: 'TenantBackup',
      entityId: tenantCtx.tenantId,
      beforeSummary: 'Institutional Snapshot',
      afterSummary: `Exported ${sessions.length} sessions, ${students.length} students`,
      reason: 'Full tenant JSON backup exported by administrator',
      correlationId,
      outcome: 'success',
    });

    return {
      exportedAt: new Date().toISOString(),
      schemaVersion: '1.0',
      institution,
      periods,
      classes,
      subjects,
      faculty: facultyDocs.map((m) => ({
        id: m.facultyId ?? m._id.toString(),
        employeeId: m.employeeId,
        name: m.userId.name,
        email: m.userId.email,
        department: m.department,
        title: m.title,
        ...(m.mobile ? { mobile: m.mobile } : {}),
        status: m.status,
      })),
      assignments,
      students,
      sessions,
      auditEvents,
      supportTickets,
    };
  },

  async restoreTenantBackup(
    tenantCtx: TenantContext,
    payload: {
      confirmRestore: boolean;
      institution?: { tenantId?: string };
      periods?: Array<Record<string, unknown>>;
      classes?: Array<Record<string, unknown>>;
      subjects?: Array<Record<string, unknown>>;
      assignments?: Array<Record<string, unknown>>;
      students?: Array<Record<string, unknown>>;
      sessions?: Array<Record<string, unknown>>;
      supportTickets?: Array<Record<string, unknown>>;
    },
    actor: AuditActor,
    correlationId: string,
  ) {
    if (!payload.confirmRestore) {
      throw new BadRequestError('Restore confirmation (confirmRestore: true) is required.');
    }

    if (
      payload.institution?.tenantId &&
      payload.institution.tenantId.toUpperCase() !== tenantCtx.tenantId.toUpperCase()
    ) {
      throw new BadRequestError(
        `Backup belongs to institution "${payload.institution.tenantId}", which does not match "${tenantCtx.tenantId}".`,
      );
    }

    const scoped = scopeFilterByTenant(tenantCtx, {});
    const counts = {
      periods: 0,
      classes: 0,
      subjects: 0,
      assignments: 0,
      students: 0,
      sessions: 0,
      supportTickets: 0,
    };

    for (const p of payload.periods ?? []) {
      const id = String(p.id ?? '');
      if (!id) continue;
      await AcademicPeriodModel.findOneAndUpdate(
        scopeFilterByTenant(tenantCtx, { id }),
        {
          $set: {
            tenantId: scoped.tenantId,
            id,
            name: String(p.name ?? 'Restored Period'),
            code: String(p.code ?? id).toUpperCase(),
            startDate: String(p.startDate ?? ''),
            endDate: String(p.endDate ?? ''),
            status: (p.status as string) ?? 'Draft',
          },
        },
        { upsert: true },
      ).exec();
      counts.periods += 1;
    }

    for (const c of payload.classes ?? []) {
      const id = String(c.id ?? '');
      if (!id) continue;
      const name = String(c.name ?? 'Class');
      const division = String(c.division ?? 'A');
      await ClassDivisionModel.findOneAndUpdate(
        scopeFilterByTenant(tenantCtx, { id }),
        {
          $set: {
            tenantId: scoped.tenantId,
            id,
            periodId: String(c.periodId ?? ''),
            name,
            division,
            normalizedName: name.trim().toLowerCase(),
            normalizedDivision: division.trim().toLowerCase(),
            department: String(c.department ?? 'General'),
            academicYear: String(c.academicYear ?? ''),
            ...(c.yearLevel ? { yearLevel: String(c.yearLevel) } : {}),
            coordinatorName: String(c.coordinatorName ?? 'Coordinator'),
            status: (c.status as string) ?? 'Active',
          },
        },
        { upsert: true },
      ).exec();
      counts.classes += 1;
    }

    for (const s of payload.subjects ?? []) {
      const id = String(s.id ?? '');
      if (!id) continue;
      await SubjectModel.findOneAndUpdate(
        scopeFilterByTenant(tenantCtx, { id }),
        {
          $set: {
            tenantId: scoped.tenantId,
            id,
            periodId: String(s.periodId ?? ''),
            code: String(s.code ?? id).toUpperCase(),
            name: String(s.name ?? 'Subject'),
            department: String(s.department ?? 'General'),
            credits: Number(s.credits ?? 0),
            plannedLectures: Number(s.plannedLectures ?? 0),
            assignedClassIds: Array.isArray(s.assignedClassIds) ? s.assignedClassIds : [],
            status: (s.status as string) ?? 'Active',
          },
        },
        { upsert: true },
      ).exec();
      counts.subjects += 1;
    }

    for (const a of payload.assignments ?? []) {
      const id = String(a.id ?? '');
      if (!id) continue;
      await FacultyAssignmentModel.findOneAndUpdate(
        scopeFilterByTenant(tenantCtx, { id }),
        {
          $set: {
            tenantId: scoped.tenantId,
            id,
            periodId: String(a.periodId ?? ''),
            facultyId: String(a.facultyId ?? ''),
            subjectId: String(a.subjectId ?? ''),
            classId: String(a.classId ?? ''),
            room: String(a.room ?? 'Room'),
            timeSlot: String(a.timeSlot ?? '09:00 AM'),
            status: (a.status as string) ?? 'Active',
            effectiveDate: String(a.effectiveDate ?? new Date().toISOString().slice(0, 10)),
          },
        },
        { upsert: true },
      ).exec();
      counts.assignments += 1;
    }

    for (const st of payload.students ?? []) {
      const id = String(st.id ?? '');
      if (!id) continue;
      await StudentModel.findOneAndUpdate(
        scopeFilterByTenant(tenantCtx, { id }),
        {
          $set: {
            tenantId: scoped.tenantId,
            id,
            rollNo: String(st.rollNo ?? id).toUpperCase(),
            name: String(st.name ?? 'Student'),
            email: String(st.email ?? '').toLowerCase(),
            parentName: String(st.parentName ?? ''),
            parentMobile: String(st.parentMobile ?? ''),
            classId: String(st.classId ?? ''),
            periodId: String(st.periodId ?? ''),
            status: (st.status as string) ?? 'Active',
            statusNote: String(st.statusNote ?? 'Restored from backup'),
            effectiveDate: String(st.effectiveDate ?? new Date().toISOString().slice(0, 10)),
          },
        },
        { upsert: true },
      ).exec();
      counts.students += 1;
    }

    for (const ses of payload.sessions ?? []) {
      const id = String(ses.id ?? '');
      if (!id) continue;
      await LectureSessionModel.findOneAndUpdate(
        scopeFilterByTenant(tenantCtx, { id }),
        {
          $set: {
            tenantId: scoped.tenantId,
            id,
            sessionKey: String(ses.sessionKey ?? id),
            idempotencyKey: String(ses.idempotencyKey ?? id),
            periodId: String(ses.periodId ?? ''),
            assignmentId: String(ses.assignmentId ?? ''),
            facultyId: String(ses.facultyId ?? ''),
            facultyName: String(ses.facultyName ?? ''),
            subjectId: String(ses.subjectId ?? ''),
            subjectCode: String(ses.subjectCode ?? ''),
            subjectName: String(ses.subjectName ?? ''),
            classId: String(ses.classId ?? ''),
            className: String(ses.className ?? ''),
            date: String(ses.date ?? ''),
            timeSlot: String(ses.timeSlot ?? ''),
            room: String(ses.room ?? ''),
            status: (ses.status as string) ?? 'Saved',
            submittedAt: String(ses.submittedAt ?? new Date().toISOString()),
            updatedAtIso: String(ses.updatedAt ?? ses.updatedAtIso ?? new Date().toISOString()),
          },
        },
        { upsert: true },
      ).exec();

      const snapshot = Array.isArray(ses.rosterSnapshot)
        ? (ses.rosterSnapshot as Array<Record<string, unknown>>)
        : [];
      for (const row of snapshot) {
        const studentId = String(row.studentId ?? '');
        if (!studentId) continue;
        await AttendanceRecordModel.findOneAndUpdate(
          scopeFilterByTenant(tenantCtx, { sessionId: id, studentId }),
          {
            $set: {
              tenantId: scoped.tenantId,
              sessionId: id,
              studentId,
              rollNo: String(row.rollNo ?? '').toUpperCase(),
              studentName: String(row.studentName ?? ''),
              studentStatusAtTime: (row.studentStatusAtTime as string) ?? 'Active',
              outcome: (row.outcome as string) ?? 'Present',
              periodId: String(ses.periodId ?? ''),
              classId: String(ses.classId ?? ''),
              subjectId: String(ses.subjectId ?? ''),
              facultyId: String(ses.facultyId ?? ''),
              date: String(ses.date ?? ''),
            },
          },
          { upsert: true },
        ).exec();
      }
      counts.sessions += 1;
    }

    for (const tk of payload.supportTickets ?? []) {
      const id = String(tk.id ?? '');
      if (!id) continue;
      await SupportTicketModel.findOneAndUpdate(
        scopeFilterByTenant(tenantCtx, { id }),
        {
          $set: {
            tenantId: scoped.tenantId,
            id,
            actorId: String(tk.actorId ?? actor.id),
            actorName: String(tk.actorName ?? actor.name),
            role: (tk.role as string) ?? 'admin',
            category: String(tk.category ?? 'General'),
            description: String(tk.description ?? ''),
            status: (tk.status as string) ?? 'Open',
            createdAtIso: String(tk.createdAt ?? tk.createdAtIso ?? new Date().toISOString()),
          },
        },
        { upsert: true },
      ).exec();
      counts.supportTickets += 1;
    }

    await auditService.recordEvent({
      tenantId: tenantCtx.tenantId,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role === 'admin' ? 'College Admin' : actor.role,
      action: 'Academic Setup Changed',
      entityType: 'TenantRestore',
      entityId: tenantCtx.tenantId,
      beforeSummary: 'Backup Snapshot Uploaded',
      afterSummary: `Restored ${counts.students} students, ${counts.sessions} sessions`,
      reason: 'Authorized tenant JSON backup restore executed by administrator',
      correlationId,
      outcome: 'success',
    });

    return {
      restored: true,
      counts,
    };
  },
};
