import type mongoose from 'mongoose';
import type { TenantContext } from '@/common/tenantContext.js';
import { scopeFilterByTenant } from '@/common/tenantContext.js';
import { generateRecordId } from '@/modules/academic/academic.repository.js';
import type { PopulatedMembership } from '@/modules/auth/auth.repository.js';
import {
  TenantMembershipModel,
  type TenantMembershipDocument,
} from '@/modules/auth/membership.model.js';
import { UserModel, type UserDocument } from '@/modules/auth/user.model.js';
import {
  FacultyAssignmentModel,
  type FacultyAssignmentDocument,
  type FacultyAssignmentStatus,
} from '@/modules/faculty/facultyAssignment.model.js';

export const facultyRepository = {
  // ---------------- Faculty Accounts & Memberships ----------------
  async listFaculty(tenantCtx: TenantContext): Promise<PopulatedMembership[]> {
    const filter = scopeFilterByTenant(tenantCtx, { role: 'faculty' });
    return TenantMembershipModel.find(filter)
      .populate<{ userId: UserDocument }>('userId')
      .sort({ createdAt: -1 })
      .exec() as Promise<PopulatedMembership[]>;
  },

  async findFacultyByFacultyId(
    tenantCtx: TenantContext,
    facultyId: string,
  ): Promise<PopulatedMembership | null> {
    const filter = scopeFilterByTenant(tenantCtx, {
      role: 'faculty',
      facultyId,
    });
    return TenantMembershipModel.findOne(filter)
      .populate<{ userId: UserDocument }>('userId')
      .exec() as Promise<PopulatedMembership | null>;
  },

  async findFacultyByEmployeeId(
    tenantCtx: TenantContext,
    employeeId: string,
  ): Promise<TenantMembershipDocument | null> {
    const filter = scopeFilterByTenant(tenantCtx, {
      employeeId: employeeId.trim().toUpperCase(),
    });
    return TenantMembershipModel.findOne(filter).exec();
  },

  async findUserByEmail(email: string): Promise<UserDocument | null> {
    return UserModel.findOne({ email: email.trim().toLowerCase() }).exec();
  },

  async findMembershipForUserInTenant(
    tenantCtx: TenantContext,
    userId: mongoose.Types.ObjectId,
  ): Promise<TenantMembershipDocument | null> {
    const filter = scopeFilterByTenant(tenantCtx, { userId });
    return TenantMembershipModel.findOne(filter).exec();
  },

  async createFacultyAccount(
    tenantCtx: TenantContext,
    input: {
      employeeId: string;
      name: string;
      email: string;
      department: string;
      title: string;
      mobile?: string;
      passwordHash: string;
      avatarUrl?: string;
    },
  ): Promise<{ user: UserDocument; membership: TenantMembershipDocument }> {
    const scoped = scopeFilterByTenant(tenantCtx, {});
    const facultyId = generateRecordId('fac');

    let user = await UserModel.findOne({ email: input.email.trim().toLowerCase() }).exec();
    let createdNewUser = false;

    if (!user) {
      user = await UserModel.create({
        email: input.email.trim().toLowerCase(),
        passwordHash: input.passwordHash,
        name: input.name.trim(),
        avatarUrl: input.avatarUrl ?? '/src/assets/images/faculty_profile_avatar_1797432325720.jpg',
        status: 'Active',
      });
      createdNewUser = true;
    }

    try {
      const membership = await TenantMembershipModel.create({
        tenantId: scoped.tenantId,
        userId: user._id,
        role: 'faculty',
        status: 'Active',
        employeeId: input.employeeId.trim().toUpperCase(),
        title: input.title.trim(),
        department: input.department.trim(),
        ...(input.mobile?.trim() ? { mobile: input.mobile.trim() } : {}),
        facultyId,
      });

      return { user, membership };
    } catch (error) {
      // Compensating cleanup if membership creation failed for a newly created user
      if (createdNewUser) {
        await UserModel.deleteOne({ _id: user._id })
          .exec()
          .catch(() => undefined);
      }
      throw error;
    }
  },

  async updateFacultyProfile(
    tenantCtx: TenantContext,
    facultyId: string,
    userId: mongoose.Types.ObjectId,
    patch: { name?: string; email?: string; department?: string; title?: string; mobile?: string },
  ): Promise<PopulatedMembership | null> {
    const userPatch: Record<string, unknown> = {};
    if (patch.name !== undefined) userPatch.name = patch.name.trim();
    if (patch.email !== undefined) userPatch.email = patch.email.trim().toLowerCase();

    if (Object.keys(userPatch).length > 0) {
      await UserModel.updateOne({ _id: userId }, { $set: userPatch }).exec();
    }

    const membershipPatch: Record<string, unknown> = {};
    if (patch.department !== undefined) membershipPatch.department = patch.department.trim();
    if (patch.title !== undefined) membershipPatch.title = patch.title.trim();
    if (patch.mobile !== undefined) membershipPatch.mobile = patch.mobile.trim();

    const filter = scopeFilterByTenant(tenantCtx, { role: 'faculty', facultyId });
    if (Object.keys(membershipPatch).length > 0) {
      return TenantMembershipModel.findOneAndUpdate(
        filter,
        { $set: membershipPatch },
        { new: true, runValidators: true },
      )
        .populate<{ userId: UserDocument }>('userId')
        .exec() as Promise<PopulatedMembership | null>;
    }

    return TenantMembershipModel.findOne(filter)
      .populate<{ userId: UserDocument }>('userId')
      .exec() as Promise<PopulatedMembership | null>;
  },

  async updateFacultyStatus(
    tenantCtx: TenantContext,
    facultyId: string,
    userId: mongoose.Types.ObjectId,
    status: 'Active' | 'Deactivated',
  ): Promise<PopulatedMembership | null> {
    const filter = scopeFilterByTenant(tenantCtx, { role: 'faculty', facultyId });
    const updatedMembership = (await TenantMembershipModel.findOneAndUpdate(
      filter,
      { $set: { status } },
      { new: true, runValidators: true },
    )
      .populate<{ userId: UserDocument }>('userId')
      .exec()) as PopulatedMembership | null;

    if (updatedMembership) {
      await UserModel.updateOne({ _id: userId }, { $set: { status } }).exec();
      const fresh = (await TenantMembershipModel.findOne(filter)
        .populate<{ userId: UserDocument }>('userId')
        .exec()) as PopulatedMembership | null;
      return fresh;
    }

    return null;
  },

  // ---------------- Faculty Assignments ----------------
  async listAssignments(
    tenantCtx: TenantContext,
    filters: {
      facultyId?: string;
      periodId?: string;
      status?: FacultyAssignmentStatus;
    } = {},
  ): Promise<FacultyAssignmentDocument[]> {
    const base: Record<string, unknown> = {};
    if (filters.facultyId) base.facultyId = filters.facultyId;
    if (filters.periodId) base.periodId = filters.periodId;
    if (filters.status) base.status = filters.status;
    const filter = scopeFilterByTenant(tenantCtx, base);
    return FacultyAssignmentModel.find(filter).sort({ createdAt: -1 }).exec();
  },

  async findAssignmentById(
    tenantCtx: TenantContext,
    id: string,
  ): Promise<FacultyAssignmentDocument | null> {
    const filter = scopeFilterByTenant(tenantCtx, { id });
    return FacultyAssignmentModel.findOne(filter).exec();
  },

  async findActiveAssignmentDuplicate(
    tenantCtx: TenantContext,
    params: { periodId: string; facultyId: string; subjectId: string; classId: string },
  ): Promise<FacultyAssignmentDocument | null> {
    const filter = scopeFilterByTenant(tenantCtx, {
      periodId: params.periodId,
      facultyId: params.facultyId,
      subjectId: params.subjectId,
      classId: params.classId,
      status: 'Active',
    });
    return FacultyAssignmentModel.findOne(filter).exec();
  },

  async createAssignment(
    tenantCtx: TenantContext,
    input: {
      id?: string;
      periodId: string;
      facultyId: string;
      subjectId: string;
      classId: string;
      room: string;
      timeSlot: string;
      effectiveDate: string;
    },
  ): Promise<FacultyAssignmentDocument> {
    const scoped = scopeFilterByTenant(tenantCtx, {});
    return FacultyAssignmentModel.create({
      tenantId: scoped.tenantId,
      id: input.id ?? generateRecordId('asg'),
      periodId: input.periodId,
      facultyId: input.facultyId,
      subjectId: input.subjectId,
      classId: input.classId,
      room: input.room.trim(),
      timeSlot: input.timeSlot.trim(),
      status: 'Active',
      effectiveDate: input.effectiveDate,
    });
  },

  async upsertSeedAssignment(
    tenantCtx: TenantContext,
    input: {
      id: string;
      periodId: string;
      facultyId: string;
      subjectId: string;
      classId: string;
      room: string;
      timeSlot: string;
      status: FacultyAssignmentStatus;
      effectiveDate: string;
    },
  ): Promise<FacultyAssignmentDocument> {
    const scoped = scopeFilterByTenant(tenantCtx, { id: input.id });
    return FacultyAssignmentModel.findOneAndUpdate(
      scoped,
      {
        $setOnInsert: {
          tenantId: scoped.tenantId,
          id: input.id,
          periodId: input.periodId,
          facultyId: input.facultyId,
          subjectId: input.subjectId,
          classId: input.classId,
          room: input.room,
          timeSlot: input.timeSlot,
          status: input.status,
          effectiveDate: input.effectiveDate,
        },
      },
      { upsert: true, new: true },
    ).exec();
  },

  async endAssignment(
    tenantCtx: TenantContext,
    id: string,
  ): Promise<FacultyAssignmentDocument | null> {
    const filter = scopeFilterByTenant(tenantCtx, { id });
    return FacultyAssignmentModel.findOneAndUpdate(
      filter,
      { $set: { status: 'Ended', endedAt: new Date() } },
      { new: true, runValidators: true },
    ).exec();
  },
};
