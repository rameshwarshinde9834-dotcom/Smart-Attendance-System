import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '@/common/errors.js';
import type { TenantContext } from '@/common/tenantContext.js';
import { academicRepository } from '@/modules/academic/academic.repository.js';
import type { AuditActor } from '@/modules/academic/academic.service.js';
import { auditService } from '@/modules/audit/audit.service.js';
import type { MembershipRole } from '@/modules/auth/membership.model.js';
import { facultyRepository } from '@/modules/faculty/faculty.repository.js';
import type { StudentDocument, StudentStatus } from '@/modules/students/student.model.js';
import { studentRepository } from '@/modules/students/student.repository.js';
import {
  importStudentRowSchema,
  type CreateStudentDto,
  type ImportStudentCommitDto,
  type ImportStudentRowDto,
  type UpdateStudentDto,
} from '@/modules/students/student.schema.js';

export interface StudentView {
  id: string;
  rollNo: string;
  name: string;
  email: string;
  parentName: string;
  parentMobile: string;
  classId: string;
  periodId: string;
  status: StudentStatus;
  statusNote: string;
  effectiveDate: string;
}

export interface StudentCsvPreviewRow {
  rowNumber: number;
  raw: string[];
  parsed?: ImportStudentRowDto;
  status: 'valid' | 'duplicate' | 'error';
  message: string;
}

export interface StudentCsvPreviewResult {
  headersValid: boolean;
  missingHeaders: string[];
  rows: StudentCsvPreviewRow[];
  validCount: number;
  duplicateCount: number;
  errorCount: number;
}

function toStudentView(doc: StudentDocument): StudentView {
  return {
    id: doc.id,
    rollNo: doc.rollNo,
    name: doc.name,
    email: doc.email,
    parentName: doc.parentName ?? '',
    parentMobile: doc.parentMobile ?? '',
    classId: doc.classId,
    periodId: doc.periodId,
    status: doc.status,
    statusNote: doc.statusNote,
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

export const studentService = {
  async listStudents(
    tenantCtx: TenantContext,
    actorRole: MembershipRole,
    actorFacultyId?: string,
    filters: { periodId?: string; classId?: string; status?: StudentStatus } = {},
  ): Promise<StudentView[]> {
    if (actorRole === 'faculty') {
      if (!actorFacultyId) {
        return [];
      }

      const activeAssignments = await facultyRepository.listAssignments(tenantCtx, {
        facultyId: actorFacultyId,
        status: 'Active',
        ...(filters.periodId ? { periodId: filters.periodId } : {}),
      });

      const assignedClassIds = Array.from(new Set(activeAssignments.map((a) => a.classId)));
      if (assignedClassIds.length === 0) {
        return [];
      }

      if (filters.classId && !assignedClassIds.includes(filters.classId)) {
        throw new ForbiddenError('You can only view student rosters for your assigned classes');
      }

      // PRD FR-STU-05: Faculty only view active students in assigned classes
      const docs = await studentRepository.listStudents(tenantCtx, {
        periodId: filters.periodId,
        classId: filters.classId,
        classIds: assignedClassIds,
        status: 'Active',
      });
      return docs.map(toStudentView);
    }

    const docs = await studentRepository.listStudents(tenantCtx, filters);
    return docs.map(toStudentView);
  },

  async createStudent(
    tenantCtx: TenantContext,
    dto: CreateStudentDto,
    actor: AuditActor,
    correlationId: string,
  ): Promise<StudentView> {
    const [period, classDiv] = await Promise.all([
      academicRepository.findPeriodById(tenantCtx, dto.periodId),
      academicRepository.findClassById(tenantCtx, dto.classId),
    ]);

    if (!period) {
      throw new NotFoundError('Academic period not found in this institution');
    }
    if (period.status === 'Archived') {
      throw new ConflictError('Cannot enroll students into an archived academic period');
    }
    if (!classDiv) {
      throw new NotFoundError('Class division not found in this institution');
    }
    if (classDiv.periodId !== dto.periodId) {
      throw new BadRequestError(
        'Selected class division does not belong to the selected academic period',
      );
    }

    const existing = await studentRepository.findStudentByRollNo(
      tenantCtx,
      dto.periodId,
      dto.rollNo,
    );
    if (existing) {
      throw new ConflictError(`Roll No "${dto.rollNo}" already exists in ${period.name}`);
    }

    const today = new Date().toISOString().slice(0, 10);
    let created: StudentDocument;
    try {
      created = await studentRepository.createStudent(tenantCtx, {
        ...dto,
        effectiveDate: today,
      });
    } catch (error) {
      if (isMongoDuplicateKeyError(error)) {
        throw new ConflictError(`Roll No "${dto.rollNo}" already exists in ${period.name}`);
      }
      throw error;
    }

    await auditService.recordEvent({
      tenantId: tenantCtx.tenantId,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role === 'admin' ? 'College Admin' : actor.role,
      action: 'Student Updated',
      entityType: 'Student',
      entityId: created.id,
      beforeSummary: 'None',
      afterSummary: `${created.rollNo} · ${created.name} (${created.status})`,
      reason: 'Added student to class roster',
      correlationId,
      outcome: 'success',
    });

    return toStudentView(created);
  },

  async updateStudent(
    tenantCtx: TenantContext,
    studentId: string,
    dto: UpdateStudentDto,
    actor: AuditActor,
    correlationId: string,
  ): Promise<StudentView> {
    const existing = await studentRepository.findStudentById(tenantCtx, studentId);
    if (!existing) {
      throw new NotFoundError('Student record not found');
    }

    if (dto.classId && dto.classId !== existing.classId) {
      const targetClass = await academicRepository.findClassById(tenantCtx, dto.classId);
      if (!targetClass) {
        throw new NotFoundError('Target class division not found in this institution');
      }
      if (targetClass.periodId !== existing.periodId) {
        throw new BadRequestError('Target class division must belong to the same academic period');
      }
    }

    const shouldBumpEffectiveDate =
      (dto.status !== undefined && dto.status !== existing.status) ||
      (dto.classId !== undefined && dto.classId !== existing.classId);

    const updated = await studentRepository.updateStudent(tenantCtx, studentId, {
      name: dto.name,
      email: dto.email,
      parentName: dto.parentName,
      parentMobile: dto.parentMobile,
      classId: dto.classId,
      status: dto.status,
      statusNote: dto.statusNote,
      ...(shouldBumpEffectiveDate ? { effectiveDate: new Date().toISOString().slice(0, 10) } : {}),
    });

    if (!updated) {
      throw new NotFoundError('Student record not found');
    }

    await auditService.recordEvent({
      tenantId: tenantCtx.tenantId,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role === 'admin' ? 'College Admin' : actor.role,
      action: 'Student Updated',
      entityType: 'Student',
      entityId: updated.id,
      beforeSummary: `${existing.status} (${existing.classId})`,
      afterSummary: `${updated.status} (${updated.classId})`,
      reason: dto.reason?.trim() || dto.statusNote?.trim() || 'Updated student roster details',
      correlationId,
      outcome: 'success',
    });

    return toStudentView(updated);
  },

  async previewStudentCsv(
    tenantCtx: TenantContext,
    periodId: string,
    csvText: string,
  ): Promise<StudentCsvPreviewResult> {
    const lines = csvText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    if (lines.length === 0) {
      return {
        headersValid: false,
        missingHeaders: ['Roll No', 'Name'],
        rows: [],
        validCount: 0,
        duplicateCount: 0,
        errorCount: 0,
      };
    }

    const headerCells = parseCsvLine(lines[0]!).map((h) => h.toLowerCase());
    const rollIdx = headerCells.findIndex(
      (h) => h === 'roll no' || h === 'rollno' || h === 'roll' || h === 'student id',
    );
    const nameIdx = headerCells.findIndex(
      (h) => h === 'name' || h === 'student name' || h === 'full name',
    );
    const emailIdx = headerCells.findIndex((h) => h === 'email' || h === 'student email');
    const parentNameIdx = headerCells.findIndex(
      (h) => h === 'parent name' || h === 'parentname' || h === 'guardian name',
    );
    const parentMobileIdx = headerCells.findIndex(
      (h) =>
        h === 'parent mobile' ||
        h === 'parent mobile number' ||
        h === 'parent phone' ||
        h === 'mobile',
    );
    const statusIdx = headerCells.findIndex((h) => h === 'status');

    const missingHeaders: string[] = [];
    if (rollIdx === -1) missingHeaders.push('Roll No');
    if (nameIdx === -1) missingHeaders.push('Name');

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

    const existingStudents = await studentRepository.listStudents(tenantCtx, { periodId });
    const existingRolls = new Set(existingStudents.map((s) => s.rollNo.toUpperCase()));
    const seenInFile = new Set<string>();

    const rows: StudentCsvPreviewRow[] = [];
    let validCount = 0;
    let duplicateCount = 0;
    let errorCount = 0;

    for (let i = 1; i < lines.length; i += 1) {
      const cells = parseCsvLine(lines[i]!);
      const rawStatus = statusIdx !== -1 && cells[statusIdx] ? cells[statusIdx]! : 'Active';
      const normalizedStatus: StudentStatus | string =
        rawStatus.toLowerCase() === 'transferred'
          ? 'Transferred'
          : rawStatus.toLowerCase() === 'inactive'
            ? 'Inactive'
            : rawStatus.toLowerCase() === 'active'
              ? 'Active'
              : rawStatus;

      const validated = importStudentRowSchema.safeParse({
        rollNo: cells[rollIdx] ?? '',
        name: cells[nameIdx] ?? '',
        email: emailIdx !== -1 ? (cells[emailIdx] ?? '') : '',
        parentName: parentNameIdx !== -1 ? (cells[parentNameIdx] ?? '') : '',
        parentMobile: parentMobileIdx !== -1 ? (cells[parentMobileIdx] ?? '') : '',
        status: normalizedStatus,
      });

      if (!validated.success) {
        errorCount += 1;
        rows.push({
          rowNumber: i + 1,
          raw: cells,
          status: 'error',
          message: validated.error.issues.map((iss) => iss.message).join('; '),
        });
        continue;
      }

      const candidate = validated.data;
      if (existingRolls.has(candidate.rollNo) || seenInFile.has(candidate.rollNo)) {
        duplicateCount += 1;
        rows.push({
          rowNumber: i + 1,
          raw: cells,
          parsed: candidate,
          status: 'duplicate',
          message: `Existing or duplicate Roll No (${candidate.rollNo})`,
        });
        seenInFile.add(candidate.rollNo);
        continue;
      }

      seenInFile.add(candidate.rollNo);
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

  async importStudents(
    tenantCtx: TenantContext,
    dto: ImportStudentCommitDto,
    actor: AuditActor,
    correlationId: string,
  ): Promise<{
    created: number;
    updated: number;
    skipped: number;
    failed: number;
    students: StudentView[];
  }> {
    const [period, classDiv] = await Promise.all([
      academicRepository.findPeriodById(tenantCtx, dto.periodId),
      academicRepository.findClassById(tenantCtx, dto.classId),
    ]);

    if (!period) {
      throw new NotFoundError('Academic period not found in this institution');
    }
    if (period.status === 'Archived') {
      throw new ConflictError('Cannot import students into an archived academic period');
    }
    if (!classDiv) {
      throw new NotFoundError('Class division not found in this institution');
    }
    if (classDiv.periodId !== dto.periodId) {
      throw new BadRequestError(
        'Selected class division does not belong to the selected academic period',
      );
    }

    let candidates: ImportStudentRowDto[] = [];
    let failed = 0;

    if (dto.csvText !== undefined) {
      const preview = await this.previewStudentCsv(tenantCtx, dto.periodId, dto.csvText);
      if (!preview.headersValid) {
        throw new BadRequestError(
          `CSV missing required headers: ${preview.missingHeaders.join(', ')}`,
          { missingHeaders: preview.missingHeaders },
        );
      }
      candidates = preview.rows
        .filter((r) => (r.status === 'valid' || r.status === 'duplicate') && r.parsed)
        .map((r) => r.parsed!);
      failed += preview.errorCount;
    } else if (dto.rows !== undefined) {
      candidates = dto.rows;
    }

    const today = new Date().toISOString().slice(0, 10);
    let created = 0;
    let updated = 0;
    let skipped = 0;
    const seenInBatch = new Set<string>();

    for (const row of candidates) {
      if (seenInBatch.has(row.rollNo)) {
        skipped += 1;
        continue;
      }
      seenInBatch.add(row.rollNo);

      const existing = await studentRepository.findStudentByRollNo(
        tenantCtx,
        dto.periodId,
        row.rollNo,
      );

      if (existing) {
        if (dto.duplicatePolicy === 'update') {
          await studentRepository.updateStudent(tenantCtx, existing.id, {
            name: row.name,
            email: row.email,
            parentName: row.parentName,
            parentMobile: row.parentMobile,
            classId: dto.classId,
            status: row.status,
            statusNote: 'CSV bulk import update',
            effectiveDate: today,
          });
          updated += 1;
        } else {
          skipped += 1;
        }
      } else {
        await studentRepository.createStudent(tenantCtx, {
          rollNo: row.rollNo,
          name: row.name,
          email: row.email,
          parentName: row.parentName,
          parentMobile: row.parentMobile,
          classId: dto.classId,
          periodId: dto.periodId,
          status: row.status,
          statusNote: 'CSV bulk import',
          effectiveDate: today,
        });
        created += 1;
      }
    }

    const updatedRoster = await studentRepository.listStudents(tenantCtx, {
      periodId: dto.periodId,
    });

    await auditService.recordEvent({
      tenantId: tenantCtx.tenantId,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role === 'admin' ? 'College Admin' : actor.role,
      action: 'Roster Imported',
      entityType: 'ClassDivision',
      entityId: classDiv.id,
      beforeSummary: `Policy=${dto.duplicatePolicy}`,
      afterSummary: `Created ${created}, Updated ${updated}, Skipped ${skipped}, Failed ${failed}`,
      reason: `CSV import: ${created} created, ${updated} updated, ${skipped} skipped, ${failed} failed`,
      correlationId,
      outcome: 'success',
    });

    return {
      created,
      updated,
      skipped,
      failed,
      students: updatedRoster.map(toStudentView),
    };
  },
};
