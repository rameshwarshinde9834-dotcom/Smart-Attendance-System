import mongoose, { type InferSchemaType, Schema } from 'mongoose';

const subjectSchema = new Schema(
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
    periodId: {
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
    name: {
      type: String,
      required: true,
      trim: true,
    },
    department: {
      type: String,
      required: true,
      trim: true,
    },
    credits: {
      type: Number,
      required: true,
      min: 0,
      max: 30,
    },
    plannedLectures: {
      type: Number,
      required: true,
      min: 0,
      max: 500,
    },
    assignedClassIds: {
      type: [String],
      default: [],
    },
    status: {
      type: String,
      enum: ['Active', 'Inactive'],
      required: true,
      default: 'Active',
    },
  },
  {
    collection: 'subjects',
    timestamps: true,
  },
);

subjectSchema.index({ tenantId: 1, id: 1 }, { unique: true });
// Architecture Section 7: tenant + period + subjectCode lookup & uniqueness
subjectSchema.index({ tenantId: 1, periodId: 1, code: 1 }, { unique: true });
subjectSchema.index({ tenantId: 1, periodId: 1, status: 1 });

export type SubjectDocument = InferSchemaType<typeof subjectSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const SubjectModel =
  (mongoose.models.Subject as mongoose.Model<SubjectDocument> | undefined) ??
  mongoose.model<SubjectDocument>('Subject', subjectSchema);
