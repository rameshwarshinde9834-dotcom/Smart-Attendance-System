import { BadRequestError, ConflictError, NotFoundError } from '@/common/errors.js';
import type { TenantContext } from '@/common/tenantContext.js';
import type {
  CreateAcademicPeriodDto,
  CreateClassDivisionDto,
  CreateSubjectDto,
  UpdateClassDivisionDto,
  UpdateSubjectDto,
} from '@/modules/academic/academic.schema.js';
import { academicRepository } from '@/modules/academic/academic.repository.js';
import type {
  AcademicPeriodDocument,
  AcademicPeriodStatus,
} from '@/modules/academic/academicPeriod.model.js';
import type {
  ActiveStatus,
  ClassDivisionDocument,
} from '@/modules/academic/classDivision.model.js';
import type { SubjectDocument } from '@/modules/academic/subject.model.js';
import { auditService } from '@/modules/audit/audit.service.js';

export interface AcademicPeriodView {
  id: string;
  name: string;
  code: string;
  startDate: string;
  endDate: string;
  status: AcademicPeriodStatus;
}

export interface ClassDivisionView {
  id: string;
  periodId: string;
  name: string;
  division: string;
  department: string;
  academicYear: string;
  yearLevel: 'FY' | 'SY' | 'TY';
  coordinatorName: string;
  status: ActiveStatus;
}

export interface SubjectView {
  id: string;
  periodId: string;
  code: string;
  name: string;
  department: string;
  credits: number;
  plannedLectures: number;
  assignedClassIds: string[];
  status: ActiveStatus;
}

export interface AcademicSetupOverview {
  periods: AcademicPeriodView[];
  classes: ClassDivisionView[];
  subjects: SubjectView[];
}

export interface AuditActor {
  id: string;
  name: string;
  role: string;
}

function toPeriodView(doc: AcademicPeriodDocument): AcademicPeriodView {
  return {
    id: doc.id,
    name: doc.name,
    code: doc.code,
    startDate: doc.startDate,
    endDate: doc.endDate,
    status: doc.status,
  };
}

export function inferYearLevel(
  name: string,
  academicYear: string,
  explicit?: string,
): 'FY' | 'SY' | 'TY' {
  if (explicit === 'FY' || explicit === 'SY' || explicit === 'TY') {
    return explicit;
  }
  const combined = `${name} ${academicYear}`.toUpperCase();
  if (combined.includes('FY') || combined.includes('1ST') || combined.includes('FIRST')) {
    return 'FY';
  }
  if (combined.includes('SY') || combined.includes('2ND') || combined.includes('SECOND')) {
    return 'SY';
  }
  return 'TY';
}

function toClassView(doc: ClassDivisionDocument): ClassDivisionView {
  return {
    id: doc.id,
    periodId: doc.periodId,
    name: doc.name,
    division: doc.division,
    department: doc.department,
    academicYear: doc.academicYear,
    yearLevel: inferYearLevel(doc.name, doc.academicYear, doc.yearLevel ?? undefined),
    coordinatorName: doc.coordinatorName,
    status: doc.status,
  };
}

function toSubjectView(doc: SubjectDocument): SubjectView {
  return {
    id: doc.id,
    periodId: doc.periodId,
    code: doc.code,
    name: doc.name,
    department: doc.department,
    credits: doc.credits,
    plannedLectures: doc.plannedLectures,
    assignedClassIds: Array.isArray(doc.assignedClassIds) ? doc.assignedClassIds : [],
    status: doc.status,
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

export const academicService = {
  async getSetupOverview(
    tenantCtx: TenantContext,
    filters: { periodId?: string } = {},
  ): Promise<AcademicSetupOverview> {
    const [periods, classes, subjects] = await Promise.all([
      academicRepository.listPeriods(tenantCtx),
      academicRepository.listClasses(tenantCtx, filters),
      academicRepository.listSubjects(tenantCtx, filters),
    ]);

    return {
      periods: periods.map(toPeriodView),
      classes: classes.map(toClassView),
      subjects: subjects.map(toSubjectView),
    };
  },

  async listPeriods(tenantCtx: TenantContext): Promise<AcademicPeriodView[]> {
    const docs = await academicRepository.listPeriods(tenantCtx);
    return docs.map(toPeriodView);
  },

  async createPeriod(
    tenantCtx: TenantContext,
    dto: CreateAcademicPeriodDto,
    actor: AuditActor,
    correlationId: string,
  ): Promise<AcademicPeriodView> {
    const existingCode = await academicRepository.findPeriodByCode(tenantCtx, dto.code);
    if (existingCode) {
      throw new ConflictError(`Academic period code "${dto.code}" already exists`);
    }

    const overlapping = await academicRepository.findOverlappingPeriod(
      tenantCtx,
      dto.startDate,
      dto.endDate,
    );
    if (overlapping) {
      throw new ConflictError(
        `Academic period dates overlap with "${overlapping.name}" (${overlapping.startDate} to ${overlapping.endDate})`,
      );
    }

    if (dto.status === 'Active') {
      await academicRepository.closeOtherActivePeriods(tenantCtx);
    }

    let created: AcademicPeriodDocument;
    try {
      created = await academicRepository.createPeriod(tenantCtx, dto);
    } catch (error) {
      if (isMongoDuplicateKeyError(error)) {
        throw new ConflictError(`Academic period code "${dto.code}" already exists`);
      }
      throw error;
    }

    await auditService.recordEvent({
      tenantId: tenantCtx.tenantId,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role === 'admin' ? 'College Admin' : actor.role,
      action: 'Academic Setup Changed',
      entityType: 'AcademicPeriod',
      entityId: created.id,
      beforeSummary: 'None',
      afterSummary: `${created.name} (${created.code}) · ${created.status} (${created.startDate} – ${created.endDate})`,
      reason: 'Created new academic period',
      correlationId,
      outcome: 'success',
    });

    return toPeriodView(created);
  },

  async updatePeriodStatus(
    tenantCtx: TenantContext,
    periodId: string,
    status: AcademicPeriodStatus,
    actor: AuditActor,
    correlationId: string,
  ): Promise<AcademicPeriodView> {
    const existing = await academicRepository.findPeriodById(tenantCtx, periodId);
    if (!existing) {
      throw new NotFoundError('Academic period not found');
    }

    if (status === 'Active') {
      await academicRepository.closeOtherActivePeriods(tenantCtx, periodId);
    }

    const updated = await academicRepository.updatePeriodStatus(tenantCtx, periodId, status);
    if (!updated) {
      throw new NotFoundError('Academic period not found');
    }

    await auditService.recordEvent({
      tenantId: tenantCtx.tenantId,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role === 'admin' ? 'College Admin' : actor.role,
      action: 'Academic Setup Changed',
      entityType: 'AcademicPeriod',
      entityId: updated.id,
      beforeSummary: `${existing.name} (${existing.status})`,
      afterSummary: `${updated.name} (${updated.status})`,
      reason: `Academic period status changed to ${status}`,
      correlationId,
      outcome: 'success',
    });

    return toPeriodView(updated);
  },

  async listClasses(
    tenantCtx: TenantContext,
    filters: { periodId?: string; status?: ActiveStatus } = {},
  ): Promise<ClassDivisionView[]> {
    const docs = await academicRepository.listClasses(tenantCtx, filters);
    return docs.map(toClassView);
  },

  async createClass(
    tenantCtx: TenantContext,
    dto: CreateClassDivisionDto,
    actor: AuditActor,
    correlationId: string,
  ): Promise<ClassDivisionView> {
    const period = await academicRepository.findPeriodById(tenantCtx, dto.periodId);
    if (!period) {
      throw new NotFoundError('Academic period not found in this institution');
    }
    if (period.status === 'Archived') {
      throw new ConflictError('Cannot create classes under an archived academic period');
    }

    if (dto.status === 'Active') {
      const duplicate = await academicRepository.findActiveClassDuplicate(tenantCtx, {
        periodId: dto.periodId,
        name: dto.name,
        division: dto.division,
      });
      if (duplicate) {
        throw new ConflictError(
          `An active class "${dto.name} - ${dto.division}" already exists in ${period.name}`,
        );
      }
    }

    let created: ClassDivisionDocument;
    try {
      created = await academicRepository.createClass(tenantCtx, dto);
    } catch (error) {
      if (isMongoDuplicateKeyError(error)) {
        throw new ConflictError(
          `An active class "${dto.name} - ${dto.division}" already exists in ${period.name}`,
        );
      }
      throw error;
    }

    await auditService.recordEvent({
      tenantId: tenantCtx.tenantId,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role === 'admin' ? 'College Admin' : actor.role,
      action: 'Academic Setup Changed',
      entityType: 'ClassDivision',
      entityId: created.id,
      beforeSummary: 'None',
      afterSummary: `${created.name} - ${created.division} (${created.status}) · ${created.department}`,
      reason: 'Created new class division',
      correlationId,
      outcome: 'success',
    });

    return toClassView(created);
  },

  async updateClass(
    tenantCtx: TenantContext,
    classId: string,
    dto: UpdateClassDivisionDto,
    actor: AuditActor,
    correlationId: string,
  ): Promise<ClassDivisionView> {
    const existing = await academicRepository.findClassById(tenantCtx, classId);
    if (!existing) {
      throw new NotFoundError('Class division not found');
    }

    const nextName = dto.name ?? existing.name;
    const nextDivision = dto.division ?? existing.division;
    const nextStatus = dto.status ?? existing.status;

    if (nextStatus === 'Active') {
      const duplicate = await academicRepository.findActiveClassDuplicate(tenantCtx, {
        periodId: existing.periodId,
        name: nextName,
        division: nextDivision,
        excludeId: classId,
      });
      if (duplicate) {
        throw new ConflictError(
          `An active class "${nextName} - ${nextDivision}" already exists in this academic period`,
        );
      }
    }

    let updated: ClassDivisionDocument | null;
    try {
      updated = await academicRepository.updateClass(tenantCtx, classId, dto);
    } catch (error) {
      if (isMongoDuplicateKeyError(error)) {
        throw new ConflictError(
          `An active class "${nextName} - ${nextDivision}" already exists in this academic period`,
        );
      }
      throw error;
    }

    if (!updated) {
      throw new NotFoundError('Class division not found');
    }

    await auditService.recordEvent({
      tenantId: tenantCtx.tenantId,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role === 'admin' ? 'College Admin' : actor.role,
      action: 'Academic Setup Changed',
      entityType: 'ClassDivision',
      entityId: updated.id,
      beforeSummary: `${existing.name} - ${existing.division} · ${existing.coordinatorName} (${existing.status})`,
      afterSummary: `${updated.name} - ${updated.division} · ${updated.coordinatorName} (${updated.status})`,
      reason:
        dto.status !== undefined && dto.status !== existing.status
          ? `Class division status changed to ${dto.status}`
          : 'Updated class division record',
      correlationId,
      outcome: 'success',
    });

    return toClassView(updated);
  },

  async listSubjects(
    tenantCtx: TenantContext,
    filters: { periodId?: string; status?: ActiveStatus } = {},
  ): Promise<SubjectView[]> {
    const docs = await academicRepository.listSubjects(tenantCtx, filters);
    return docs.map(toSubjectView);
  },

  async createSubject(
    tenantCtx: TenantContext,
    dto: CreateSubjectDto,
    actor: AuditActor,
    correlationId: string,
  ): Promise<SubjectView> {
    const period = await academicRepository.findPeriodById(tenantCtx, dto.periodId);
    if (!period) {
      throw new NotFoundError('Academic period not found in this institution');
    }
    if (period.status === 'Archived') {
      throw new ConflictError('Cannot create subjects under an archived academic period');
    }

    const existingCode = await academicRepository.findSubjectByCode(
      tenantCtx,
      dto.periodId,
      dto.code,
    );
    if (existingCode) {
      throw new ConflictError(`Subject code "${dto.code}" already exists in ${period.name}`);
    }

    if (dto.assignedClassIds && dto.assignedClassIds.length > 0) {
      const classesInPeriod = await academicRepository.listClasses(tenantCtx, {
        periodId: dto.periodId,
      });
      const validIds = new Set(classesInPeriod.map((c) => c.id));
      for (const cid of dto.assignedClassIds) {
        if (!validIds.has(cid)) {
          throw new BadRequestError(`Class division "${cid}" does not belong to ${period.name}`);
        }
      }
    }

    let created: SubjectDocument;
    try {
      created = await academicRepository.createSubject(tenantCtx, dto);
    } catch (error) {
      if (isMongoDuplicateKeyError(error)) {
        throw new ConflictError(`Subject code "${dto.code}" already exists in ${period.name}`);
      }
      throw error;
    }

    await auditService.recordEvent({
      tenantId: tenantCtx.tenantId,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role === 'admin' ? 'College Admin' : actor.role,
      action: 'Academic Setup Changed',
      entityType: 'Subject',
      entityId: created.id,
      beforeSummary: 'None',
      afterSummary: `${created.code}: ${created.name} (${created.credits} Credits / ${created.plannedLectures} Lectures)`,
      reason: 'Created subject record',
      correlationId,
      outcome: 'success',
    });

    return toSubjectView(created);
  },

  async updateSubject(
    tenantCtx: TenantContext,
    subjectId: string,
    dto: UpdateSubjectDto,
    actor: AuditActor,
    correlationId: string,
  ): Promise<SubjectView> {
    const existing = await academicRepository.findSubjectById(tenantCtx, subjectId);
    if (!existing) {
      throw new NotFoundError('Subject not found');
    }

    if (dto.code !== undefined && dto.code !== existing.code) {
      const duplicate = await academicRepository.findSubjectByCode(
        tenantCtx,
        existing.periodId,
        dto.code,
        subjectId,
      );
      if (duplicate) {
        throw new ConflictError(
          `Subject code "${dto.code}" already exists in this academic period`,
        );
      }
    }

    if (dto.assignedClassIds && dto.assignedClassIds.length > 0) {
      const classesInPeriod = await academicRepository.listClasses(tenantCtx, {
        periodId: existing.periodId,
      });
      const validIds = new Set(classesInPeriod.map((c) => c.id));
      for (const cid of dto.assignedClassIds) {
        if (!validIds.has(cid)) {
          throw new BadRequestError(
            `Class division "${cid}" does not belong to the subject's academic period`,
          );
        }
      }
    }

    let updated: SubjectDocument | null;
    try {
      updated = await academicRepository.updateSubject(tenantCtx, subjectId, dto);
    } catch (error) {
      if (isMongoDuplicateKeyError(error)) {
        throw new ConflictError(
          `Subject code "${dto.code ?? existing.code}" already exists in this academic period`,
        );
      }
      throw error;
    }

    if (!updated) {
      throw new NotFoundError('Subject not found');
    }

    await auditService.recordEvent({
      tenantId: tenantCtx.tenantId,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role === 'admin' ? 'College Admin' : actor.role,
      action: 'Academic Setup Changed',
      entityType: 'Subject',
      entityId: updated.id,
      beforeSummary: `${existing.code}: ${existing.name} (${existing.status})`,
      afterSummary: `${updated.code}: ${updated.name} (${updated.status})`,
      reason:
        dto.status !== undefined && dto.status !== existing.status
          ? `Subject status changed to ${dto.status}`
          : 'Updated subject configuration',
      correlationId,
      outcome: 'success',
    });

    return toSubjectView(updated);
  },
};
