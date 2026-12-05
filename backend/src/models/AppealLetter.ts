import mongoose, { Schema, type Document } from 'mongoose';

export const APPEAL_STATUSES = [
  'Draft',
  'Pending Review',
  'Submitted',
  'Approved',
  'Rejected',
] as const;

export type AppealStatus = (typeof APPEAL_STATUSES)[number];
export type AppealHistoryAction =
  | 'created'
  | 'edited'
  | 'submitted'
  | 'approved'
  | 'changes_requested'
  | 'rejected'
  | 'marked_submitted';

export interface IAppealHistoryEntry {
  _id?: mongoose.Types.ObjectId;
  action: AppealHistoryAction;
  performedBy: mongoose.Types.ObjectId;
  actorRole: 'user' | 'admin';
  note?: string;
  createdAt?: Date;
}

export interface IAppealLetter extends Document {
  claimId: mongoose.Types.ObjectId;
  createdBy: mongoose.Types.ObjectId;
  title: string;
  content: string;
  status: AppealStatus;
  reviewerNote?: string;
  reviewHistory: IAppealHistoryEntry[];
  createdAt: Date;
  updatedAt: Date;
}

const AppealHistorySchema = new Schema<IAppealHistoryEntry>(
  {
    action: {
      type: String,
      enum: ['created', 'edited', 'submitted', 'approved', 'changes_requested', 'rejected', 'marked_submitted'],
      required: true,
    },
    performedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    actorRole: { type: String, enum: ['user', 'admin'], required: true },
    note: { type: String, maxlength: 2000 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

const AppealLetterSchema = new Schema<IAppealLetter>(
  {
    claimId: { type: Schema.Types.ObjectId, ref: 'Claim', required: true, index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    content: { type: String, required: true, maxlength: 15000 },
    status: { type: String, enum: APPEAL_STATUSES, default: 'Draft', required: true },
    reviewerNote: { type: String, maxlength: 2000 },
    reviewHistory: { type: [AppealHistorySchema], default: [] },
  },
  { timestamps: true },
);

AppealLetterSchema.index({ createdBy: 1, updatedAt: -1 });
AppealLetterSchema.index({ status: 1, updatedAt: -1 });

export default mongoose.model<IAppealLetter>('AppealLetter', AppealLetterSchema);
