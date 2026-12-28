import mongoose from 'mongoose';
import type { TenantContext } from '@/common/tenantContext.js';
import { scopeFilterByTenant } from '@/common/tenantContext.js';
import {
  AcademicPeriodModel,
  type AcademicPeriodDocument,
  type AcademicPeriodStatus,
} from '@/modules/academic/academicPeriod.model.js';
import {
  type ActiveStatus,
  ClassDivisionModel,
  type ClassDivisionDocument,
} from '@/modules/academic/classDivision.model.js';
import { SubjectModel, type SubjectDocument } from '@/modules/academic/subject.model.js';

export function generateRecordId(prefix: string): string {
  return `${prefix}-${new mongoose.Types.ObjectId().toString()}`;
}

export const academicRepository = {
  // ---------------- Academic Periods ----------------
  async listPeriods(tenantCtx: TenantContext): Promise<AcademicPeriodDocument[]> {
    const filter = scopeFilterByTenant(tenantCtx, {});
    return AcademicPeriodModel.find(filter).sort({ startDate: -1, createdAt: -1 }).exec();
  },

  async findPeriodById(
    tenantCtx: TenantContext,
    id: string,
  ): Promise<AcademicPeriodDocument | null> {
    const filter = scopeFilterByTenant(tenantCtx, { id });
    return AcademicPeriodModel.findOne(filter).exec();
  },

  async findPeriodByCode(
    tenantCtx: TenantContext,
    code: string,
  ): Promise<AcademicPeriodDocument | null> {
    const filter = scopeFilterByTenant(tenantCtx, { code: code.trim().toUpperCase() });
    return AcademicPeriodModel.findOne(filter).exec();
  },

  async findOverlappingPeriod(
    tenantCtx: TenantContext,
    startDate: string,
    endDate: string,
    excludeId?: string,
  ): Promise<AcademicPeriodDocument | null> {
    const filter = scopeFilterByTenant(tenantCtx, {
      status: { $ne: 'Archived' },
      startDate: { $lte: endDate },
      endDate: { $gte: startDate },
      ...(excludeId ? { id: { $ne: excludeId } } : {}),
    });
    return AcademicPeriodModel.findOne(filter).exec();
  },

  async closeOtherActivePeriods(tenantCtx: TenantContext, excludeId?: string): Promise<void> {
    const filter = scopeFilterByTenant(tenantCtx, {
      status: 'Active',
      ...(excludeId ? { id: { $ne: excludeId } } : {}),
    });
    await AcademicPeriodModel.updateMany(filter, { $set: { status: 'Closed' } }).exec();
  },

  async createPeriod(
    tenantCtx: TenantContext,
    input: {
      id?: string;
      name: string;
      code: string;
      startDate: string;
      endDate: string;
      status: AcademicPeriodStatus;
    },
  ): Promise<AcademicPeriodDocument> {
    const scoped = scopeFilterByTenant(tenantCtx, {});
    return AcademicPeriodModel.create({
      tenantId: scoped.tenantId,
      id: input.id ?? generateRecordId('per'),
      name: input.name.trim(),
      code: input.code.trim().toUpperCase(),
      startDate: input.startDate,
      endDate: input.endDate,
      status: input.status,
    });
  },

  async upsertSeedPeriod(
    tenantCtx: TenantContext,
    input: {
      id: string;
      name: string;
      code: string;
      startDate: string;
      endDate: string;
      status: AcademicPeriodStatus;
    },
  ): Promise<AcademicPeriodDocument> {
    const scoped = scopeFilterByTenant(tenantCtx, { id: input.id });
    return AcademicPeriodModel.findOneAndUpdate(
      scoped,
      {
        $setOnInsert: {
          tenantId: scoped.tenantId,
          id: input.id,
          name: input.name,
          code: input.code.toUpperCase(),
          startDate: input.startDate,
          endDate: input.endDate,
          status: input.status,
        },
      },
      { upsert: true, new: true },
    ).exec();
  },

  async updatePeriodStatus(
    tenantCtx: TenantContext,
    id: string,
    status: AcademicPeriodStatus,
  ): Promise<AcademicPeriodDocument | null> {
    const filter = scopeFilterByTenant(tenantCtx, { id });
    return AcademicPeriodModel.findOneAndUpdate(
      filter,
      { $set: { status } },
      { new: true, runValidators: true },
    ).exec();
  },

  // ---------------- Classes & Divisions ----------------
  async listClasses(
    tenantCtx: TenantContext,
    filters: { periodId?: string; status?: ActiveStatus } = {},
  ): Promise<ClassDivisionDocument[]> {
    const base: Record<string, unknown> = {};
    if (filters.periodId) base.periodId = filters.periodId;
    if (filters.status) base.status = filters.status;
    const filter = scopeFilterByTenant(tenantCtx, base);
    return ClassDivisionModel.find(filter).sort({ createdAt: -1 }).exec();
  },

  async findClassById(tenantCtx: TenantContext, id: string): Promise<ClassDivisionDocument | null> {
    const filter = scopeFilterByTenant(tenantCtx, { id });
    return ClassDivisionModel.findOne(filter).exec();
  },

  async findActiveClassDuplicate(
    tenantCtx: TenantContext,
    params: { periodId: string; name: string; division: string; excludeId?: string },
  ): Promise<ClassDivisionDocument | null> {
    const filter = scopeFilterByTenant(tenantCtx, {
      periodId: params.periodId,
      normalizedName: params.name.trim().toLowerCase(),
      normalizedDivision: params.division.trim().toLowerCase(),
      status: 'Active',
      ...(params.excludeId ? { id: { $ne: params.excludeId } } : {}),
    });
    return ClassDivisionModel.findOne(filter).exec();
  },

  async createClass(
    tenantCtx: TenantContext,
    input: {
      id?: string;
      periodId: string;
      name: string;
      division: string;
      department: string;
      academicYear: string;
      yearLevel?: 'FY' | 'SY' | 'TY';
      coordinatorName: string;
      status: ActiveStatus;
    },
  ): Promise<ClassDivisionDocument> {
    const scoped = scopeFilterByTenant(tenantCtx, {});
    const cleanName = input.name.trim();
    const cleanDivision = input.division.trim();
    return ClassDivisionModel.create({
      tenantId: scoped.tenantId,
      id: input.id ?? generateRecordId('cls'),
      periodId: input.periodId,
      name: cleanName,
      division: cleanDivision,
      normalizedName: cleanName.toLowerCase(),
      normalizedDivision: cleanDivision.toLowerCase(),
      department: input.department.trim(),
      academicYear: input.academicYear.trim(),
      ...(input.yearLevel ? { yearLevel: input.yearLevel } : {}),
      coordinatorName: input.coordinatorName.trim(),
      status: input.status,
    });
  },

  async upsertSeedClass(
    tenantCtx: TenantContext,
    input: {
      id: string;
      periodId: string;
      name: string;
      division: string;
      department: string;
      academicYear: string;
      coordinatorName: string;
      status: ActiveStatus;
    },
  ): Promise<ClassDivisionDocument> {
    const scoped = scopeFilterByTenant(tenantCtx, { id: input.id });
    return ClassDivisionModel.findOneAndUpdate(
      scoped,
      {
        $setOnInsert: {
          tenantId: scoped.tenantId,
          id: input.id,
          periodId: input.periodId,
          name: input.name,
          division: input.division,
          normalizedName: input.name.trim().toLowerCase(),
          normalizedDivision: input.division.trim().toLowerCase(),
          department: input.department,
          academicYear: input.academicYear,
          coordinatorName: input.coordinatorName,
          status: input.status,
        },
      },
      { upsert: true, new: true },
    ).exec();
  },

  async updateClass(
    tenantCtx: TenantContext,
    id: string,
    patch: {
      name?: string;
      division?: string;
      department?: string;
      academicYear?: string;
      yearLevel?: 'FY' | 'SY' | 'TY';
      coordinatorName?: string;
      status?: ActiveStatus;
    },
  ): Promise<ClassDivisionDocument | null> {
    const filter = scopeFilterByTenant(tenantCtx, { id });
    const updateFields: Record<string, unknown> = {};
    if (patch.name !== undefined) {
      updateFields.name = patch.name.trim();
      updateFields.normalizedName = patch.name.trim().toLowerCase();
    }
    if (patch.division !== undefined) {
      updateFields.division = patch.division.trim();
      updateFields.normalizedDivision = patch.division.trim().toLowerCase();
    }
    if (patch.department !== undefined) updateFields.department = patch.department.trim();
    if (patch.academicYear !== undefined) updateFields.academicYear = patch.academicYear.trim();
    if (patch.yearLevel !== undefined) updateFields.yearLevel = patch.yearLevel;
    if (patch.coordinatorName !== undefined) {
      updateFields.coordinatorName = patch.coordinatorName.trim();
    }
    if (patch.status !== undefined) updateFields.status = patch.status;

    return ClassDivisionModel.findOneAndUpdate(
      filter,
      { $set: updateFields },
      { new: true, runValidators: true },
    ).exec();
  },

  // ---------------- Subjects ----------------
  async listSubjects(
    tenantCtx: TenantContext,
    filters: { periodId?: string; status?: ActiveStatus } = {},
  ): Promise<SubjectDocument[]> {
    const base: Record<string, unknown> = {};
    if (filters.periodId) base.periodId = filters.periodId;
    if (filters.status) base.status = filters.status;
    const filter = scopeFilterByTenant(tenantCtx, base);
    return SubjectModel.find(filter).sort({ createdAt: -1 }).exec();
  },

  async findSubjectById(tenantCtx: TenantContext, id: string): Promise<SubjectDocument | null> {
    const filter = scopeFilterByTenant(tenantCtx, { id });
    return SubjectModel.findOne(filter).exec();
  },

  async findSubjectByCode(
    tenantCtx: TenantContext,
    periodId: string,
    code: string,
    excludeId?: string,
  ): Promise<SubjectDocument | null> {
    const filter = scopeFilterByTenant(tenantCtx, {
      periodId,
      code: code.trim().toUpperCase(),
      ...(excludeId ? { id: { $ne: excludeId } } : {}),
    });
    return SubjectModel.findOne(filter).exec();
  },

  async createSubject(
    tenantCtx: TenantContext,
    input: {
      id?: string;
      periodId: string;
      code: string;
      name: string;
      department: string;
      credits: number;
      plannedLectures: number;
      assignedClassIds?: string[];
      status: ActiveStatus;
    },
  ): Promise<SubjectDocument> {
    const scoped = scopeFilterByTenant(tenantCtx, {});
    return SubjectModel.create({
      tenantId: scoped.tenantId,
      id: input.id ?? generateRecordId('sub'),
      periodId: input.periodId,
      code: input.code.trim().toUpperCase(),
      name: input.name.trim(),
      department: input.department.trim(),
      credits: input.credits,
      plannedLectures: input.plannedLectures,
      assignedClassIds: input.assignedClassIds ?? [],
      status: input.status,
    });
  },

  async upsertSeedSubject(
    tenantCtx: TenantContext,
    input: {
      id: string;
      periodId: string;
      code: string;
      name: string;
      department: string;
      credits: number;
      plannedLectures: number;
      status: ActiveStatus;
    },
  ): Promise<SubjectDocument> {
    const scoped = scopeFilterByTenant(tenantCtx, { id: input.id });
    return SubjectModel.findOneAndUpdate(
      scoped,
      {
        $setOnInsert: {
          tenantId: scoped.tenantId,
          id: input.id,
          periodId: input.periodId,
          code: input.code.toUpperCase(),
          name: input.name,
          department: input.department,
          credits: input.credits,
          plannedLectures: input.plannedLectures,
          status: input.status,
        },
      },
      { upsert: true, new: true },
    ).exec();
  },

  async updateSubject(
    tenantCtx: TenantContext,
    id: string,
    patch: {
      code?: string;
      name?: string;
      department?: string;
      credits?: number;
      plannedLectures?: number;
      assignedClassIds?: string[];
      status?: ActiveStatus;
    },
  ): Promise<SubjectDocument | null> {
    const filter = scopeFilterByTenant(tenantCtx, { id });
    const updateFields: Record<string, unknown> = {};
    if (patch.code !== undefined) updateFields.code = patch.code.trim().toUpperCase();
    if (patch.name !== undefined) updateFields.name = patch.name.trim();
    if (patch.department !== undefined) updateFields.department = patch.department.trim();
    if (patch.credits !== undefined) updateFields.credits = patch.credits;
    if (patch.plannedLectures !== undefined) updateFields.plannedLectures = patch.plannedLectures;
    if (patch.assignedClassIds !== undefined)
      updateFields.assignedClassIds = patch.assignedClassIds;
    if (patch.status !== undefined) updateFields.status = patch.status;

    return SubjectModel.findOneAndUpdate(
      filter,
      { $set: updateFields },
      { new: true, runValidators: true },
    ).exec();
  },
};
