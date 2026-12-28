import type { TenantContext } from '@/common/tenantContext.js';
import { scopeFilterByTenant } from '@/common/tenantContext.js';
import { generateRecordId } from '@/modules/academic/academic.repository.js';
import {
  StudentModel,
  type StudentDocument,
  type StudentStatus,
} from '@/modules/students/student.model.js';

export const studentRepository = {
  async listStudents(
    tenantCtx: TenantContext,
    filters: {
      periodId?: string;
      classId?: string;
      classIds?: string[];
      status?: StudentStatus;
    } = {},
  ): Promise<StudentDocument[]> {
    const base: Record<string, unknown> = {};
    if (filters.periodId) base.periodId = filters.periodId;
    if (filters.classId) {
      base.classId = filters.classId;
    } else if (filters.classIds) {
      base.classId = { $in: filters.classIds };
    }
    if (filters.status) base.status = filters.status;

    const filter = scopeFilterByTenant(tenantCtx, base);
    return StudentModel.find(filter).sort({ rollNo: 1 }).exec();
  },

  async findStudentById(tenantCtx: TenantContext, id: string): Promise<StudentDocument | null> {
    const filter = scopeFilterByTenant(tenantCtx, { id });
    return StudentModel.findOne(filter).exec();
  },

  async findStudentByRollNo(
    tenantCtx: TenantContext,
    periodId: string,
    rollNo: string,
  ): Promise<StudentDocument | null> {
    const filter = scopeFilterByTenant(tenantCtx, {
      periodId,
      rollNo: rollNo.trim().toUpperCase(),
    });
    return StudentModel.findOne(filter).exec();
  },

  async createStudent(
    tenantCtx: TenantContext,
    input: {
      id?: string;
      rollNo: string;
      name: string;
      email: string;
      parentName?: string;
      parentMobile?: string;
      classId: string;
      periodId: string;
      status: StudentStatus;
      statusNote: string;
      effectiveDate: string;
    },
  ): Promise<StudentDocument> {
    const scoped = scopeFilterByTenant(tenantCtx, {});
    return StudentModel.create({
      tenantId: scoped.tenantId,
      id: input.id ?? generateRecordId('stu'),
      rollNo: input.rollNo.trim().toUpperCase(),
      name: input.name.trim(),
      email: input.email.trim().toLowerCase(),
      parentName: (input.parentName ?? '').trim(),
      parentMobile: (input.parentMobile ?? '').trim(),
      classId: input.classId,
      periodId: input.periodId,
      status: input.status,
      statusNote: input.statusNote.trim() || 'Regular enrollment',
      effectiveDate: input.effectiveDate,
    });
  },

  async upsertSeedStudent(
    tenantCtx: TenantContext,
    input: {
      id: string;
      rollNo: string;
      name: string;
      email: string;
      classId: string;
      periodId: string;
      status: StudentStatus;
      statusNote: string;
      effectiveDate: string;
    },
  ): Promise<StudentDocument> {
    const scoped = scopeFilterByTenant(tenantCtx, { id: input.id });
    return StudentModel.findOneAndUpdate(
      scoped,
      {
        $setOnInsert: {
          tenantId: scoped.tenantId,
          id: input.id,
          rollNo: input.rollNo.toUpperCase(),
          name: input.name,
          email: input.email.toLowerCase(),
          classId: input.classId,
          periodId: input.periodId,
          status: input.status,
          statusNote: input.statusNote,
          effectiveDate: input.effectiveDate,
        },
      },
      { upsert: true, new: true },
    ).exec();
  },

  async updateStudent(
    tenantCtx: TenantContext,
    id: string,
    patch: {
      name?: string;
      email?: string;
      parentName?: string;
      parentMobile?: string;
      classId?: string;
      status?: StudentStatus;
      statusNote?: string;
      effectiveDate?: string;
    },
  ): Promise<StudentDocument | null> {
    const filter = scopeFilterByTenant(tenantCtx, { id });
    const updateFields: Record<string, unknown> = {};
    if (patch.name !== undefined) updateFields.name = patch.name.trim();
    if (patch.email !== undefined) updateFields.email = patch.email.trim().toLowerCase();
    if (patch.parentName !== undefined) updateFields.parentName = patch.parentName.trim();
    if (patch.parentMobile !== undefined) updateFields.parentMobile = patch.parentMobile.trim();
    if (patch.classId !== undefined) updateFields.classId = patch.classId;
    if (patch.status !== undefined) updateFields.status = patch.status;
    if (patch.statusNote !== undefined) updateFields.statusNote = patch.statusNote.trim();
    if (patch.effectiveDate !== undefined) updateFields.effectiveDate = patch.effectiveDate;

    return StudentModel.findOneAndUpdate(
      filter,
      { $set: updateFields },
      { new: true, runValidators: true },
    ).exec();
  },
};
