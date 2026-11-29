# 11 — Starter templates and execution specification

## 1. Catalog contract

Template version immutable, signed manifest: `id`, `slug`, `version`, `title`, `description`, `language`, `profileId`, `imageDigest`, `templateManifestKey`, `defaultOpenPath`, `commands[]` (id,label,executable,args,port?), `allowedPorts[]`, `exclusions[]`, `minProtocolVersion`, `publishedAt`, `status`. Image digest approved in runtime release and resolved by server. Client sends template ID only, no image or command override. Publish validation: canonical path/size, no secrets, valid lockfile, no symlink/special file, image signature, all declared commands smoke-tested. Retire version without mutating prior projects; emergency deny vulnerable digest and offer safe migration. Initial six starters:

| Template | Files | Command ID → execution | Preview |
|---|---|---|---|
| JavaScript (vanilla) | index.html, src/main.js, style.css, package.json, lock | `dev` → npm run dev; `test` → npm test | 5173 Vite |
| Node.js | src/index.js, src/server.js, package.json, lock, test | `run` → npm run start; `serve` → npm run serve; `test` | 3000 Express |
| React | index.html, src/App.jsx, src/main.jsx, package.json, lock, vite.config.js | `dev`, `build`, `test` | 5173 |
| TypeScript | src/index.ts, tsconfig.json, package.json, lock, test | `run` → npm run start (tsx); `typecheck`; `test` | optional 3000/5173 only if configured |
| React + TypeScript | index.html, src/App.tsx, src/main.tsx, tsconfig.json, vite.config.ts, lock | `dev`, `build`, `typecheck`, `test` | 5173 |
| Jupyter Notebook | notebooks/welcome.ipynb, requirements.lock, README.md | managed `notebook` start, kernel actions via JupyterLab | 8888 |

Standard Node profile shared across first five; Python notebook profile separate. Default start creates runtime and restores files; JS/React/Node server launched explicitly by Run button, Jupyter server automatically after restore. No auto-execution of arbitrary user code during restore except documented Jupyter server startup (kernel not auto-run). Dependency install user action through npm/pip mirror; curated starter dependencies preinstalled in image where licensing and reproducibility permit, copied/linked safely into writable disposable cache, verify lock hash; otherwise `npm ci` on request. No opaque automatic install scripts at task boot. Project README explains how to install, run, test, ports and persistence exclusions.

## 2. Illustrative starter content (not shipped runnable projects)

JavaScript `src/main.js`:
```js
const root = document.querySelector('#app');
root.textContent = 'Hello from your private JavaScript sandbox';
```
Node `src/server.js`:
```js
import express from 'express';
const app = express();
app.get('/health', (_req, res) => res.json({status:'ok'}));
app.get('/', (_req, res) => res.json({message:'Hello sandbox'}));
app.listen(3000, '0.0.0.0');
```
React `src/App.jsx`:
```jsx
import { useState } from 'react';
export default function App() {
  const [count,setCount] = useState(0);
  return <button onClick={() => setCount(c => c + 1)}>Count: {count}</button>;
}
```
TypeScript `src/index.ts`:
```ts
function greet(name: string): string { return `Hello, ${name}`; }
console.log(greet('TypeScript'));
```
React + TS uses typed `useState<number>` and strict tsconfig. Vite binds `0.0.0.0` or localhost as compatible with agent proxy, fixed port, strict port, allowedHosts exact generated preview host (configured safely by trusted agent); don't set unrestricted allowedHosts in production. HMR client uses external wss host and HTTPS port 443, gateway forwards upgrade. Node API listens only sandbox network; no direct public port. `package.json` scripts explicit and versioned; lockfile generated after supported dependency versions chosen. Tests simple deterministic smoke. No real versions guessed or loose `latest` tags.

Notebook initial content conceptual: Markdown cell explaining persistence, Python code cell `import math; math.sqrt(144)` yields 12.0, optional pandas/matplotlib example only if locked dependencies included. No remote fetch needed for starter. `.ipynb` valid nbformat v4, no untrusted execution on open, outputs persisted as file content within 10MiB file cap. Large output can cause Save failure: clear outputs or reduce data; show safe error. Kernel memory/variables lost on stop. Python interpreter and ipykernel pinned, nonroot, notebook root `/workspace`, no arbitrary server extensions or kernelspec installation outside workspace; shell still permits code inside same sandbox. No GPU or external DB access at launch.

## 3. Jupyter integration sequence

1. Build Python image from approved supported base digest; install hashed lock of JupyterLab/Server/ipykernel/nbformat and minimal packages; create nonroot user; no secret in image. Agent bootstraps, restores `/workspace`, starts Jupyter Server on loopback:8888 with generated per-runtime token, no browser auto-open. Keep token auth and XSRF enabled; do not configure `allow_origin='*'`, global disabled auth or arbitrary trusted headers. Agent adds token only for internal upstream auth where supported. User code may obtain token within own task; no cross-tenant meaning.
2. Configure `root_dir=/workspace`, correct base URL `/`, expected Host/Origin based on route, trusted proxy configuration narrowly validated, fixed port. JupyterLab asset routes, contents API, kernel channels and terminals all proxy through owner preview. Gateway reserves `__platform` prefix. Kernel communication uses Jupyter existing WebSocket protocol, no custom browser kernel implementation [S07].
3. Implement `DurableContentsManager` subclass compatible with selected Jupyter Server version. Override Save/create/rename/delete/checkpoint operations to use local safe path helper and scoped commit protocol. Await durable manifest commit and exact file digest before returning success; return bounded 409/503 on conflict/unavailable. Avoid recursive save hooks; Jupyter checkpoint manager semantics must be explicitly mapped to durable revision or disabled with clear UI if unsupported; never fake success. Use pytest against real server and notebook UI. Periodic agent scanner handles terminal/Python file changes outside contents API.
4. Preserve XSRF by tested upstream cookie adaptation (LLD). Browser only receives allowlisted Jupyter-specific cookie names, scoped host/path, Secure/SameSite appropriate; XSRF cookie readable only on untrusted preview origin as Jupyter requires. Never forward platform preview auth cookie; do not share origin with control API. If upstream token auth skips XSRF by design, outer gateway still enforces preview-origin mutating requests and session, and verify Jupyter behavior; no broad bypass.
5. Test open, save, rename, run cell, interrupt, restart, kernel WebSocket reconnect, output retention, terminal, oversized notebook, task crash after ack, stop/resume, logout and stale generation. Browser must not be prompted for platform token or leak it into notebook URL. If adapter cannot meet exact save guarantee, block notebook GA until corrected.

## 4. Image lifecycle and resource control

Multi-stage OCI builds, minimal base, nonroot, reproducible pinned lock, signed SBOM, image scan. Writable `/workspace`, `/tmp`, package caches only; root read-only where verified compatible. Ensure native PTY/fs helper supported in image; no compilers unless required by approved starter use case. Limit processes/FDs, memory/cpu profile, disk and command output; runtime watchdog reports resource use but trusted control uses task provider data. Package registry bytes and CPU measured. Task never reused between owners. Stop requests final checkpoint, then provider stop; runtime memory and dependency caches intentionally lost. Release template and image independently but maintain tested compatibility matrix. Document dependency installation time and failures; security patch may require new digest and user restart.
