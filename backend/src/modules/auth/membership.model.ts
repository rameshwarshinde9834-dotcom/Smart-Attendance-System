import mongoose, { type InferSchemaType, Schema } from 'mongoose';

export type MembershipRole = 'admin' | 'faculty';
export type MembershipStatus = 'Active' | 'Suspended' | 'Deactivated';

const tenantMembershipSchema = new Schema(
  {
    tenantId: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    role: {
      type: String,
      enum: ['admin', 'faculty'],
      required: true,
    },
    status: {
      type: String,
      enum: ['Active', 'Suspended', 'Deactivated'],
      required: true,
      default: 'Active',
    },
    employeeId: {
      type: String,
      trim: true,
      uppercase: true,
      default: undefined,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    department: {
      type: String,
      trim: true,
      default: undefined,
    },
    mobile: {
      type: String,
      trim: true,
      default: undefined,
    },
    facultyId: {
      type: String,
      trim: true,
      default: undefined,
    },
  },
  {
    collection: 'tenantMemberships',
    timestamps: true,
  },
);

// Architecture Section 7: one membership per user per tenant
tenantMembershipSchema.index({ tenantId: 1, userId: 1 }, { unique: true });
tenantMembershipSchema.index({ tenantId: 1, employeeId: 1 }, { unique: true, sparse: true });
tenantMembershipSchema.index({ tenantId: 1, facultyId: 1 }, { unique: true, sparse: true });

export type TenantMembershipDocument = InferSchemaType<typeof tenantMembershipSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const TenantMembershipModel =
  (mongoose.models.TenantMembership as mongoose.Model<TenantMembershipDocument> | undefined) ??
  mongoose.model<TenantMembershipDocument>('TenantMembership', tenantMembershipSchema);
