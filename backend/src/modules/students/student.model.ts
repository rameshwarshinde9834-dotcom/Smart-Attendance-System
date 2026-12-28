import mongoose, { type InferSchemaType, Schema } from 'mongoose';

export type StudentStatus = 'Active' | 'Transferred' | 'Inactive';

const studentSchema = new Schema(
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
    rollNo: {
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
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    parentName: {
      type: String,
      trim: true,
      default: '',
    },
    parentMobile: {
      type: String,
      trim: true,
      default: '',
    },
    classId: {
      type: String,
      required: true,
      trim: true,
    },
    periodId: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ['Active', 'Transferred', 'Inactive'],
      required: true,
      default: 'Active',
    },
    statusNote: {
      type: String,
      trim: true,
      default: 'Regular enrollment',
    },
    effectiveDate: {
      type: String,
      required: true,
      trim: true,
    },
  },
  {
    collection: 'students',
    timestamps: true,
  },
);

studentSchema.index({ tenantId: 1, id: 1 }, { unique: true });
// Architecture Section 7: tenant- and period-scoped roll number uniqueness
studentSchema.index({ tenantId: 1, periodId: 1, rollNo: 1 }, { unique: true });
studentSchema.index({ tenantId: 1, periodId: 1, classId: 1, status: 1 });

export type StudentDocument = InferSchemaType<typeof studentSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const StudentModel =
  (mongoose.models.Student as mongoose.Model<StudentDocument> | undefined) ??
  mongoose.model<StudentDocument>('Student', studentSchema);
