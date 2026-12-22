import mongoose, { type InferSchemaType, Schema } from 'mongoose';

const tenantConfigSchema = new Schema(
  {
    attendanceThresholdPercent: {
      type: Number,
      required: true,
      default: 75,
      min: 1,
      max: 100,
    },
    inactivityTimeoutMinutes: {
      type: Number,
      required: true,
      default: 30,
      min: 1,
      max: 1440,
    },
    creditTrackingEnabled: {
      type: Boolean,
      required: true,
      default: true,
    },
  },
  { _id: false },
);

const tenantSchema = new Schema(
  {
    tenantId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    campus: {
      type: String,
      required: true,
      trim: true,
    },
    timezone: {
      type: String,
      required: true,
      trim: true,
      default: 'UTC+05:30 (IST)',
    },
    status: {
      type: String,
      enum: ['Active', 'Suspended', 'Closed'],
      required: true,
      default: 'Active',
    },
    config: {
      type: tenantConfigSchema,
      required: true,
      default: () => ({}),
    },
  },
  {
    collection: 'tenants',
    timestamps: true,
  },
);

export type TenantDocument = InferSchemaType<typeof tenantSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const TenantModel =
  (mongoose.models.Tenant as mongoose.Model<TenantDocument> | undefined) ??
  mongoose.model<TenantDocument>('Tenant', tenantSchema);
