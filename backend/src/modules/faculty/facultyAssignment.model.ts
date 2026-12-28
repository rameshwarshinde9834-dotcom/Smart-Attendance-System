import mongoose, { type InferSchemaType, Schema } from 'mongoose';

export type FacultyAssignmentStatus = 'Active' | 'Ended';

const facultyAssignmentSchema = new Schema(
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
    facultyId: {
      type: String,
      required: true,
      trim: true,
    },
    subjectId: {
      type: String,
      required: true,
      trim: true,
    },
    classId: {
      type: String,
      required: true,
      trim: true,
    },
    room: {
      type: String,
      required: true,
      trim: true,
    },
    timeSlot: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ['Active', 'Ended'],
      required: true,
      default: 'Active',
    },
    effectiveDate: {
      type: String,
      required: true,
      trim: true,
    },
    endedAt: {
      type: Date,
      default: null,
    },
  },
  {
    collection: 'facultyAssignments',
    timestamps: true,
  },
);

facultyAssignmentSchema.index({ tenantId: 1, id: 1 }, { unique: true });
// Architecture Section 7: assignment lookups and authorization
facultyAssignmentSchema.index({
  tenantId: 1,
  facultyId: 1,
  periodId: 1,
  status: 1,
});
// Prevent duplicate active assignment for the same faculty/subject/class/period
facultyAssignmentSchema.index(
  { tenantId: 1, facultyId: 1, classId: 1, subjectId: 1, periodId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'Active' },
    name: 'uniq_active_faculty_assignment',
  },
);
facultyAssignmentSchema.index({ tenantId: 1, periodId: 1, status: 1 });

export type FacultyAssignmentDocument = InferSchemaType<typeof facultyAssignmentSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const FacultyAssignmentModel =
  (mongoose.models.FacultyAssignment as mongoose.Model<FacultyAssignmentDocument> | undefined) ??
  mongoose.model<FacultyAssignmentDocument>('FacultyAssignment', facultyAssignmentSchema);
