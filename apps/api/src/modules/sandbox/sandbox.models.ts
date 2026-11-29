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
        content: { type: String, required: true, maxlength: 200000 },
      },
    ],
    status: { type: String, enum: ['stopped', 'starting', 'running'], default: 'stopped' },
  },
  { timestamps: true, versionKey: false },
);
projectSchema.index({ userId: 1, updatedAt: -1 });
export const SandboxProjectModel = mongoose.model('SandboxProject', projectSchema);
