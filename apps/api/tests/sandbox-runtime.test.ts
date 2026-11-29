import { beforeEach, expect, it, vi } from 'vitest';
import { runOnDaytona } from '../src/modules/sandbox/daytona.js';
const mock = vi.hoisted(() => ({
  create: vi.fn(),
  executeCommand: vi.fn(),
  uploadFiles: vi.fn(),
  delete: vi.fn(),
  getSignedPreviewUrl: vi.fn(),
}));
vi.mock('@daytona/sdk', () => ({
  Daytona: class {
    create = mock.create;
  },
}));
beforeEach(() => {
  vi.resetAllMocks();
  mock.create.mockResolvedValue({
    process: mock,
    fs: mock,
    delete: mock.delete,
    getSignedPreviewUrl: mock.getSignedPreviewUrl,
  });
  mock.executeCommand.mockResolvedValue({ result: 'done', exitCode: 0 });
});
const files = [{ path: 'package.json', content: '{"dependencies":{"kleur":"latest"}}' }];
it('installs project dependencies before starting code in a private registry-limited sandbox', async () => {
  await runOnDaytona('node', files);
  expect(mock.create).toHaveBeenCalledWith(
    expect.objectContaining({ public: false, domainAllowList: 'registry.npmjs.org' }),
  );
  expect(mock.executeCommand.mock.calls.map((call) => call[0]).slice(1)).toEqual([
    'npm install --no-audit --no-fund',
    'npm start',
  ]);
  expect(mock.delete).toHaveBeenCalledOnce();
});
it('returns installation failures and releases the sandbox', async () => {
  mock.executeCommand
    .mockResolvedValueOnce({ exitCode: 0, result: '' })
    .mockResolvedValueOnce({ exitCode: 1, result: 'package version missing' });
  expect(await runOnDaytona('react', files)).toMatchObject({
    exitCode: 1,
    stderr: 'package version missing',
  });
  expect(mock.executeCommand).toHaveBeenCalledTimes(2);
  expect(mock.delete).toHaveBeenCalledOnce();
});
it('rejects non-project paths before allocating a sandbox', async () => {
  await expect(runOnDaytona('node', [{ path: '../other', content: '' }])).rejects.toThrow(
    'Invalid project file path',
  );
  expect(mock.create).not.toHaveBeenCalled();
});
