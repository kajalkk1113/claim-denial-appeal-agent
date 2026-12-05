import mongoose, { Schema, type Document } from 'mongoose';

export const ADMIN_ACTIVITY_ENTITY_TYPES = ['user', 'claim', 'appeal', 'ai_analysis'] as const;
export type AdminActivityEntityType = (typeof ADMIN_ACTIVITY_ENTITY_TYPES)[number];

export interface IAdminActivityLog extends Document {
  actorId: mongoose.Types.ObjectId;
  action: string;
  entityType: AdminActivityEntityType;
  entityId: string;
  entityLabel: string;
  summary: string;
  createdAt: Date;
}

const AdminActivityLogSchema = new Schema<IAdminActivityLog>(
  {
    actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    action: { type: String, required: true, trim: true, maxlength: 60 },
    entityType: { type: String, enum: ADMIN_ACTIVITY_ENTITY_TYPES, required: true },
    entityId: { type: String, required: true, trim: true, maxlength: 80 },
    entityLabel: { type: String, required: true, trim: true, maxlength: 160 },
    summary: { type: String, required: true, trim: true, maxlength: 240 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

AdminActivityLogSchema.index({ createdAt: -1, _id: -1 });

export default mongoose.model<IAdminActivityLog>('AdminActivityLog', AdminActivityLogSchema);
