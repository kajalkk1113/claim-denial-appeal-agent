import mongoose, { Schema, type Document } from 'mongoose';
import type { ClaimStatus } from '../utils/claimValidation';

export interface IUploadedDocument {
  storedName: string;
  originalName: string;
  mimeType: string;
  size: number;
}

export interface IClaimActivity {
  _id?: mongoose.Types.ObjectId;
  action: 'created' | 'updated' | 'status_changed';
  fromStatus?: ClaimStatus;
  toStatus?: ClaimStatus;
  performedBy: mongoose.Types.ObjectId;
  actorRole: 'user' | 'admin';
  createdAt?: Date;
}

export interface IClaim extends Document {
  claimNumber: string;
  patientName: string;
  patientId: string;
  providerName: string;
  insuranceProvider: string;
  policyNumber?: string;
  serviceDate: Date;
  submissionDate: Date;
  claimAmount: number;
  deniedAmount: number;
  denialCode: string;
  denialReason: string;
  diagnosisCode: string;
  status: ClaimStatus;
  appealDate?: Date;
  recoveryDate?: Date;
  recoveryAmount?: number;
  appealCount: number;
  analysisCount: number;
  uploadedDocument?: IUploadedDocument;
  activityHistory: IClaimActivity[];
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const UploadedDocumentSchema = new Schema<IUploadedDocument>(
  {
    storedName: { type: String, required: true },
    originalName: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
  },
  { _id: false },
);

const ClaimActivitySchema = new Schema<IClaimActivity>(
  {
    action: {
      type: String,
      enum: ['created', 'updated', 'status_changed'],
      required: true,
    },
    fromStatus: { type: String, enum: ['Submitted', 'Denied', 'Under Review', 'Appeal Drafted', 'Appealed', 'Approved', 'Recovered'] },
    toStatus: { type: String, enum: ['Submitted', 'Denied', 'Under Review', 'Appeal Drafted', 'Appealed', 'Approved', 'Recovered'] },
    performedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    actorRole: { type: String, enum: ['user', 'admin'], required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

const ClaimSchema = new Schema<IClaim>(
  {
    claimNumber: {
      type: String,
      required: true,
      trim: true,
      unique: true,
      sparse: true,
    },
    patientName: { type: String, required: true, trim: true, maxlength: 120 },
    patientId: { type: String, required: true, trim: true, maxlength: 80 },
    providerName: { type: String, required: true, trim: true, maxlength: 120 },
    insuranceProvider: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    policyNumber: { type: String, trim: true, maxlength: 80 },
    serviceDate: { type: Date, required: true },
    submissionDate: { type: Date, required: true },
    claimAmount: { type: Number, required: true, min: 0 },
    deniedAmount: { type: Number, required: true, min: 0 },
    denialCode: { type: String, required: true, trim: true, maxlength: 40 },
    denialReason: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    diagnosisCode: {
      type: String,
      required: true,
      trim: true,
      maxlength: 20,
    },
    status: {
      type: String,
      enum: [
        'Submitted',
        'Denied',
        'Under Review',
        'Appeal Drafted',
        'Appealed',
        'Approved',
        'Recovered',
      ],
      default: 'Submitted',
    },
    appealDate: { type: Date, default: undefined },
    recoveryDate: { type: Date, default: undefined },
    recoveryAmount: { type: Number, min: 0, default: undefined },
    appealCount: { type: Number, min: 0, default: 0 },
    analysisCount: { type: Number, min: 0, default: 0 },
    uploadedDocument: { type: UploadedDocumentSchema, default: undefined },
    activityHistory: { type: [ClaimActivitySchema], default: [] },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
  },
  { timestamps: true },
);

ClaimSchema.index({ createdBy: 1, createdAt: -1 });

export default mongoose.model<IClaim>('Claim', ClaimSchema);
