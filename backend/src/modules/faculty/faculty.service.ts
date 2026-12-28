import { randomBytes } from 'node:crypto';
import { BadRequestError, ConflictError, NotFoundError } from '@/common/errors.js';
import type { TenantContext } from '@/common/tenantContext.js';
import { academicRepository } from '@/modules/academic/academic.repository.js';
import type { AuditActor } from '@/modules/academic/academic.service.js';
import { auditService } from '@/modules/audit/audit.service.js';
import { authRepository, type PopulatedMembership } from '@/modules/auth/auth.repository.js';
import type { MembershipRole } from '@/modules/auth/membership.model.js';
import { hashPassword } from '@/modules/auth/password.js';
import { facultyRepository } from '@/modules/faculty/faculty.repository.js';
import {
  importFacultyRowSchema,
  type CreateAssignmentDto,
  type CreateFacultyDto,
  type ImportFacultyCommitDto,
  type ImportFacultyRowDto,
  type UpdateFacultyDto,
  type UpdateFacultyStatusDto,
} from '@/modules/faculty/faculty.schema.js';
import type {
  FacultyAssignmentDocument,
  FacultyAssignmentStatus,
} from '@/modules/faculty/facultyAssignment.model.js';

export interface FacultyMemberView {
  id: string;
  userId: string;
  employeeId: string;
  name: string;
  email: string;
  department: string;
  title: string;
  mobile?: string;
  status: 'Active' | 'Deactivated';
  avatarUrl?: string;
}

export interface FacultyAssignmentView {
  id: string;
  periodId: string;
  facultyId: string;
  subjectId: string;
  classId: string;
  room: string;
  timeSlot: string;
  status: FacultyAssignmentStatus;
  effectiveDate: string;
}

export interface FacultyCsvPreviewRow {
  rowNumber: number;
  raw: string[];
  parsed?: ImportFacultyRowDto;
  status: 'valid' | 'duplicate' | 'error';
  message: string;
}

export interface FacultyCsvPreviewResult {
  headersValid: boolean;
  missingHeaders: string[];
  rows: FacultyCsvPreviewRow[];
  validCount: number;
  duplicateCount: number;
  errorCount: number;
}

function toFacultyView(membership: PopulatedMembership): FacultyMemberView {
  return {
    id: membership.facultyId ?? membership._id.toString(),
    userId: membership.userId._id.toString(),
    employeeId: membership.employeeId ?? '',
    name: membership.userId.name,
    email: membership.userId.email,
    department: membership.department ?? 'General',
    title: membership.title,
    ...(membership.mobile ? { mobile: membership.mobile } : {}),
    status: membership.status === 'Active' ? 'Active' : 'Deactivated',
    ...(membership.userId.avatarUrl ? { avatarUrl: membership.userId.avatarUrl } : {}),
  };
}

function toAssignmentView(doc: FacultyAssignmentDocument): FacultyAssignmentView {
  return {
    id: doc.id,
    periodId: doc.periodId,
    facultyId: doc.facultyId,
    subjectId: doc.subjectId,
    classId: doc.classId,
    room: doc.room,
    timeSlot: doc.timeSlot,
    status: doc.status,
    effectiveDate: doc.effectiveDate,
  };
}

function isMongoDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 11000
  );
}

function generateTemporaryPassword(): string {
  return `Tmp#${randomBytes(6).toString('base64url')}`;
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export const facultyService = {
  async getOverview(
    tenantCtx: TenantContext,
    actorRole: MembershipRole,
    actorFacultyId?: string,
    periodId?: string,
  ): Promise<{ faculty: FacultyMemberView[]; assignments: FacultyAssignmentView[] }> {
    if (actorRole === 'faculty') {
      if (!actorFacultyId) {
        return { faculty: [], assignments: [] };
      }
      const [ownProfile, ownAssignments] = await Promise.all([
        facultyRepository.findFacultyByFacultyId(tenantCtx, actorFacultyId),
        facultyRepository.listAssignments(tenantCtx, {
          facultyId: actorFacultyId,
          status: 'Active',
          ...(periodId ? { periodId } : {}),
        }),
      ]);
      return {
        faculty: ownProfile ? [toFacultyView(ownProfile)] : [],
        assignments: ownAssignments.map(toAssignmentView),
      };
    }

    const [facultyDocs, assignmentDocs] = await Promise.all([
      facultyRepository.listFaculty(tenantCtx),
      facultyRepository.listAssignments(tenantCtx, periodId ? { periodId } : {}),
    ]);

    return {
      faculty: facultyDocs.map(toFacultyView),
      assignments: assignmentDocs.map(toAssignmentView),
    };
  },

  async listFaculty(tenantCtx: TenantContext): Promise<FacultyMemberView[]> {
    const docs = await facultyRepository.listFaculty(tenantCtx);
    return docs.map(toFacultyView);
  },

  async createFaculty(
    tenantCtx: TenantContext,
    dto: CreateFacultyDto,
    actor: AuditActor,
    correlationId: string,
  ): Promise<{ faculty: FacultyMemberView; temporaryPassword?: string }> {
    const existingEmp = await facultyRepository.findFacultyByEmployeeId(tenantCtx, dto.employeeId);
    if (existingEmp) {
      throw new ConflictError(`Employee ID "${dto.employeeId}" already exists in this institution`);
    }

    const existingEmail = await facultyRepository.findUserByEmail(dto.email);
    if (existingEmail) {
      const existingMembership = await facultyRepository.findMembershipForUserInTenant(
        tenantCtx,
        existingEmail._id,
      );
      if (existingMembership) {
        throw new ConflictError(
          `A faculty or user account with email "${dto.email}" already exists`,
        );
      }
      throw new ConflictError(`Email "${dto.email}" is already registered in the platform`);
    }

    const temporaryPassword = dto.password ? undefined : generateTemporaryPassword();
    const rawPassword = dto.password ?? temporaryPassword!;
    const passwordHash = await hashPassword(rawPassword);

    let created: Awaited<ReturnType<typeof facultyRepository.createFacultyAccount>>;
    try {
      created = await facultyRepository.createFacultyAccount(tenantCtx, {
        employeeId: dto.employeeId,
        name: dto.name,
        email: dto.email,
        department: dto.department,
        title: dto.title,
        mobile: dto.mobile,
        passwordHash,
      });
    } catch (error) {
      if (isMongoDuplicateKeyError(error)) {
        throw new ConflictError(
          `Faculty with Employee ID "${dto.employeeId}" or email "${dto.email}" already exists`,
        );
      }
      throw error;
    }

    const view: FacultyMemberView = {
      id: created.membership.facultyId ?? created.membership._id.toString(),
      userId: created.user._id.toString(),
      employeeId: created.membership.employeeId ?? dto.employeeId,
      name: created.user.name,
      email: created.user.email,
      department: created.membership.department ?? dto.department,
      title: created.membership.title,
      ...(created.membership.mobile ? { mobile: created.membership.mobile } : {}),
      status: 'Active',
      ...(created.user.avatarUrl ? { avatarUrl: created.user.avatarUrl } : {}),
    };

    await auditService.recordEvent({
      tenantId: tenantCtx.tenantId,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role === 'admin' ? 'College Admin' : actor.role,
      action: 'Faculty Created',
      entityType: 'Faculty',
      entityId: view.id,
      beforeSummary: 'None',
      afterSummary: `Active · ${view.employeeId} · ${view.department}`,
      reason: 'Provisioned new faculty account',
      correlationId,
      outcome: 'success',
    });

    return {
      faculty: view,
      ...(temporaryPassword ? { temporaryPassword } : {}),
    };
  },

  async updateFaculty(
    tenantCtx: TenantContext,
    facultyId: string,
    dto: UpdateFacultyDto,
    actor: AuditActor,
    correlationId: string,
  ): Promise<FacultyMemberView> {
    const existing = await facultyRepository.findFacultyByFacultyId(tenantCtx, facultyId);
    if (!existing) {
      throw new NotFoundError('Faculty account not found');
    }

    if (dto.email && dto.email !== existing.userId.email) {
      const emailOwner = await facultyRepository.findUserByEmail(dto.email);
      if (emailOwner && emailOwner._id.toString() !== existing.userId._id.toString()) {
        throw new ConflictError(`Email "${dto.email}" is already assigned to another account`);
      }
    }

    let updated: PopulatedMembership | null;
    try {
      updated = await facultyRepository.updateFacultyProfile(
        tenantCtx,
        facultyId,
        existing.userId._id,
        dto,
      );
    } catch (error) {
      if (isMongoDuplicateKeyError(error)) {
        throw new ConflictError(`Email "${dto.email}" is already assigned to another account`);
      }
      throw error;
    }

    if (!updated) {
      throw new NotFoundError('Faculty account not found');
    }

    const view = toFacultyView(updated);

    await auditService.recordEvent({
      tenantId: tenantCtx.tenantId,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role === 'admin' ? 'College Admin' : actor.role,
      action: 'Faculty Updated',
      entityType: 'Faculty',
      entityId: view.id,
      beforeSummary: `${existing.userId.name} · ${existing.department ?? ''} · ${existing.title}`,
      afterSummary: `${view.name} · ${view.department} · ${view.title}`,
      reason: 'Updated faculty profile details',
      correlationId,
      outcome: 'success',
    });

    return view;
  },

  async updateFacultyStatus(
    tenantCtx: TenantContext,
    facultyId: string,
    dto: UpdateFacultyStatusDto,
    actor: AuditActor,
    correlationId: string,
  ): Promise<FacultyMemberView> {
    const existing = await facultyRepository.findFacultyByFacultyId(tenantCtx, facultyId);
    if (!existing) {
      throw new NotFoundError('Faculty account not found');
    }

    const updated = await facultyRepository.updateFacultyStatus(
      tenantCtx,
      facultyId,
      existing.userId._id,
      dto.status,
    );
    if (!updated) {
      throw new NotFoundError('Faculty account not found');
    }

    // FR-FAC-03: Deactivated faculty cannot sign in or continue active sessions
    if (dto.status === 'Deactivated') {
      await authRepository.revokeAllUserSessionsInTenant(
        tenantCtx,
        existing.userId._id,
        'Faculty account deactivated',
      );
    }

    const view = toFacultyView(updated);

    await auditService.recordEvent({
      tenantId: tenantCtx.tenantId,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role === 'admin' ? 'College Admin' : actor.role,
      action: dto.status === 'Deactivated' ? 'Faculty Deactivated' : 'Faculty Reactivated',
      entityType: 'Faculty',
      entityId: view.id,
      beforeSummary: existing.status,
      afterSummary: dto.status,
      reason: dto.reason,
      correlationId,
      outcome: 'success',
    });

    return view;
  },

  async previewFacultyCsv(
    tenantCtx: TenantContext,
    csvText: string,
  ): Promise<FacultyCsvPreviewResult> {
    const lines = csvText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    if (lines.length === 0) {
      return {
        headersValid: false,
        missingHeaders: ['Employee ID', 'Name', 'Email', 'Department'],
        rows: [],
        validCount: 0,
        duplicateCount: 0,
        errorCount: 0,
      };
    }

    const headerCells = parseCsvLine(lines[0]!).map((h) => h.toLowerCase());
    const empIdx = headerCells.findIndex(
      (h) => h === 'employee id' || h === 'employeeid' || h === 'id',
    );
    const nameIdx = headerCells.findIndex((h) => h === 'name' || h === 'full name');
    const emailIdx = headerCells.findIndex((h) => h === 'email' || h === 'institutional email');
    const deptIdx = headerCells.findIndex((h) => h === 'department' || h === 'dept');
    const titleIdx = headerCells.findIndex((h) => h === 'title' || h === 'designation');
    const mobileIdx = headerCells.findIndex(
      (h) => h === 'mobile' || h === 'phone' || h === 'mobile number',
    );
    const subjectIdx = headerCells.findIndex((h) => h === 'subject' || h === 'subject name');
    const creditsIdx = headerCells.findIndex((h) => h === 'credits' || h === 'credit');
    const usernameIdx = headerCells.findIndex((h) => h === 'username' || h === 'user');
    const passwordIdx = headerCells.findIndex((h) => h === 'password');

    const isPhpLegacyFormat = usernameIdx !== -1 || (subjectIdx !== -1 && creditsIdx !== -1);

    const missingHeaders: string[] = [];
    if (isPhpLegacyFormat) {
      if (nameIdx === -1) missingHeaders.push('Name');
      if (usernameIdx === -1 && emailIdx === -1) missingHeaders.push('Username');
    } else {
      if (empIdx === -1) missingHeaders.push('Employee ID');
      if (nameIdx === -1) missingHeaders.push('Name');
      if (emailIdx === -1) missingHeaders.push('Email');
      if (deptIdx === -1) missingHeaders.push('Department');
    }

    if (missingHeaders.length > 0) {
      return {
        headersValid: false,
        missingHeaders,
        rows: [],
        validCount: 0,
        duplicateCount: 0,
        errorCount: 0,
      };
    }

    const existingFaculty = await facultyRepository.listFaculty(tenantCtx);
    const existingEmails = new Set(existingFaculty.map((f) => f.userId.email.toLowerCase()));
    const existingEmployeeIds = new Set(
      existingFaculty
        .map((f) => f.employeeId?.toUpperCase())
        .filter((id): id is string => Boolean(id)),
    );

    const seenEmails = new Set<string>();
    const seenEmployeeIds = new Set<string>();
    const rows: FacultyCsvPreviewRow[] = [];
    let validCount = 0;
    let duplicateCount = 0;
    let errorCount = 0;

    for (let i = 1; i < lines.length; i += 1) {
      const cells = parseCsvLine(lines[i]!);
      const rawUsername = usernameIdx !== -1 ? (cells[usernameIdx] ?? '').trim() : '';
      const rawEmail = emailIdx !== -1 ? (cells[emailIdx] ?? '').trim() : '';
      const derivedEmail =
        rawEmail ||
        (rawUsername.includes('@')
          ? rawUsername
          : rawUsername
            ? `${rawUsername.toLowerCase().replace(/[^a-z0-9._-]/g, '')}@college.edu`
            : '');
      const rawEmpId = empIdx !== -1 ? (cells[empIdx] ?? '').trim() : '';
      const derivedEmpId =
        rawEmpId ||
        (rawUsername
          ? rawUsername
              .split('@')[0]!
              .replace(/[^a-zA-Z0-9._-]/g, '')
              .toUpperCase()
          : '');

      const rawCredits =
        creditsIdx !== -1 && cells[creditsIdx] ? Number(cells[creditsIdx]) : undefined;
      const rawCandidate = {
        employeeId: derivedEmpId,
        name: cells[nameIdx] ?? '',
        email: derivedEmail,
        department: deptIdx !== -1 && cells[deptIdx] ? cells[deptIdx] : 'Academic',
        title: titleIdx !== -1 && cells[titleIdx] ? cells[titleIdx] : 'Assistant Professor',
        ...(mobileIdx !== -1 && cells[mobileIdx] ? { mobile: cells[mobileIdx] } : {}),
        ...(subjectIdx !== -1 && cells[subjectIdx] ? { subjectName: cells[subjectIdx] } : {}),
        ...(rawCredits !== undefined && !Number.isNaN(rawCredits) ? { credits: rawCredits } : {}),
        ...(passwordIdx !== -1 && cells[passwordIdx] ? { password: cells[passwordIdx] } : {}),
      };

      const validated = importFacultyRowSchema.safeParse(rawCandidate);
      if (!validated.success) {
        errorCount += 1;
        const msg = validated.error.issues.map((iss) => iss.message).join('; ');
        rows.push({
          rowNumber: i + 1,
          raw: cells,
          status: 'error',
          message: msg,
        });
        continue;
      }

      const candidate = validated.data;
      const isDuplicate =
        existingEmails.has(candidate.email) ||
        seenEmails.has(candidate.email) ||
        existingEmployeeIds.has(candidate.employeeId) ||
        seenEmployeeIds.has(candidate.employeeId);

      if (isDuplicate) {
        duplicateCount += 1;
        rows.push({
          rowNumber: i + 1,
          raw: cells,
          parsed: candidate,
          status: 'duplicate',
          message: `Duplicate Employee ID or email (${candidate.employeeId})`,
        });
        seenEmails.add(candidate.email);
        seenEmployeeIds.add(candidate.employeeId);
        continue;
      }

      seenEmails.add(candidate.email);
      seenEmployeeIds.add(candidate.employeeId);
      validCount += 1;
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
      errorCount,
    };
  },

  async importFaculty(
    tenantCtx: TenantContext,
    dto: ImportFacultyCommitDto,
    actor: AuditActor,
    correlationId: string,
  ): Promise<{
    created: number;
    skipped: number;
    failed: number;
    faculty: FacultyMemberView[];
  }> {
    let candidates: ImportFacultyRowDto[] = [];
    let skipped = 0;
    let failed = 0;

    if (dto.csvText !== undefined) {
      const preview = await this.previewFacultyCsv(tenantCtx, dto.csvText);
      if (!preview.headersValid) {
        throw new BadRequestError(
          `CSV missing required headers: ${preview.missingHeaders.join(', ')}`,
          { missingHeaders: preview.missingHeaders },
        );
      }
      candidates = preview.rows
        .filter((r) => r.status === 'valid' && r.parsed)
        .map((r) => r.parsed!);
      skipped += preview.duplicateCount;
      failed += preview.errorCount;
    } else if (dto.rows !== undefined) {
      candidates = dto.rows;
    }

    const createdList: FacultyMemberView[] = [];
    const allPeriods = await academicRepository.listPeriods(tenantCtx);
    const activePeriod = allPeriods.find((p) => p.status === 'Active') ?? null;

    for (const row of candidates) {
      const existingEmp = await facultyRepository.findFacultyByEmployeeId(
        tenantCtx,
        row.employeeId,
      );
      const existingUser = await facultyRepository.findUserByEmail(row.email);
      if (existingEmp || existingUser) {
        skipped += 1;
        continue;
      }

      try {
        const passwordHash = await hashPassword(row.password ?? generateTemporaryPassword());
        const created = await facultyRepository.createFacultyAccount(tenantCtx, {
          employeeId: row.employeeId,
          name: row.name,
          email: row.email,
          department: row.department,
          title: row.title,
          mobile: row.mobile,
          passwordHash,
        });

        const facultyView: FacultyMemberView = {
          id: created.membership.facultyId ?? created.membership._id.toString(),
          userId: created.user._id.toString(),
          employeeId: created.membership.employeeId ?? row.employeeId,
          name: created.user.name,
          email: created.user.email,
          department: created.membership.department ?? row.department,
          title: created.membership.title,
          ...(created.membership.mobile ? { mobile: created.membership.mobile } : {}),
          status: 'Active',
          ...(created.user.avatarUrl ? { avatarUrl: created.user.avatarUrl } : {}),
        };
        createdList.push(facultyView);

        // If PHP import specified Subject + Credits, ensure subject exists under active period (1 credit = 15 lectures)
        if (activePeriod && row.subjectName) {
          const credits = row.credits ?? 4;
          const plannedLectures = Math.round(credits * 15);
          const subjects = await academicRepository.listSubjects(tenantCtx, {
            periodId: activePeriod.id,
          });
          let targetSub = subjects.find(
            (s) =>
              s.name.toLowerCase() === row.subjectName!.toLowerCase() ||
              s.code.toLowerCase() === row.subjectName!.toLowerCase(),
          );
          if (!targetSub) {
            const baseCode = row.subjectName
              .replace(/[^a-zA-Z0-9]/g, '')
              .toUpperCase()
              .slice(0, 6);
            const uniqueCode = `${baseCode || 'SUB'}${Math.floor(100 + Math.random() * 899)}`;
            targetSub = await academicRepository.createSubject(tenantCtx, {
              periodId: activePeriod.id,
              code: uniqueCode,
              name: row.subjectName,
              department: row.department,
              credits,
              plannedLectures,
              status: 'Active',
            });
          }

          const activeClasses = await academicRepository.listClasses(tenantCtx, {
            periodId: activePeriod.id,
            status: 'Active',
          });
          const targetClassId = targetSub.assignedClassIds?.[0] ?? activeClasses[0]?.id;
          if (targetClassId) {
            const dupAsg = await facultyRepository.findActiveAssignmentDuplicate(tenantCtx, {
              periodId: activePeriod.id,
              facultyId: facultyView.id,
              subjectId: targetSub.id,
              classId: targetClassId,
            });
            if (!dupAsg) {
              await facultyRepository.createAssignment(tenantCtx, {
                periodId: activePeriod.id,
                facultyId: facultyView.id,
                subjectId: targetSub.id,
                classId: targetClassId,
                room: 'TBD',
                timeSlot: '09:00 AM - 10:00 AM',
                effectiveDate: new Date().toISOString().slice(0, 10),
              });
            }
          }
        }
      } catch (error) {
        if (isMongoDuplicateKeyError(error)) {
          skipped += 1;
        } else {
          failed += 1;
        }
      }
    }

    if (createdList.length > 0) {
      await auditService.recordEvent({
        tenantId: tenantCtx.tenantId,
        actorId: actor.id,
        actorName: actor.name,
        actorRole: actor.role === 'admin' ? 'College Admin' : actor.role,
        action: 'Faculty Created',
        entityType: 'FacultyImport',
        entityId: 'BATCH-FAC',
        beforeSummary: 'Bulk CSV Import',
        afterSummary: `Created ${createdList.length}, Skipped ${skipped}, Failed ${failed}`,
        reason: `Imported ${createdList.length} faculty accounts (${skipped} duplicates skipped, ${failed} failed)`,
        correlationId,
        outcome: 'success',
      });
    }

    return {
      created: createdList.length,
      skipped,
      failed,
      faculty: createdList,
    };
  },

  async listAssignments(
    tenantCtx: TenantContext,
    actorRole: MembershipRole,
    actorFacultyId?: string,
    filters: { facultyId?: string; periodId?: string; status?: FacultyAssignmentStatus } = {},
  ): Promise<FacultyAssignmentView[]> {
    const effectiveFilters =
      actorRole === 'faculty'
        ? {
            facultyId: actorFacultyId ?? '__none__',
            status: 'Active' as const,
            ...(filters.periodId ? { periodId: filters.periodId } : {}),
          }
        : filters;

    const docs = await facultyRepository.listAssignments(tenantCtx, effectiveFilters);
    return docs.map(toAssignmentView);
  },

  async createAssignment(
    tenantCtx: TenantContext,
    dto: CreateAssignmentDto,
    actor: AuditActor,
    correlationId: string,
  ): Promise<FacultyAssignmentView> {
    const [period, faculty, subject, classDiv] = await Promise.all([
      academicRepository.findPeriodById(tenantCtx, dto.periodId),
      facultyRepository.findFacultyByFacultyId(tenantCtx, dto.facultyId),
      academicRepository.findSubjectById(tenantCtx, dto.subjectId),
      academicRepository.findClassById(tenantCtx, dto.classId),
    ]);

    if (!period) {
      throw new NotFoundError('Academic period not found in this institution');
    }
    if (period.status === 'Closed' || period.status === 'Archived') {
      throw new ConflictError(
        'Cannot create teaching assignments under a closed or archived period',
      );
    }

    // PRD FR-SET-04: Only active faculty, subjects and classes can be assigned
    if (!faculty || faculty.status !== 'Active') {
      throw new ConflictError('Only active faculty members can receive new assignments');
    }
    if (!subject || subject.status !== 'Active') {
      throw new ConflictError('Only active subjects can be assigned');
    }
    if (subject.periodId !== dto.periodId) {
      throw new BadRequestError('Selected subject does not belong to the selected academic period');
    }
    if (!classDiv || classDiv.status !== 'Active') {
      throw new ConflictError('Only active class divisions can be assigned');
    }
    if (classDiv.periodId !== dto.periodId) {
      throw new BadRequestError(
        'Selected class division does not belong to the selected academic period',
      );
    }

    const duplicate = await facultyRepository.findActiveAssignmentDuplicate(tenantCtx, {
      periodId: dto.periodId,
      facultyId: dto.facultyId,
      subjectId: dto.subjectId,
      classId: dto.classId,
    });
    if (duplicate) {
      throw new ConflictError(
        'This faculty member already has an active assignment for that subject and class in this period',
      );
    }

    let created: FacultyAssignmentDocument;
    try {
      created = await facultyRepository.createAssignment(tenantCtx, {
        ...dto,
        effectiveDate: new Date().toISOString().slice(0, 10),
      });
    } catch (error) {
      if (isMongoDuplicateKeyError(error)) {
        throw new ConflictError(
          'This faculty member already has an active assignment for that subject and class in this period',
        );
      }
      throw error;
    }

    await auditService.recordEvent({
      tenantId: tenantCtx.tenantId,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role === 'admin' ? 'College Admin' : actor.role,
      action: 'Faculty Assigned',
      entityType: 'FacultyAssignment',
      entityId: created.id,
      beforeSummary: 'Unassigned',
      afterSummary: `${faculty.userId.name} → ${subject.code} (${classDiv.name} - ${classDiv.division}) · ${created.timeSlot}`,
      reason: 'Configured teaching assignment',
      correlationId,
      outcome: 'success',
    });

    return toAssignmentView(created);
  },

  async endAssignment(
    tenantCtx: TenantContext,
    assignmentId: string,
    actor: AuditActor,
    correlationId: string,
  ): Promise<FacultyAssignmentView> {
    const existing = await facultyRepository.findAssignmentById(tenantCtx, assignmentId);
    if (!existing) {
      throw new NotFoundError('Teaching assignment not found');
    }

    if (existing.status === 'Ended') {
      return toAssignmentView(existing);
    }

    const updated = await facultyRepository.endAssignment(tenantCtx, assignmentId);
    if (!updated) {
      throw new NotFoundError('Teaching assignment not found');
    }

    await auditService.recordEvent({
      tenantId: tenantCtx.tenantId,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role === 'admin' ? 'College Admin' : actor.role,
      action: 'Faculty Assigned',
      entityType: 'FacultyAssignment',
      entityId: updated.id,
      beforeSummary: 'Active',
      afterSummary: 'Ended',
      reason: 'Teaching assignment ended; historical sessions preserved',
      correlationId,
      outcome: 'success',
    });

    return toAssignmentView(updated);
  },
};
