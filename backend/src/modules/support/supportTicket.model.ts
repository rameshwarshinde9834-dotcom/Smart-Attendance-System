import mongoose, { type InferSchemaType, Schema } from 'mongoose';

const supportTicketSchema = new Schema(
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
    actorId: {
      type: String,
      required: true,
      trim: true,
    },
    actorName: {
      type: String,
      required: true,
      trim: true,
    },
    role: {
      type: String,
      enum: ['admin', 'faculty'],
      required: true,
    },
    category: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ['Open', 'Resolved'],
      required: true,
      default: 'Open',
    },
    createdAtIso: {
      type: String,
      required: true,
    },
  },
  {
    collection: 'supportTickets',
    timestamps: true,
  },
);

supportTicketSchema.index({ tenantId: 1, id: 1 }, { unique: true });
supportTicketSchema.index({ tenantId: 1, createdAt: -1 });

export type SupportTicketDocument = InferSchemaType<typeof supportTicketSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const SupportTicketModel =
  (mongoose.models.SupportTicket as mongoose.Model<SupportTicketDocument> | undefined) ??
  mongoose.model<SupportTicketDocument>('SupportTicket', supportTicketSchema);
