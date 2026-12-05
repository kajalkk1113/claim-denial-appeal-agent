import mongoose, { Schema, type Document } from 'mongoose';

export const AI_ANALYSIS_STATUSES = ['pending', 'processing', 'completed', 'failed'] as const;
export type AIAnalysisStatus = (typeof AI_ANALYSIS_STATUSES)[number];
export type HumanReviewStatus = 'not_ready' | 'required' | 'reviewed';

export interface IAIAnalysis extends Document {
  sourceId: string;
  claimId: mongoose.Types.ObjectId;
  createdBy: mongoose.Types.ObjectId;
  provider: 'Gemini';
  modelName: string;
  status: AIAnalysisStatus;
  denialCode?: string;
  denialExplanation?: string;
  recommendations: string[];
  missingDocuments: string[];
  humanReviewStatus: HumanReviewStatus;
  humanReviewedBy?: mongoose.Types.ObjectId;
  humanReviewedAt?: Date;
  reviewNote?: string;
  createdAt: Date;
  updatedAt: Date;
}

const AIAnalysisSchema = new Schema<IAIAnalysis>(
  {
    sourceId: { type: String, required: true, trim: true, maxlength: 128, unique: true },
    claimId: { type: Schema.Types.ObjectId, ref: 'Claim', required: true, index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    provider: { type: String, enum: ['Gemini'], required: true },
    modelName: { type: String, required: true, trim: true, maxlength: 100 },
    status: { type: String, enum: AI_ANALYSIS_STATUSES, required: true },
    denialCode: { type: String, trim: true, maxlength: 40 },
    denialExplanation: { type: String, trim: true, maxlength: 3000 },
    recommendations: {
      type: [{ type: String, trim: true, maxlength: 500 }],
      default: [],
    },
    missingDocuments: {
      type: [{ type: String, trim: true, maxlength: 500 }],
      default: [],
    },
    humanReviewStatus: { type: String, enum: ['not_ready', 'required', 'reviewed'], default: 'not_ready', required: true },
    humanReviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    humanReviewedAt: { type: Date },
    reviewNote: { type: String, trim: true, maxlength: 2000 },
  },
  { timestamps: true },
);

AIAnalysisSchema.index({ status: 1, updatedAt: -1 });
AIAnalysisSchema.index({ humanReviewStatus: 1, updatedAt: -1 });

export default mongoose.model<IAIAnalysis>('AIAnalysis', AIAnalysisSchema);
