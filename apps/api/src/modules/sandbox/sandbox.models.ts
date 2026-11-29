import mongoose, { Schema } from 'mongoose';
const projectSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    name: { type: String, required: true, maxlength: 80 },
    environment: {
      type: String,
      enum: ['javascript', 'typescript', 'node', 'react', 'python', 'jupyter'],
      required: true,
    },
    files: [
      {
        path: { type: String, required: true },
        content: { type: String, default: '', maxlength: 200000 },
      },
    ],
    status: { type: String, enum: ['stopped', 'starting', 'running'], default: 'stopped' },
    runtimeSessionId: { type: String },
    revision: { type: Number, required: true, default: 0, min: 0 },
  },
  { timestamps: true, versionKey: false },
);
projectSchema.index({ userId: 1, updatedAt: -1 });
export const SandboxProjectModel = mongoose.model('SandboxProject', projectSchema);
const runSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    day: { type: String, required: true },
    count: { type: Number, required: true, default: 0 },
  },
  { timestamps: true, versionKey: false },
);
runSchema.index({ userId: 1, day: 1 }, { unique: true });
export const SandboxRunQuotaModel = mongoose.model('SandboxRunQuota', runSchema);
