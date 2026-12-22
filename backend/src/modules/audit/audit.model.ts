import mongoose, { type InferSchemaType, Schema } from 'mongoose';

const auditEventSchema = new Schema(
  {
    tenantId: {
      type: String,
      required: true,
      trim: true,
    },
    actorId: {
      type: String,
      default: null,
      trim: true,
    },
    actorName: {
      type: String,
      required: true,
      trim: true,
    },
    actorRole: {
      type: String,
      required: true,
      trim: true,
    },
    action: {
      type: String,
      required: true,
      trim: true,
    },
    entityType: {
      type: String,
      required: true,
      trim: true,
    },
    entityId: {
      type: String,
      required: true,
      trim: true,
    },
    beforeSummary: {
      type: String,
      required: true,
    },
    afterSummary: {
      type: String,
      required: true,
    },
    reason: {
      type: String,
      required: true,
    },
    correlationId: {
      type: String,
      required: true,
      trim: true,
    },
    outcome: {
      type: String,
      enum: ['success', 'failure', 'denied'],
      required: true,
      default: 'success',
    },
  },
  {
    collection: 'auditEvents',
    timestamps: { createdAt: true, updatedAt: false },
  },
);

// Architecture Section 7: compound index for entity history retrieval & tenant-scoped listing
auditEventSchema.index({ tenantId: 1, entityType: 1, entityId: 1, createdAt: -1 });
auditEventSchema.index({ tenantId: 1, createdAt: -1 });

export type AuditEventDocument = InferSchemaType<typeof auditEventSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const AuditEventModel =
  (mongoose.models.AuditEvent as mongoose.Model<AuditEventDocument> | undefined) ??
  mongoose.model<AuditEventDocument>('AuditEvent', auditEventSchema);
