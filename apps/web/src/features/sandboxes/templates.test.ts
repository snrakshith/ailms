import { expect, it } from 'vitest';
import { templates, addDependency } from './templates';

it.each(['javascript', 'typescript', 'node', 'react'] as const)(
  'supplies a runnable npm manifest for %s',
  (env) => {
    const files = templates[env];
    const updated = addDependency(
      addDependency(files, '@scope/example@^2.3.0', env),
      'kleur@next',
      env,
    );
    const manifest = JSON.parse(updated.find((f) => f.path === 'package.json')!.content);
    expect(manifest.scripts.start).toBeTruthy();
    expect(manifest.dependencies).toMatchObject({ '@scope/example': '^2.3.0', kleur: 'next' });
    expect(updated.filter((f) => f.path !== 'package.json')).toEqual(
      files.filter((f) => f.path !== 'package.json'),
    );
  },
);
it('includes Python modules and an executable notebook cell', () => {
  expect(templates.python.map((f) => f.path)).toEqual(['main.py', 'greeting.py']);
  expect(JSON.parse(templates.jupyter[0].content).cells[0].cell_type).toBe('code');
});
