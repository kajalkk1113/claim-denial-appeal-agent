import mongoose, { Schema, type Document } from 'mongoose';

export interface IAdminNotificationRead extends Document {
  adminId: mongoose.Types.ObjectId;
  notificationKey: string;
  readAt: Date;
}

const AdminNotificationReadSchema = new Schema<IAdminNotificationRead>(
  {
    adminId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    notificationKey: { type: String, required: true, trim: true, maxlength: 160 },
    readAt: { type: Date, required: true, default: Date.now },
  },
  { timestamps: false },
);

AdminNotificationReadSchema.index({ adminId: 1, notificationKey: 1 }, { unique: true });

export default mongoose.model<IAdminNotificationRead>('AdminNotificationRead', AdminNotificationReadSchema);
