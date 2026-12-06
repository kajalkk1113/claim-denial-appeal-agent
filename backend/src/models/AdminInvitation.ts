import mongoose, { Schema, type Document } from 'mongoose';

export interface IAdminInvitation extends Document {
  name: string;
  email: string;
  tokenHash: string;
  status: 'pending' | 'accepting' | 'accepted' | 'revoked';
  createdBy: mongoose.Types.ObjectId;
  expiresAt: Date;
  createdAt: Date;
  processingAt?: Date;
  acceptedAt?: Date;
  revokedAt?: Date;
}

const AdminInvitationSchema = new Schema<IAdminInvitation>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    tokenHash: { type: String, required: true, select: false },
    status: {
      type: String,
      enum: ['pending', 'accepting', 'accepted', 'revoked'],
      default: 'pending',
      required: true,
    },
    createdBy: { type: Schema.Types.ObjectId, required: true },
    expiresAt: { type: Date, required: true },
    processingAt: Date,
    acceptedAt: Date,
    revokedAt: Date,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

AdminInvitationSchema.index({ tokenHash: 1 }, { unique: true });
AdminInvitationSchema.index(
  { email: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } },
);
AdminInvitationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.models.AdminInvitation
  || mongoose.model<IAdminInvitation>('AdminInvitation', AdminInvitationSchema);
