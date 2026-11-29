import { useEffect, useState } from 'react';
import { Code2, Play, Plus, Save } from 'lucide-react';
import { api } from '../../core/api/client';
import { useDocumentTitle } from '../../shared/hooks/use-document-title';
type Environment = 'javascript' | 'typescript' | 'node' | 'react' | 'python' | 'jupyter';
type Project = {
  id: string;
  name: string;
  environment: Environment;
  files: { path: string; content: string }[];
  updatedAt: string;
  status: string;
};
const starters: Record<Environment, { path: string; content: string }> = {
  javascript: { path: 'index.js', content: 'console.log("Hello from JavaScript");\n' },
  typescript: {
    path: 'index.ts',
    content: 'const message: string = "Hello from TypeScript";\nconsole.log(message);\n',
  },
  node: { path: 'index.js', content: 'console.log("Hello from Node.js");\n' },
  react: {
    path: 'src/App.tsx',
    content: 'export default function App() { return <h1>Hello React</h1>; }\n',
  },
  python: { path: 'main.py', content: 'print("Hello from Python")\n' },
  jupyter: {
    path: 'notebook.ipynb',
    content: '{\n "cells": [],\n "nbformat": 4,\n "nbformat_minor": 5\n}\n',
  },
};
export function SandboxesPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [project, setProject] = useState<Project | null>(null);
  const [environment, setEnvironment] = useState<Environment>('javascript');
  const [name, setName] = useState('My sandbox');
  const [saving, setSaving] = useState(false);
  const [output, setOutput] = useState('');
  const [running, setRunning] = useState(false);
  useDocumentTitle('Sandboxes');
  const load = () => api<{ data: Project[] }>('/sandboxes').then((x) => setProjects(x.data));
  useEffect(() => {
    void load();
  }, []);
  const create = async () => {
    const file = starters[environment];
    const r = await api<{ data: Project }>('/sandboxes', {
      method: 'POST',
      body: JSON.stringify({ name, environment, files: [file] }),
    });
    setProject(r.data);
    setProjects((v) => [r.data, ...v]);
  };
  const save = async () => {
    if (!project) return;
    setSaving(true);
    try {
      const r = await api<{ data: Project }>(`/sandboxes/${project.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: project.name,
          environment: project.environment,
          files: project.files,
        }),
      });
      setProject(r.data);
      setProjects((v) => v.map((x) => (x.id === r.data.id ? r.data : x)));
    } finally {
      setSaving(false);
    }
  };
  const run = async () => {
    if (!project) return;
    await save();
    setRunning(true);
    setOutput('Starting isolated runtime…');
    try {
      const result = await api<{
        data: {
          stdout: string;
          stderr: string;
          exitCode: number;
          previewUrl?: string;
          jupyterUrl?: string;
        };
      }>(`/sandboxes/${project.id}/run`, { method: 'POST' });
      const data = result.data;
      setOutput(
        `${data.stdout}${data.stderr ? `\n${data.stderr}` : ''}\nExit code: ${data.exitCode}`,
      );
      if (data.previewUrl || data.jupyterUrl)
        window.open(data.previewUrl ?? data.jupyterUrl, '_blank', 'noopener,noreferrer');
    } catch (error) {
      setOutput(error instanceof Error ? error.message : 'Sandbox execution failed');
    } finally {
      setRunning(false);
    }
  };
  return (
    <div className="aq-page">
      <span className="aq-kicker">PRIVATE WORKSPACES</span>
      <h1>Code sandboxes</h1>
      <p>
        Create, save, and reopen private starter projects. Runs are delivered through isolated
        managed runtimes when configured.
      </p>
      {!project ? (
        <>
          <div className="aq-tab-row">
            {(Object.keys(starters) as Environment[]).map((v) => (
              <button
                key={v}
                className={`aq-outline ${environment === v ? 'aq-tab-active' : ''}`}
                onClick={() => setEnvironment(v)}
              >
                {v}
              </button>
            ))}
          </div>
          <label>
            Project name
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <p>
            <button className="aq-primary" onClick={() => void create()}>
              <Plus size={16} /> Create sandbox
            </button>
          </p>
          <div className="aq-library-grid">
            {projects.map((p) => (
              <article className="aq-library-card" key={p.id}>
                <Code2 />
                <h2>{p.name}</h2>
                <p>
                  {p.environment} · {new Date(p.updatedAt).toLocaleDateString()}
                </p>
                <button className="aq-outline" onClick={() => setProject(p)}>
                  Open
                </button>
              </article>
            ))}
          </div>
        </>
      ) : (
        <section className="aq-exp-card">
          <button className="aq-text-link" onClick={() => setProject(null)}>
            ← All sandboxes
          </button>
          <h2>
            {project.name} <small>{project.environment}</small>
          </h2>
          <label>
            File: {project.files[0].path}
            <textarea
              style={{ width: '100%', minHeight: 360, fontFamily: 'monospace' }}
              value={project.files[0].content}
              onChange={(e) =>
                setProject({
                  ...project,
                  files: [{ ...project.files[0], content: e.target.value }],
                })
              }
            />
          </label>
          <p>
            <button className="aq-primary" disabled={saving} onClick={() => void save()}>
              <Save size={16} /> {saving ? 'Saving…' : 'Save'}
            </button>{' '}
            <button className="aq-outline" disabled={running} onClick={() => void run()}>
              <Play size={16} /> Run in managed runtime
            </button>
          </p>
          {output && (
            <pre className="aq-code-editor">
              <code>{output}</code>
            </pre>
          )}
        </section>
      )}
    </div>
  );
}
