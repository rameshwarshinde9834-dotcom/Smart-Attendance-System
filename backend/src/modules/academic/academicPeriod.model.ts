import mongoose, { type InferSchemaType, Schema } from 'mongoose';

export type AcademicPeriodStatus = 'Active' | 'Draft' | 'Closed' | 'Archived';

const academicPeriodSchema = new Schema(
  {
    tenantId: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    id: {
      type: String,
      required: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    startDate: {
      type: String,
      required: true,
      trim: true,
    },
    endDate: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ['Active', 'Draft', 'Closed', 'Archived'],
      required: true,
      default: 'Draft',
    },
  },
  {
    collection: 'academicPeriods',
    timestamps: true,
  },
);

academicPeriodSchema.index({ tenantId: 1, id: 1 }, { unique: true });
academicPeriodSchema.index({ tenantId: 1, code: 1 }, { unique: true });
academicPeriodSchema.index({ tenantId: 1, status: 1, startDate: -1 });

export type AcademicPeriodDocument = InferSchemaType<typeof academicPeriodSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const AcademicPeriodModel =
  (mongoose.models.AcademicPeriod as mongoose.Model<AcademicPeriodDocument> | undefined) ??
  mongoose.model<AcademicPeriodDocument>('AcademicPeriod', academicPeriodSchema);
