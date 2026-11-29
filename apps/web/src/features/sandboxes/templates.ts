import type { SandboxEnvironment, SandboxFile } from '@sapling/contracts';

const file = (path: string, content: string): SandboxFile => ({ path, content });
const json = (value: unknown) => JSON.stringify(value, null, 2) + '\n';
const manifest = (start: string, dependencies = {}) =>
  file(
    'package.json',
    json({ name: 'workspace', private: true, type: 'module', scripts: { start }, dependencies }),
  );
const html = (entry: string) =>
  file(
    'index.html',
    '<main id="root"></main><script type="module" src="/' + entry + '"></script>\n',
  );
export const templates: Record<SandboxEnvironment, SandboxFile[]> = {
  javascript: [
    file('index.js', 'document.querySelector("#root").textContent = "Hello JavaScript";\n'),
    html('index.js'),
    manifest('vite --host 0.0.0.0 --port 3000 --strictPort', { vite: '^7.0.0' }),
  ],
  typescript: [
    file(
      'index.ts',
      'const greeting: string = "Hello TypeScript";\ndocument.querySelector("#root")!.textContent = greeting;\n',
    ),
    html('index.ts'),
    manifest('vite --host 0.0.0.0 --port 3000 --strictPort', {
      vite: '^7.0.0',
      typescript: '^5.9.0',
    }),
    file(
      'tsconfig.json',
      json({ compilerOptions: { strict: true, target: 'ES2022', module: 'ESNext' } }),
    ),
  ],
  node: [file('index.js', 'console.log("Hello Node.js");\n'), manifest('node index.js')],
  react: [
    file(
      'src/App.tsx',
      'import React from "react";\nexport default function App(){return <h1>Hello React</h1>}\n',
    ),
    file(
      'src/main.tsx',
      'import React from "react";\nimport {createRoot} from "react-dom/client";\nimport App from "./App";\ncreateRoot(document.getElementById("root")!).render(<App/>);\n',
    ),
    html('src/main.tsx'),
    manifest('vite --host 0.0.0.0 --port 3000 --strictPort', {
      vite: '^7.0.0',
      react: '^19.0.0',
      'react-dom': '^19.0.0',
    }),
  ],
  python: [
    file('main.py', 'from greeting import greet\nprint(greet("Python"))\n'),
    file('greeting.py', 'def greet(name):\n    return f"Hello {name}"\n'),
  ],
  jupyter: [
    file(
      'notebook.ipynb',
      json({
        nbformat: 4,
        nbformat_minor: 5,
        metadata: { kernelspec: { name: 'python3', display_name: 'Python 3', language: 'python' } },
        cells: [
          {
            id: 'example',
            cell_type: 'code',
            metadata: {},
            execution_count: null,
            outputs: [],
            source: ['sum(range(5))'],
          },
        ],
      }),
    ),
  ],
};

export function addDependency(files: SandboxFile[], spec: string, environment: SandboxEnvironment) {
  const match = /^((?:@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]*)(?:@([^/@:\\]+))?$/i.exec(spec.trim());
  if (!match)
    throw new Error('Enter an npm registry package name with an optional version or tag.');
  const current =
    files.find((f) => f.path === 'package.json') ??
    templates[environment].find((f) => f.path === 'package.json');
  if (!current) throw new Error('This template uses Python packages.');
  const pkg = JSON.parse(current.content);
  const next = file(
    current.path,
    json({ ...pkg, dependencies: { ...pkg.dependencies, [match[1]]: match[2] || 'latest' } }),
  );
  return files.some((f) => f.path === next.path)
    ? files.map((f) => (f.path === next.path ? next : f))
    : [...files, next];
}
