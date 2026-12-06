import mongoose, { Schema, type Document } from 'mongoose';

interface IProvisioningState extends Document {
  key: string;
  completedAt: Date;
  userId: mongoose.Types.ObjectId;
}

const ProvisioningStateSchema = new Schema<IProvisioningState>(
  {
    key: { type: String, required: true, unique: true },
    completedAt: { type: Date, required: true },
    userId: { type: Schema.Types.ObjectId, required: true },
  },
  { versionKey: false },
);

export default mongoose.models.ProvisioningState
  || mongoose.model<IProvisioningState>('ProvisioningState', ProvisioningStateSchema);
