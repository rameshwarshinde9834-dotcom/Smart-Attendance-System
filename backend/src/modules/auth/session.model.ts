import mongoose, { type InferSchemaType, Schema } from 'mongoose';

const sessionSchema = new Schema(
  {
    sessionIdHash: {
      type: String,
      required: true,
      unique: true,
    },
    csrfToken: {
      type: String,
      required: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    tenantId: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    role: {
      type: String,
      enum: ['admin', 'faculty'],
      required: true,
    },
    rememberDevice: {
      type: Boolean,
      required: true,
      default: false,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    lastActivityAt: {
      type: Date,
      required: true,
      default: () => new Date(),
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    revokeReason: {
      type: String,
      default: null,
    },
    userAgent: {
      type: String,
      default: '',
    },
    ipAddress: {
      type: String,
      default: '',
    },
  },
  {
    collection: 'sessions',
    timestamps: true,
  },
);

sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
sessionSchema.index({ userId: 1, tenantId: 1, revokedAt: 1 });

export type SessionDocument = InferSchemaType<typeof sessionSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const SessionModel =
  (mongoose.models.Session as mongoose.Model<SessionDocument> | undefined) ??
  mongoose.model<SessionDocument>('Session', sessionSchema);
