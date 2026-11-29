import { Daytona } from '@daytona/sdk';
import { HttpError } from '../../core/errors/http-error.js';
import type { RunResult } from './sandbox.runtime.js';

export const validPath = (path: string) =>
  path.length <= 160 &&
  path.split('/').every((part) => /^[\w.-]+$/.test(part) && part !== '.' && part !== '..');
export async function runOnDaytona(
  environment: string,
  files: { path: string; content: string }[],
): Promise<RunResult> {
  if (files.some((f) => !validPath(f.path)))
    throw new HttpError(422, 'Invalid project file path', 'invalid_path');
  const daytona = new Daytona({ apiKey: process.env.DAYTONA_API_KEY });
  const web = ['javascript', 'typescript', 'react'].includes(environment);
  const notebook = environment === 'jupyter';
  const box = await daytona.create({
    snapshot: process.env.DAYTONA_SANDBOX_SNAPSHOT,
    public: false,
    ephemeral: true,
    autoStopInterval: 5,
    ttlMinutes: 15,
    domainAllowList: 'registry.npmjs.org',
  });
  let keepPreview = false;
  try {
    const cwd = '/tmp/learner-project';
    const dirs = new Set([
      cwd,
      ...files
        .filter((f) => f.path.includes('/'))
        .map((f) => cwd + '/' + f.path.slice(0, f.path.lastIndexOf('/'))),
    ]);
    await box.process.executeCommand('mkdir -p ' + [...dirs].join(' '));
    await box.fs.uploadFiles(
      files.map((f) => ({ destination: cwd + '/' + f.path, source: Buffer.from(f.content) })),
    );
    const npm = files.some((f) => f.path === 'package.json');
    let output = '';
    if (npm) {
      const install = await box.process.executeCommand(
        'npm install --no-audit --no-fund',
        cwd,
        {},
        90,
      );
      output = install.result.slice(-32000);
      if (install.exitCode !== 0) return { stdout: '', stderr: output, exitCode: install.exitCode };
    }
    const command = notebook
      ? 'jupyter lab --no-browser --ip=0.0.0.0 --port=3000 --ServerApp.allow_remote_access=True --IdentityProvider.token=""'
      : environment === 'python'
        ? 'python3 main.py'
        : npm
          ? 'npm start'
          : 'node index.js';
    const preview = (web && npm) || notebook;
    const result = await box.process.executeCommand(
      preview
        ? `(${command}) > /tmp/preview.log 2>&1 < /dev/null & for i in $(seq 1 40); do curl -fsS http://localhost:3000/ -o /dev/null && exit 0; sleep 0.5; done; cat /tmp/preview.log; exit 1`
        : command,
      cwd,
      {},
      35,
    );
    const response: RunResult = {
      stdout: (output + '\n' + result.result).slice(-64000),
      stderr: '',
      exitCode: result.exitCode,
    };
    if (preview && result.exitCode === 0) {
      const link = await box.getSignedPreviewUrl(3000, 300);
      response[notebook ? 'jupyterUrl' : 'previewUrl'] = link.url;
      keepPreview = true;
    }
    return response;
  } finally {
    if (!keepPreview) await box.delete();
  }
}
