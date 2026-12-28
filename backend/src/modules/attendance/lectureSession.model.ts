import mongoose, { type InferSchemaType, Schema } from 'mongoose';

export type LectureSessionStatus = 'Saved' | 'Corrected' | 'Pending Review';

const lectureSessionSchema = new Schema(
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
    sessionKey: {
      type: String,
      required: true,
      trim: true,
    },
    idempotencyKey: {
      type: String,
      required: true,
      trim: true,
    },
    periodId: {
      type: String,
      required: true,
      trim: true,
    },
    assignmentId: {
      type: String,
      required: true,
      trim: true,
    },
    facultyId: {
      type: String,
      required: true,
      trim: true,
    },
    facultyName: {
      type: String,
      required: true,
      trim: true,
    },
    subjectId: {
      type: String,
      required: true,
      trim: true,
    },
    subjectCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    subjectName: {
      type: String,
      required: true,
      trim: true,
    },
    classId: {
      type: String,
      required: true,
      trim: true,
    },
    className: {
      type: String,
      required: true,
      trim: true,
    },
    date: {
      type: String,
      required: true,
      trim: true,
    },
    timeSlot: {
      type: String,
      required: true,
      trim: true,
    },
    room: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ['Saved', 'Corrected', 'Pending Review'],
      required: true,
      default: 'Saved',
    },
    submittedAt: {
      type: String,
      required: true,
    },
    updatedAtIso: {
      type: String,
      required: true,
    },
  },
  {
    collection: 'lectureSessions',
    timestamps: true,
  },
);

lectureSessionSchema.index({ tenantId: 1, id: 1 }, { unique: true });
// Architecture Section 7: prevent duplicate lecture session identity
lectureSessionSchema.index({ tenantId: 1, sessionKey: 1 }, { unique: true });
lectureSessionSchema.index({ tenantId: 1, idempotencyKey: 1 }, { unique: true });
lectureSessionSchema.index({ tenantId: 1, periodId: 1, facultyId: 1, date: -1 });
lectureSessionSchema.index({ tenantId: 1, periodId: 1, classId: 1, subjectId: 1, date: -1 });

export type LectureSessionDocument = InferSchemaType<typeof lectureSessionSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const LectureSessionModel =
  (mongoose.models.LectureSession as mongoose.Model<LectureSessionDocument> | undefined) ??
  mongoose.model<LectureSessionDocument>('LectureSession', lectureSessionSchema);
