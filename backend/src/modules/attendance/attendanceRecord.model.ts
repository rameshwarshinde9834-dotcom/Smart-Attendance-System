import mongoose, { type InferSchemaType, Schema } from 'mongoose';

export type AttendanceOutcome = 'Present' | 'Absent';

const attendanceRecordSchema = new Schema(
  {
    tenantId: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    sessionId: {
      type: String,
      required: true,
      trim: true,
    },
    studentId: {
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
    studentName: {
      type: String,
      required: true,
      trim: true,
    },
    studentStatusAtTime: {
      type: String,
      enum: ['Active', 'Transferred', 'Inactive'],
      required: true,
      default: 'Active',
    },
    outcome: {
      type: String,
      enum: ['Present', 'Absent'],
      required: true,
    },
    periodId: {
      type: String,
      required: true,
      trim: true,
    },
    classId: {
      type: String,
      required: true,
      trim: true,
    },
    subjectId: {
      type: String,
      required: true,
      trim: true,
    },
    facultyId: {
      type: String,
      required: true,
      trim: true,
    },
    date: {
      type: String,
      required: true,
      trim: true,
    },
  },
  {
    collection: 'attendanceRecords',
    timestamps: true,
  },
);

// Architecture Section 7: one attendance result per student per session
attendanceRecordSchema.index({ tenantId: 1, sessionId: 1, studentId: 1 }, { unique: true });
attendanceRecordSchema.index({ tenantId: 1, periodId: 1, classId: 1, subjectId: 1, date: 1 });

export type AttendanceRecordDocument = InferSchemaType<typeof attendanceRecordSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const AttendanceRecordModel =
  (mongoose.models.AttendanceRecord as mongoose.Model<AttendanceRecordDocument> | undefined) ??
  mongoose.model<AttendanceRecordDocument>('AttendanceRecord', attendanceRecordSchema);
