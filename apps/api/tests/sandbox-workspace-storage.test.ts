import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { restoreWorkspace, stageWorkspace } from '../src/modules/sandbox/workspace-storage.js';

describe('workspace staging', () => {
  it('writes deterministic, content-addressed files before the immutable manifest', async () => {
    const objects = new Map<string, Uint8Array>();
    const staged = await stageWorkspace(
      '0123456789abcdef01234567',
      1,
      [
        { path: 'z.txt', content: 'second' },
        { path: 'src/a.ts', content: 'first' },
      ],
      async (key, bytes) => {
        objects.set(key, bytes);
      },
    );
    const manifest = objects.get(staged.manifestKey)!;
    expect(staged.manifestHash).toBe(createHash('sha256').update(manifest).digest('hex'));
    const data = JSON.parse(Buffer.from(manifest).toString());
    expect(data.entries.map((entry: { path: string }) => entry.path)).toEqual([
      'src/a.ts',
      'z.txt',
    ]);
    for (const entry of data.entries) {
      const bytes = objects.get(`workspaces/0123456789abcdef01234567/blobs/${entry.sha256}`)!;
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(entry.sha256);
    }
    expect([...objects.keys()].at(-1)).toBe(staged.manifestKey);
  });
  it('rejects invalid or duplicate paths before writing any object', async () => {
    const writes: string[] = [];
    const write = async (key: string) => {
      writes.push(key);
    };
    await expect(
      stageWorkspace('0123456789abcdef01234567', 1, [{ path: '../x', content: '' }], write),
    ).rejects.toThrow();
    await expect(
      stageWorkspace(
        '0123456789abcdef01234567',
        1,
        [
          { path: 'x', content: '' },
          { path: 'x', content: 'other' },
        ],
        write,
      ),
    ).rejects.toThrow();
    expect(writes).toEqual([]);
  });
  it('restores verified content and rejects corrupted blobs', async () => {
    const objects = new Map<string, Uint8Array>();
    const id = '0123456789abcdef01234567';
    const staged = await stageWorkspace(
      id,
      1,
      [{ path: 'src/a.ts', content: 'hello' }],
      async (key, bytes) => {
        objects.set(key, bytes);
      },
    );
    const read = async (key: string) => {
      const value = objects.get(key);
      if (!value) throw new Error('missing');
      return value;
    };
    expect(await restoreWorkspace(id, staged.manifestKey, staged.manifestHash, read)).toEqual([
      { path: 'src/a.ts', content: 'hello' },
    ]);
    const blobKey = [...objects.keys()].find((key) => key.includes('/blobs/'))!;
    objects.set(blobKey, Buffer.from('wrong'));
    await expect(
      restoreWorkspace(id, staged.manifestKey, staged.manifestHash, read),
    ).rejects.toThrow('integrity');
  });
});
