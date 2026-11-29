# 01 — Product requirements document (PRD)

## 1. Product definition

Working name: **Cloud Sandbox** (placeholder; no branding assumption). Provide a browser-based private development workspace for individual developers, learners and interview/practice users. A signed-in person creates a project from a curated template and edits, executes, previews and persists it without configuring a local environment. Unlike a browser-only playground, backend programs and Python notebooks execute remotely. The product is inspired by the template-first experience of CodeSandbox, not feature parity or reverse engineering.

### Problem and outcome

Local setup consumes time, differs across devices and complicates reproduction. A cloud workspace gives a consistent runtime, a resumable source tree and a secure place to experiment. Success means a new user gets working code quickly, can leave and return without losing acknowledged source, and cannot see another user's work. Developers should understand exactly what is persisted, what is billed and what is permitted.

### Personas and jobs

| Persona | Job | Success signal |
|---|---|---|
| Frontend engineer | Test JavaScript/TS/React UI or reproduce issue | Live preview and diagnostics without local install |
| Backend engineer | Prototype a Node.js HTTP API or script | Terminal, logs, private HTTP endpoint |
| Learner | Experiment with language and dependencies | Curated runnable starter, useful errors |
| Data practitioner | Execute Python cells, retain outputs | Notebook UI, interrupt/restart, persisted `.ipynb` |
| Operator | Keep service safe, available and affordable | Bounded resource use, actionable alerts, audited actions |

## 2. Scope and requirements

P0 is production launch, not a throwaway MVP. Security, recovery, accessibility and operational controls are P0. Each ID is stable and mapped to verification in document 13.

| ID | Priority | Requirement and acceptance |
|---|---|---|
| R-01 | P0 | OIDC sign-up/sign-in, verified email per identity provider policy, sign-out and session revocation. Unauthenticated users cannot list, create, inspect or execute sandboxes. |
| R-02 | P0 | Dashboard lists only owned projects, paginated and sorted by last update; search by normalized name, filter by template/status. Empty/loading/error states and retry. |
| R-03 | P0 | Catalog exposes JavaScript, Node.js, React, TypeScript and Jupyter Notebook starters; React + TS is an additional variant. Each card has language, resources, expected startup, capabilities and description. |
| R-04 | P0 | Create from immutable template version, validated display name (1–80 chars), default private, unique ID; repeated submit with same idempotency key creates one sandbox. Seed durable workspace before start. |
| R-05 | P0 | Start, stop, resume, retry and delete. State and progress are visible; failed operations explain recovery; concurrent starts cannot provision two active runtimes. |
| R-06 | P0 | Browser IDE: file tree, tabs, syntax highlighting, search within project, create, edit, rename and delete files, autosave and explicit save. Display pending/committed/conflict states; binary download/upload with size bounds. |
| R-07 | P0 | JavaScript and TypeScript run via explicit script command; React/Vite live preview; Node.js script and Express example API. A task panel reports command exit and stdout/stderr without executing code in the app browser. |
| R-08 | P0 | Interactive shell and terminal resize, keyboard shortcuts, reconnect with explicit gap indicator; output is bounded, escaped and never rendered as HTML. Shell starts non-root inside sandbox. |
| R-09 | P0 | Private preview for allowed ports, authenticated owner only. HTTP and WebSocket supported; no anonymous or public route; stop/logout/revoke expires access. New tab is reliable default; iframe is best-effort. |
| R-10 | P0 | JupyterLab in isolated preview origin; create/open `.ipynb`, run cell/all, interrupt/restart kernel, save outputs, download notebook. Python kernel only initially. No host credentials or GPU. |
| R-11 | P0 | npm/pip installation through bounded, audited package egress. Install failures are understandable. Lockfiles retained; dependency caches disposable; no private registry secrets at launch. |
| R-12 | P0 | IDE committed saves survive task crash/restart. Explicit notebook Save and clean Stop commit workspace or report failure. Periodic terminal checkpoints with freshness indicator; no false claim of saved state. |
| R-13 | P0 | Export source archive from selected committed revision; includes hidden project configuration and notebooks except excluded/generated dirs. Download requires owner auth; zip size cap, filename sanitization. |
| R-14 | P0 | Owner can rename project and delete it with confirmation. Delete revokes access immediately, stops runtime, asynchronously removes active objects and records completion; backup expiration disclosed. |
| R-15 | P0 | Quotas: stored project count, active slots, compute minutes, file/storage limits, process/output/connection limits. Warn at 80%; reject new allocations at hard cap; show usage and reset. |
| R-16 | P0 | Stop idle compute (15 min inactivity) and enforce max 4 h runtime / budget limits. Warn 2 min before idle stop, allow continue only within quota; no keepalive from background heartbeat. |
| R-17 | P0 | Privacy, tenant isolation, audit events, abuse reporting, account deletion, accessible UI, support diagnostics without collecting source by default. |
| R-18 | P0 | Production SLOs, backups, restoration, safe rollbacks, security gates and clear incident messaging. |
| R-19 | P1 | User-defined templates, GitHub import/export with scoped OAuth, version history and restore UI, additional runtimes, richer LSP. |
| R-20 | P2 | Teams, collaboration, public sharing, secrets vault, paid tiers, snapshots/hibernation, GPU/ML, custom images, unrestricted egress only after separate threat-model review. |

## 3. Product journeys

### A. First run
1. User visits landing page and selects sign in; redirect to hosted identity provider. On return app sets session and loads dashboard. Return URL must be validated same-origin.
2. Click **Create sandbox**, choose starter card; template version is resolved and displayed; enter display name. Show compute size/limits before submission. Default name e.g. `my-react-app`; no public/private toggle because v1 is private only.
3. Submit button disables until response. Backend returns operation ID and CREATING; UI polls or receives status. Failure displays retry without duplicate creation. On STOPPED, UI explicitly requests start if create-and-open selected.
4. STARTING progress states: allocation, task launch, restoring files, runtime connected. On RUNNING open editor; for Jupyter show Open notebook. If startup exceeds target, show progress and Cancel via stop. Never call a runtime ready until bootstrap and restore complete.
5. User edits and runs; autosave debounced 750 ms, explicit save Ctrl/Cmd+S. Show local dirty → saving → saved with revision or conflict/error. Private preview launch is owner-scoped and tied to generation.
6. Stop via toolbar; show checkpointing, then STOPPED. If timeout occurs show last saved revision/time and whether unsaved terminal work may be lost. Resume launches clean task, restores source, and may require dependency reinstall; no old PID/kernel memory.

### B. Notebook
Create Jupyter starter, launch JupyterLab in separate tab. Open `notebooks/welcome.ipynb`. Run cell, output appears inline, interrupt runaway computation, restart kernel without deleting notebook. Built-in Save is intercepted by custom Jupyter contents manager: durable commit must succeed before successful response. Checkpoint UI explains notebook files vs execution memory. A notebook loaded from untrusted input does not automatically execute; HTML output remains on sandbox origin. Closing browser does not imply stopping compute instantly.

### C. Loss and recovery
Browser disconnect: retain local unsaved edits in memory; reconnect, fetch authoritative revision and prompt on conflicts. Do not silently overwrite newer file. Browser crash can lose unacknowledged local changes; disclose, and optionally add opt-in IndexedDB drafts after privacy review (not v1). Task crash: running state becomes ERROR/STOPPED after confirmed termination, restore last committed revision. User can retry start. If storage unavailable, prevent new saves/clean stop acknowledgement; never present unsaved content as saved.

### D. Privacy and deletion
Deleting a project requires confirmation of name or explicit destructive action. Immediately revoke tickets/sessions, hide from dashboard, disable writes; stop task; delete objects/version copies under documented retention policy. Show pending vs complete in operation status. Account deletion follows identity verification and enumerates all owned projects; revoke sessions; remove profile after workflows finish, retain minimal legally required security records per approved policy. Offer export before deletion; legal hold exceptions documented by privacy counsel.

## 4. UX information architecture

| Route | Layout and states |
|---|---|
| `/` | Public product information, login CTA |
| `/sandboxes` | Toolbar/search/filter, private project cards or table, usage panel, create, empty/error states |
| `/sandboxes/new` | Accessible template grid; name and selected resource profile; create button |
| `/sandboxes/:id` | Header status and Stop/Start, resizable explorer/editor/preview, terminal/logs, runtime badges, last checkpoint |
| `/settings` | Profile, usage/quota, sessions, export/delete account, privacy links |
| `/support` | Incident/status links, report issue with correlation ID, opt-in diagnostic fields |
| Preview origin | Owner launch exchange, target app or JupyterLab; no platform account/settings UI |

Desktop first; tablet read/edit where feasible; mobile dashboard, lifecycle, export and basic editor, with limitations documented. Keyboard navigation, focus management for dialogs, labels and status live regions, reduced motion, non-color-only state. Target WCAG 2.2 AA, audited by keyboard/screen reader; third-party editor/notebook limitations tracked with alternatives. Confirm destructive actions; never require a mouse to stop compute.

## 5. Business rules and proposed limits

Launch is invite-only beta progressing to authenticated general availability after abuse tests. No payments assumed. Limits configurable server-side, not bypassable from client.

| Rule | Initial default |
|---|---|
| Stored projects per account | 20 (including creating/deleting until appropriate reconciliation) |
| Concurrent active runtimes | 2 (STARTING/RUNNING/STOPPING or unresolved tasks) |
| Account compute allowance | 240 task-minutes per UTC day, regardless of size; track vCPU-seconds separately for cost. Reserve budget atomically and enforce watchdog. |
| Runtime wall-clock cap | 4 hours from launch, may be shorter due quota |
| Idle | 15 minutes; warning at 13; authenticated meaningful actions only, not heartbeat |
| Project persistent logical data | 250 MiB, 5,000 entries incl directories; file ≤ 10 MiB |
| Runtime sizes | JS/Node/React/TS 1 vCPU/2 GiB; Jupyter 2 vCPU/4 GiB; 20 GiB ephemeral disk each incl images |
| Allowed preview ports | 3000, 5173, 8888; max 3 active routes; notebook only 8888 |
| Terminal | 2 sessions, 64 KiB frame, 1 MiB replay ring/session, 64 KiB/s output sustained |
| Exports | 1 concurrent per owner; 250 MiB uncompressed logical cap; download ticket 60 s |
| Retention | Active current + last 10 revisions and revisions within 24 h subject to bounded physical storage; backup expiry ≤35 days proposed, legal review |

No guarantee of arbitrary framework/native build compatibility. Package installs allowed from curated registries with no general Internet access; explain unsupported Git dependencies, arbitrary network APIs, SSH, Docker-in-Docker, privileged workloads and public servers. User source may include copyrighted/secret material; privacy docs and acceptable-use rules required. No analytics capture source, terminal content, notebook output or preview bodies by default.

## 6. Metrics and launch gates

| Measure | Target / measurement |
|---|---|
| Activation | ≥80% of successful sign-ins who create a sandbox reach RUNNING and first meaningful run within 5 minutes (cohort; beta target) |
| Availability | 99.9% monthly control API valid-request availability; separate runtime/preview SLI |
| Startup | p95 create-to-seeded ≤10s; admitted start-to-ready ≤60s JS/Node/React/TS, ≤90s notebook; provider scarcity separately reported, not excluded from end-to-end |
| Save | p95 acknowledged 64 KiB file ≤1s in-region; 100% acknowledged save durability within region under specified single-task failure tests |
| Preview | p95 gateway overhead ≤100ms excluding user application work; 99.5% gateway availability for healthy active runtime |
| Recovery | in-region task loss restores last committed source; regional disaster target RPO ≤1h, RTO ≤4h (validated drills) |
| Security | Zero known critical/high exploitable vulnerabilities or unresolved isolation failures at launch; any cross-tenant disclosure is SEV0 |
| Cost | Track task-minutes, vCPU-sec, memory GB-sec, storage bytes and network per account; approved budget before scale |

Measure startup from API accepted to ready (includes image pulls); separate queue/restore/health spans. Track saves by request IDs without content. User-caused nonzero program exits not platform errors; distinguish them from execution infrastructure failures. No production commitments before evidence.

## 7. Open product decisions

Confirm expected geography/data residency, identity provider policies, pricing/free quota, support SLA, retention/legal obligations, whether Git import is launch-critical, whether persistent dependency caches are worth security/cost tradeoffs and required accessibility across JupyterLab. Default deployment region Mumbai only if AWS service/quotas and privacy policy approved. These decisions are not prerequisites to designing the baseline; they are explicit release sign-offs.
