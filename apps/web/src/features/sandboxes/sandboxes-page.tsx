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
  revision: number;
};
import CodeMirror from '@uiw/react-codemirror';
import { javascript } from '@codemirror/lang-javascript';
import { python } from '@codemirror/lang-python';
import { json } from '@codemirror/lang-json';
import { html } from '@codemirror/lang-html';
import { templates, addDependency } from './templates';
export function SandboxesPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [project, setProject] = useState<Project | null>(null);
  const [environment, setEnvironment] = useState<Environment>('javascript');
  const [name, setName] = useState('My sandbox');
  const [saving, setSaving] = useState(false);
  const [output, setOutput] = useState('');
  const [running, setRunning] = useState(false);
  const [preview, setPreview] = useState('');
  const [selected, setSelected] = useState('');
  const [spec, setSpec] = useState('');
  const [fileName, setFileName] = useState('');
  const active = project?.files.find((f) => f.path === selected) ?? project?.files[0];
  useDocumentTitle('Sandboxes');
  const load = () => api<{ data: Project[] }>('/sandboxes').then((x) => setProjects(x.data));
  useEffect(() => {
    void load();
  }, []);
  const create = async () => {
    const files = templates[environment];
    const r = await api<{ data: Project }>('/sandboxes', {
      method: 'POST',
      body: JSON.stringify({ name, environment, files }),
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
          revision: project.revision,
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

    setRunning(true);
    setPreview('');
    setOutput('Starting isolated runtime…');
    try {
      await save();
      const result = await api<{
        data: {
          stdout: string;
          stderr: string;
          exitCode: number;
          previewUrl?: string;
          jupyterUrl?: string;
        };
      }>(`/sandboxes/${project.id}/run`, { method: 'POST', timeoutMs: 240000 });
      const data = result.data;
      setOutput(
        `${data.stdout}${data.stderr ? `\n${data.stderr}` : ''}\nExit code: ${data.exitCode}`,
      );
      const url = data.previewUrl ?? data.jupyterUrl;
      if (url && new URL(url).protocol === 'https:') setPreview(url);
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
            {(Object.keys(templates) as Environment[]).map((v) => (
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
          <nav aria-label="Project files">
            {project.files.map((f) => (
              <button
                key={f.path}
                aria-pressed={active?.path === f.path}
                onClick={() => setSelected(f.path)}
              >
                {f.path}
              </button>
            ))}
          </nav>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (
                !fileName.split('/').every((x) => /^[\w-][\w.-]*$/.test(x)) ||
                project.files.some((f) => f.path === fileName)
              )
                return setOutput('Choose a unique relative file path.');
              setProject({
                ...project,
                files: [...project.files, { path: fileName, content: '' }],
              });
              setSelected(fileName);
              setFileName('');
            }}
          >
            <input
              aria-label="New file path"
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
            />
            <button>Add file</button>
          </form>
          {active && (
            <CodeMirror
              key={project.id + active.path}
              editable={!saving && !running}
              value={active.content}
              height="400px"
              extensions={[
                active.path.endsWith('.py')
                  ? python()
                  : /\.(json|ipynb)$/.test(active.path)
                    ? json()
                    : active.path.endsWith('.html')
                      ? html()
                      : javascript({ jsx: true, typescript: true }),
              ]}
              onChange={(content) =>
                setProject({
                  ...project,
                  files: project.files.map((f) => (f.path === active.path ? { ...f, content } : f)),
                })
              }
            />
          )}
          {!['python', 'jupyter'].includes(project.environment) && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                try {
                  setProject({
                    ...project,
                    files: addDependency(project.files, spec, project.environment),
                  });
                  setSpec('');
                  setOutput('Dependency added to package.json. Run to install.');
                } catch (err) {
                  setOutput(String(err));
                }
              }}
            >
              <label>
                npm package
                <input
                  value={spec}
                  onChange={(e) => setSpec(e.target.value)}
                  placeholder="@scope/package@version"
                />
              </label>
              <button>Add dependency</button>
            </form>
          )}
          <p>
            <button
              className="aq-primary"
              disabled={saving || running}
              onClick={() =>
                void save().catch((error) =>
                  setOutput(error instanceof Error ? error.message : 'Save failed'),
                )
              }
            >
              <Save size={16} /> {saving ? 'Saving…' : 'Save'}
            </button>{' '}
            <button className="aq-outline" disabled={running} onClick={() => void run()}>
              <Play size={16} /> Run in managed runtime
            </button>
          </p>
          {preview && (
            <a href={preview} target="_blank" rel="noreferrer">
              Open running project
            </a>
          )}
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
