import { env } from '../../config/env.js';
import { HttpError } from '../../core/errors/http-error.js';
type File = { path: string; content: string };
type Session = { id: string; expiresAt?: string };
export type RunResult = {
  stdout: string;
  stderr: string;
  exitCode: number;
  previewUrl?: string;
  jupyterUrl?: string;
};
function configured() {
  return Boolean(env.SANDBOX_RUNTIME_URL && env.SANDBOX_RUNTIME_TOKEN);
}
async function request<T>(path: string, body: unknown): Promise<T> {
  if (!configured())
    throw new HttpError(
      503,
      'Sandbox execution is not configured. Set SANDBOX_RUNTIME_URL and SANDBOX_RUNTIME_TOKEN.',
      'sandbox_unavailable',
    );
  const response = await fetch(`${env.SANDBOX_RUNTIME_URL!.replace(/\/$/, '')}${path}`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.SANDBOX_RUNTIME_TOKEN}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok)
    throw new HttpError(
      502,
      'Isolated sandbox runtime is unavailable',
      'sandbox_runtime_unavailable',
    );
  return response.json() as Promise<T>;
}
export async function startRuntime(input: {
  environment: string;
  files: File[];
  sessionId?: string;
}): Promise<Session> {
  return request<Session>('/v1/sessions', input);
}
export async function executeRuntime(
  sessionId: string,
  input: { environment: string; files: File[] },
): Promise<RunResult> {
  return request<RunResult>(`/v1/sessions/${encodeURIComponent(sessionId)}/execute`, input);
}
