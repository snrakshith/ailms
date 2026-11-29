import { createHash, randomUUID } from 'node:crypto';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { validateWorkspacePath } from './workspace-path.js';

export type WorkspaceFile = { path: string; content: string };
export type ObjectWriter = (key: string, bytes: Uint8Array) => Promise<void>;
export type ObjectReader = (key: string) => Promise<Uint8Array>;

/** Write content-addressed blobs and an immutable manifest before updating the head. */
export async function stageWorkspace(
  sandboxId: string,
  revision: number,
  files: WorkspaceFile[],
  write: ObjectWriter,
): Promise<{ manifestKey: string; manifestHash: string }> {
  if (!/^[a-f0-9]{24}$/.test(sandboxId) || !Number.isSafeInteger(revision) || revision < 1)
    throw new Error('Invalid workspace identity or revision');
  const paths = new Set<string>();
  const entries = files.map((file) => {
    const path = validateWorkspacePath(file.path);
    if (paths.has(path)) throw new Error('Duplicate workspace path');
    paths.add(path);
    const bytes = Buffer.from(file.content, 'utf8');
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    return { path, bytes, sha256, size: bytes.length };
  });
  entries.sort((left, right) => Buffer.compare(Buffer.from(left.path), Buffer.from(right.path)));
  for (const entry of entries)
    await write(`workspaces/${sandboxId}/blobs/${entry.sha256}`, entry.bytes);
  const manifest = Buffer.from(
    JSON.stringify({
      schemaVersion: 1,
      sandboxId,
      revision,
      entries: entries.map(({ path, sha256, size }) => ({
        path,
        type: 'file',
        sha256,
        size,
        mode: 420,
      })),
    }),
  );
  const manifestHash = createHash('sha256').update(manifest).digest('hex');
  const manifestKey = `workspaces/${sandboxId}/manifests/${revision}-${randomUUID()}.json`;
  await write(manifestKey, manifest);
  return { manifestKey, manifestHash };
}

export function s3WorkspaceWriter(bucket: string): ObjectWriter {
  const client = new S3Client({});
  return async (key, bytes) => {
    try {
      await client.send(
        new PutObjectCommand({ Bucket: bucket, Key: key, Body: bytes, IfNoneMatch: '*' }),
      );
    } catch (error) {
      if ((error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode !== 412)
        throw error;
      const existing = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      if (
        !existing.Body ||
        !Buffer.from(await existing.Body.transformToByteArray()).equals(Buffer.from(bytes))
      )
        throw new Error('Existing workspace object does not match staged content');
    }
  };
}

/** Restore only a complete manifest whose file contents match their hashes. */
export async function restoreWorkspace(
  sandboxId: string,
  manifestKey: string,
  manifestHash: string,
  read: ObjectReader,
): Promise<WorkspaceFile[]> {
  if (
    !/^[a-f0-9]{24}$/.test(sandboxId) ||
    !manifestKey.startsWith(`workspaces/${sandboxId}/manifests/`) ||
    !/^[a-f0-9]{64}$/.test(manifestHash)
  )
    throw new Error('Invalid workspace manifest reference');
  const bytes = await read(manifestKey);
  if (createHash('sha256').update(bytes).digest('hex') !== manifestHash)
    throw new Error('Workspace manifest hash mismatch');
  const manifest = JSON.parse(Buffer.from(bytes).toString('utf8')) as {
    schemaVersion: number;
    sandboxId: string;
    entries: Array<{ path: string; type: string; sha256: string; size: number }>;
  };
  if (
    manifest.schemaVersion !== 1 ||
    manifest.sandboxId !== sandboxId ||
    !Array.isArray(manifest.entries) ||
    manifest.entries.length > 40
  )
    throw new Error('Invalid workspace manifest');
  const paths = new Set<string>();
  const result: WorkspaceFile[] = [];
  for (const entry of manifest.entries) {
    const path = validateWorkspacePath(entry.path);
    if (
      paths.has(path) ||
      entry.type !== 'file' ||
      !/^[a-f0-9]{64}$/.test(entry.sha256) ||
      !Number.isSafeInteger(entry.size) ||
      entry.size < 0 ||
      entry.size > 200000
    )
      throw new Error('Invalid workspace entry');
    paths.add(path);
    const content = await read(`workspaces/${sandboxId}/blobs/${entry.sha256}`);
    if (
      content.length !== entry.size ||
      createHash('sha256').update(content).digest('hex') !== entry.sha256
    )
      throw new Error('Workspace blob integrity mismatch');
    result.push({ path, content: Buffer.from(content).toString('utf8') });
  }
  return result;
}
