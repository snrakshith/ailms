const excluded = new Set(['.git', '.venv', 'node_modules', '__pycache__']);

/** Validate a workspace path before using it in a manifest or runtime. */
export function validateWorkspacePath(path: string): string {
  const normalized = path.normalize('NFC');
  const segments = normalized.split('/');
  if (
    normalized !== path ||
    Buffer.byteLength(path, 'utf8') > 512 ||
    segments.length > 32 ||
    segments.some(
      (segment) =>
        !segment ||
        segment === '.' ||
        segment === '..' ||
        excluded.has(segment) ||
        /[\u0000-\u001f\u007f\\]/u.test(segment),
    )
  ) {
    throw new Error('Invalid workspace path');
  }
  return normalized;
}
