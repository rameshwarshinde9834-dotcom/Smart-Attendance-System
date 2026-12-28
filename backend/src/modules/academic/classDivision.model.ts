import mongoose, { type InferSchemaType, Schema } from 'mongoose';

export type ActiveStatus = 'Active' | 'Inactive';
export type YearLevel = 'FY' | 'SY' | 'TY';

const classDivisionSchema = new Schema(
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
    name: {
      type: String,
      required: true,
      trim: true,
    },
    division: {
      type: String,
      required: true,
      trim: true,
    },
    normalizedName: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    normalizedDivision: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    department: {
      type: String,
      required: true,
      trim: true,
    },
    academicYear: {
      type: String,
      required: true,
      trim: true,
    },
    yearLevel: {
      type: String,
      enum: ['FY', 'SY', 'TY'],
      default: undefined,
    },
    coordinatorName: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ['Active', 'Inactive'],
      required: true,
      default: 'Active',
    },
  },
  {
    collection: 'classDivisions',
    timestamps: true,
  },
);

classDivisionSchema.index({ tenantId: 1, id: 1 }, { unique: true });
// PRD FR-SET-02: prevent duplicate active class/division combinations within the same academic period
classDivisionSchema.index(
  { tenantId: 1, periodId: 1, normalizedName: 1, normalizedDivision: 1 },
  { unique: true, partialFilterExpression: { status: 'Active' } },
);
classDivisionSchema.index({ tenantId: 1, periodId: 1, status: 1 });

export type ClassDivisionDocument = InferSchemaType<typeof classDivisionSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const ClassDivisionModel =
  (mongoose.models.ClassDivision as mongoose.Model<ClassDivisionDocument> | undefined) ??
  mongoose.model<ClassDivisionDocument>('ClassDivision', classDivisionSchema);
