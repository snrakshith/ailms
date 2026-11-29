import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../infrastructure/security/session.js';
import { SandboxProjectModel, SandboxRunQuotaModel } from './sandbox.models.js';
import { executeRuntime, startRuntime } from './sandbox.runtime.js';
import { runOnDaytona, validPath } from './daytona.js';
import { validateWorkspacePath } from './workspace-path.js';
const env = z.enum(['javascript', 'typescript', 'node', 'react', 'python', 'jupyter']);
export const sandboxProjectInput = z.object({
  name: z.string().trim().min(2).max(80),
  environment: env,
  files: z
    .array(
      z.object({
        path: z
          .string()
          .regex(/^[\w./-]+$/)
          .max(160)
          .refine(validPath)
          .refine((path) => {
            try {
              validateWorkspacePath(path);
              return true;
            } catch {
              return false;
            }
          }),
        content: z.string().max(200000),
      }),
    )
    .min(1)
    .max(40)
    .refine(
      (files) => new Set(files.map((file) => file.path)).size === files.length,
      'Duplicate file paths',
    ),
});
const saveInput = sandboxProjectInput.extend({
  revision: z
    .number()
    .int()
    .nonnegative()
    .max(Number.MAX_SAFE_INTEGER - 1),
});
type ProjectRow = {
  _id: { toString(): string };
  name: string;
  environment: z.infer<typeof env>;
  files: { path: string; content: string }[];
  updatedAt: Date;
  status: 'stopped' | 'starting' | 'running';
  revision?: number;
};
const present = (p: ProjectRow) => ({
  id: String(p._id),
  name: p.name,
  environment: p.environment,
  files: p.files,
  updatedAt: p.updatedAt.toISOString(),
  status: p.status,
  revision: p.revision ?? 0,
});
export function createSandboxRouter() {
  const router = Router();
  router.use(requireAuth);
  router.get('/', async (req, res) =>
    res.json({
      data: (
        await SandboxProjectModel.find({ userId: req.principal!.id }).sort({ updatedAt: -1 }).lean()
      ).map(present),
    }),
  );
  router.post('/', async (req, res) => {
    const body = sandboxProjectInput.parse(req.body);
    if ((await SandboxProjectModel.countDocuments({ userId: req.principal!.id })) >= 20)
      return res.status(429).json({ error: 'Project limit reached' });
    const p = await SandboxProjectModel.create({ ...body, userId: req.principal!.id });
    res.status(201).json({ data: present(p) });
  });
  router.put('/:id', async (req, res) => {
    const { revision, ...body } = saveInput.parse(req.body);
    const p = await SandboxProjectModel.findOneAndUpdate(
      {
        _id: req.params.id,
        userId: req.principal!.id,
        ...(revision === 0
          ? { $or: [{ revision: 0 }, { revision: { $exists: false } }] }
          : { revision }),
      },
      { $set: body, $inc: { revision: 1 } },
      { new: true, runValidators: true },
    );
    if (!p) {
      const exists = await SandboxProjectModel.exists({
        _id: req.params.id,
        userId: req.principal!.id,
      });
      if (!exists) return res.status(404).json({ error: 'Sandbox not found' });
      return res.status(409).json({
        title: 'revision_conflict',
        detail: 'This sandbox changed elsewhere. Copy your edits before reloading.',
      });
    }
    res.json({ data: present(p) });
  });
  router.delete('/:id', async (req, res) => {
    const p = await SandboxProjectModel.findOneAndDelete({
      _id: req.params.id,
      userId: req.principal!.id,
    });
    if (!p) return res.status(404).json({ error: 'Sandbox not found' });
    res.status(204).end();
  });
  router.post('/:id/run', async (req, res) => {
    const project = await SandboxProjectModel.findOne({
      _id: req.params.id,
      userId: req.principal!.id,
    });
    if (!project) return res.status(404).json({ error: 'Sandbox not found' });
    const day = new Date().toISOString().slice(0, 10);
    let quota;
    try {
      quota = await SandboxRunQuotaModel.findOneAndUpdate(
        { userId: req.principal!.id, day, count: { $lt: 50 } },
        { $inc: { count: 1 } },
        { upsert: true, new: true },
      );
    } catch (error) {
      if ((error as { code?: number }).code === 11000)
        return res.status(429).json({ error: 'Daily sandbox run limit reached' });
      throw error;
    }
    if (!quota) return res.status(429).json({ error: 'Daily sandbox run limit reached' });
    if (process.env.DAYTONA_API_KEY) {
      const result = await runOnDaytona(project.environment, project.files);
      return res.json({ data: { ...result, remainingRuns: 50 - quota.count } });
    }
    const session = project.runtimeSessionId
      ? { id: project.runtimeSessionId }
      : await startRuntime({ environment: project.environment, files: project.files });
    const result = await executeRuntime(session.id, {
      environment: project.environment,
      files: project.files,
    });
    project.runtimeSessionId = session.id;
    project.status = 'running';
    await project.save();
    res.json({ data: { ...result, remainingRuns: 50 - quota.count } });
  });
  return router;
}
