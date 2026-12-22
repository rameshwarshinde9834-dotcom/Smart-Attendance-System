import mongoose, { type InferSchemaType, Schema } from 'mongoose';

const recoveryTokenSchema = new Schema(
  {
    tokenHash: {
      type: String,
      required: true,
      unique: true,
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
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    usedAt: {
      type: Date,
      default: null,
    },
  },
  {
    collection: 'credentialRecoveryTokens',
    timestamps: { createdAt: true, updatedAt: false },
  },
);

recoveryTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type RecoveryTokenDocument = InferSchemaType<typeof recoveryTokenSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const RecoveryTokenModel =
  (mongoose.models.RecoveryToken as mongoose.Model<RecoveryTokenDocument> | undefined) ??
  mongoose.model<RecoveryTokenDocument>('RecoveryToken', recoveryTokenSchema);
