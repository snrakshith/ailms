import { describe, expect, it } from 'vitest';
import { validateWorkspacePath } from '../src/modules/sandbox/workspace-path.js';

describe('workspace path validation', () => {
  it.each(['src/main.ts', '.env.example', 'notebooks/analysis.ipynb'])('accepts %s', (path) => {
    expect(validateWorkspacePath(path)).toBe(path);
  });
  it.each([
    '/etc/passwd',
    'a/../b',
    'a//b',
    'a\\b',
    'a/node_modules/x',
    'a/\u0000b',
    'cafe\u0301.txt',
  ])('rejects %s', (path) => {
    expect(() => validateWorkspacePath(path)).toThrow('Invalid workspace path');
  });
});
