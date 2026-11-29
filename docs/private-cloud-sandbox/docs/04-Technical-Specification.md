# 04 — Full-stack technical specification and developer implementation guide

## 1. Approved stack baseline (proposed)

Use supported LTS releases and lock exact versions/digests at implementation kickoff; do not use `latest` tags or assume today's versions remain supported. This is a MERN-oriented architecture, not four services only. Use TypeScript strict across browser, API, workers and shared contracts. Python is required for Jupyter and the custom contents adapter; native helper may be Rust/Go if Node cannot safely implement nofollow filesystem traversal. Verify licenses (including Monaco, Jupyter, npm packages and managed services), compatibility matrix and patch cadence before committing lockfiles.

| Layer | Technology | Why / constraints |
|---|---|---|
| Browser | React + TypeScript + Vite, React Router | SPA; CDN static hosting; lazy modules |
| UI | accessible primitives (Radix or equivalent), CSS variables/Tailwind optional | tokens, keyboard and screen reader support; avoid dependency bloat |
| Code editor | Monaco Editor, language workers | JS/TS/JSON/CSS syntax and basic completion; sandboxed worker CSP, no full VS Code clone |
| Terminal | xterm.js, node-pty/audited helper | bidirectional terminal; sanitize links and clipboard |
| Data/state | TanStack Query + Zustand or React context | server state vs transient editor layout; no Redux requirement |
| API | Node.js active LTS, Express, Zod, pino | typed validation and structured logging; explicit middleware ordering |
| Database | MongoDB Atlas + official Node driver | transactions, CAS, indexes, private endpoint; avoid DocumentDB compatibility assumptions |
| Cache | ElastiCache Valkey/Redis compatible | distributed rate-limit, presence, route cache; never durable authority |
| Async | SQS standard + DLQ; EventBridge ECS task state events | retry and reconciliation; at-least-once |
| Execution | AWS ECS Fargate Linux, per sandbox task; Docker/OCI build only | hardware-isolated per task, no host privileges |
| Workspace | S3, KMS, streamed relay protocol | durable immutable files and revisions; no task cloud credentials |
| Notebook | Python supported minor, JupyterLab, Jupyter Server, ipykernel, nbformat | standard `.ipynb`, custom durable contents manager |
| Network | CloudFront, ALB, NLB/PrivateLink, Route 53, ACM, WAF | independent preview domain and execution network |
| Auth | Cognito user pool OIDC, hosted sign-in, PKCE, MFA | server-managed session, no local tokens; social login later |
| IaC | OpenTofu, AWS provider, Atlas provider, separate S3 remote state | reproducible reviewed infrastructure, locking and drift detection |
| CI/CD | GitHub Actions OIDC, ECR, ECS deploy, optional CodeDeploy blue/green | no static AWS keys; canary and rollback |
| Tests | Vitest, Testing Library, Playwright, Testcontainers, k6, Python pytest | no Cypress; concurrency and real-cloud security tests |
| Security | ESLint, Prettier, Husky, lint-staged, TruffleHog, Semgrep/CodeQL, Trivy, OSV/Dependabot, OWASP ZAP, Checkov/Conftest, Cosign/SBOM | SAST/SCA/DAST, secrets and IaC scanning, signed artifacts |
| Observability | OpenTelemetry SDK/Collector, CloudWatch, Prometheus/Grafana optional, Sentry scrubbed optional | RED metrics, traces, alarms, no user content |

Runtime versions are independent of platform Node version. Template manifest pins Node major/minor/image digest and npm lock, Python minor/image digest and requirements lock; patch updates publish new template version. Rebuild existing template compatible image only via explicit migration/rollout policy. Do not silently change user's dependency lockfiles.

## 2. Monorepo structure

```text
cloud-sandbox/
  apps/
    web/                     # React/Vite
    api/                     # Express control API
    worker/                  # outbox, lifecycle, cleanup, reconciler
    workspace-service/       # commits, export, restore, GC
    realtime-gateway/        # browser WS
    runtime-relay/           # tunnel multiplex and scope
    preview-gateway/         # HTTP/WS user apps
    registry-gateway/        # npm/pip mirror
  runtimes/
    agent/                   # Node or native supervisor; separate trust
    fs-helper/               # safe path handling
    node/Dockerfile
    notebook/Dockerfile
    notebook/contents_adapter/
  packages/
    contracts/               # OpenAPI-generated client, Zod, shared DTOs
    protocol/                # versioned messages and bounds
    domain/                  # pure state machine, quota, policies
    persistence/             # repositories and migrations (trusted only)
    observability/           # scrubbers, correlation IDs
    ui/                      # reusable design primitives
    config/                  # typed configuration
    test-utils/              # fixtures, fakes, builders
  templates/
    javascript/ node/ react/ typescript/ react-ts/ jupyter/
  infra/
    modules/{network,edge,ecs,data,identity,security,observability}/
    envs/{dev,staging,prod}/
    bootstrap/
  tests/{contract,integration,e2e,security,load,chaos}/
  docs/ runbooks/ adr/ scripts/ .github/workflows/
  pnpm-workspace.yaml  pnpm-lock.yaml  package.json  tsconfig.base.json
```

Use pnpm workspaces, optional Turborepo task graph, `packageManager` pinned and immutable install (`pnpm install --frozen-lockfile`). TS `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`; no blanket `any`. ESLint flat config and import boundaries; Prettier; Conventional Commits; CODEOWNERS on infra/security/contracts/runtime; protected main, required CI. Runtime package cannot import trusted persistence/SDK modules (lint architecture rule). No real secrets in examples or .env; commit `.env.example` only.

## 3. Frontend build sequence

1. Scaffold Vite + React TS; app shell, route error boundaries, responsive navigation, accessible design tokens (spacing, status semantic tokens, dark/light). Create UI story examples and Playwright baseline.
2. Implement `AuthProvider` querying `/v1/me` and CSRF endpoint; login/logout redirect; session-expiry modal; use same-origin credentials; mutation wrapper adds CSRF and Idempotency-Key. Never persist access token. Central request wrapper handles problem details, timeout (15s normal), `requestId`, cancellation and auth reset. GET retry only transient failures; mutation retry only same key and known safe operation.
3. Dashboard uses query key `['sandboxes', sessionEpoch, filters]`; cursor list, loading skeleton, search debounce 300ms, optimistic rename only with rollback on conflict. Use accessible state text; disable start at quota but server still enforces. Create dialog obtains immutable template ID/version and profile; one key per submit; track op to terminal state.
4. IDE layout: header, left tree, middle Monaco, right preview launcher/status, bottom terminal/task output. Use lazy Monaco and xterm bundles; resize via keyboard and pointer; remember layout only non-sensitive preferences. Monaco model URI `inmemory://workspace/{id}/{encodedPath}`, JS/TS workers local origin, TypeScript diagnostics without privileged server; no extension marketplace. Dispose models/workers when closing workspace. File tree virtualization for 5k entries.
5. File hooks: `useWorkspaceTree`, `useFile`, `useSaveQueue`; local hash computed using WebCrypto; server expects previous SHA. Debounce 750ms; explicit flush; one save in flight per file; keep version counter and compare returned hash to sent content; if user edits midflight queue newest buffer after success; on conflict show diff. Upload/download binary via bounded Blob and stream. Files outside current generation return conflict. Search via agent (bounded results), not download entire filesystem.
6. Realtime `useSandboxSocket`: mint ticket via authenticated POST; connect WSS same-origin; ticket sent as first frame (not URL), handshake origin and timeout; keep last sequence per stream, reconnect with fresh ticket and backoff, only replay safe reads; display gap on terminal. REST status refetch when socket lost. WS messages validated by discriminated union and max frame size.
7. Terminal component mounts xterm with fit addon, resize throttle, input chunking, ACKs; disable OSC52 and unsafe links, do not render raw output DOM. Command panel runs catalog command ID, displays exit status; cancellation control. Persist no terminal content across generations.
8. Preview: request route grant, open named blank tab synchronously on user gesture, post one-time ticket through generated form to exact host (remove form); validate response host pattern from trusted API; no `window.opener` communication, noreferrer/noopener where compatible; test popup-blocked fallback with user-initiated link/form. Jupyter open button uses same flow. Inline preview optional after cross-site cookie tests; no embedding untrusted HTML via `dangerouslySetInnerHTML`. `postMessage` only if explicit origin/source/shape validation, no source or credential exchange.
9. Settings: usage data, session revoke, delete account/export, incident link; visible errors and retry. Accessibility test keyboard, focus, reduced motion, 200% zoom and screen reader. Performance budget initial app JS ≤250KiB gzip (editor/notebook lazily loaded), LCP ≤2.5s target on representative network; measure not assume.

## 4. Backend implementation sequence

1. Scaffold Express server and config schema. Middleware ordering: request ID/trace → secure headers → trusted proxy configured exact ALB hops → body limit/content-type → public health → session → CSRF/origin for mutations → rate limiter → route schema → ownership/policy → handler → safe error middleware. Never trust client `X-Forwarded-*`; proxy configured for actual topology, not wildcard. Graceful shutdown stop accepting, drain requests up to deadline, close Mongo.
2. Mongo connection singleton per process, pool bounded (initial 20/process; validate Atlas capacity), timeouts e.g. selection 5s/operation 5s (long worker transactions separate), retry transaction transient labels. Index migrations before traffic. Explicit repository methods accept ownerId or internal service principal; no generic public `findById` shortcut. Use projection allowlist to avoid leaking task ARN/manifest keys.
3. Implement identity flow with maintained OIDC library: discovery allowlisted issuer, state/nonce/PKCE, callback code exchange, issuer/audience/signature/exp verification; session random 256-bit token hash; idle 30m/hard 12h proposed; rotate on login, privilege change. App account identity is `(iss,sub)`. Logout revokes session and derived grants transactionally; clear cookie; provider logout optional. Audit login failures without credentials. MFA and recovery via Cognito; admin roles separate IdP group and JIT access.
4. Catalog publish tool validates signed manifest, supported profile and commands, smoke-tests each version, stores immutable artifact; API lists only published versions, existing sandbox can retain retired version until forced security upgrade. Seed service validates path/size and copies trusted template blobs into project scope, writes initial revision atomically.
5. Implement pure domain state machine and quota functions first; property tests. Add repository transaction boundary for create/start/stop/delete, idempotency key hashed and payload canonical hash; response returns operation ID and safe state. Add list cursor signed HMAC containing owner/filters/sort key and expiry; no arbitrary regex; normalized prefix search with index, bounded query plan; page max 100.
6. Worker/outbox and fake runtime adapter; test duplicate events, crash after RunTask and after Mongo commit. Real AWS adapter uses SDK v3; exact task definition ARN/digest, allowed cell subnets/SG, no taskRoleArn, execution role restricted, `assignPublicIp=DISABLED`, count=1, enableExecuteCommand=false. Record intent and provider request hash; launch timeout and reconciliation per LLD. Use EventBridge event as hint, provider query authoritative.
7. Workspace service: implement canonical manifest parser, bounded stream, SHA validation, quota/staging leases, conditional S3 put, majority CAS and replay. Unit test path normalization and Unicode; native helper path tests; fuzz archive parsing and symlink race. Export asynchronous with revision pin, bounded ZIP writer and authenticated download.
8. Relay and realtime gateway: build transport state machine, per-frame schema, channel credits, heartbeat, per-runtime bootstrap and reconnect, close/revoke fanout. Trusted-to-trusted calls use mTLS or service identity signed requests with narrow audiences; no shared root token; runtime grants scope to generation and method. Gateway never trusts route hints from agent. Separate process/resource pools for browser WS and preview.
9. Preview gateway: implement launch exchange, authoritative route mapping, header sanitization, request-smuggling protection, upgrade/close handling, Jupyter cookie adapter. Use maintained HTTP proxy primitives; do not hand-roll HTTP parsing. Validate request/response limits, binary streaming, HMR and notebook kernel channels. Test malicious HTML, service workers, cookie leaks, logout/stop and port probing.
10. Admin/support: internal separate auth and RBAC; only metadata/operation status; emergency stop and revoke with reason/ticket, two-person approval for source access if ever implemented (not in v1). Audit all administrative actions; no production DB shell for normal support.

## 5. Local development and config

Local Docker Compose may run Mongo replica set, Valkey, fake S3/SQS (LocalStack or equivalent), mock OIDC and fake runtime adapter. **Do not allow arbitrary untrusted users on local Docker mode**; only trusted developers, never deploy this adapter. Integration tests use replica-set Mongo so transactions behave correctly. AWS staging required for isolation and networking proof.

```bash
corepack enable                  # if available with selected supported Node toolchain
pnpm install --frozen-lockfile
cp .env.example .env.local       # fill local-only values
pnpm infra:local:up              # planned script, implement in bootstrap phase
pnpm db:migrate
pnpm templates:seed
pnpm dev
pnpm lint && pnpm typecheck && pnpm test
pnpm test:integration
pnpm test:e2e
```
Commands are proposed scripts to implement, not runnable from this documentation package. Tooling versions in `.tool-versions` or equivalent. CI uses same scripts.

| Config key | Consumer | Rule |
|---|---|---|
| `APP_ORIGIN`, `PREVIEW_BASE_DOMAIN` | edge/API/gateway | HTTPS; different registrable domains; fail boot on misconfig |
| `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_REDIRECT_URI` | API | validated allowlist; secret from Secrets Manager if confidential client |
| `MONGO_URI`, `REDIS_URL` | trusted services only | TLS/private endpoint; rotate; never runtime |
| `WORKSPACE_BUCKET`, `TEMPLATE_BUCKET`, `EXPORT_BUCKET`, `KMS_KEY_ARN` | workspace/seed | IAM scoped per service; no static credentials |
| `QUEUE_URL`, `DLQ_URL`, `CELL_ID`, `RUNTIME_CLUSTER_ARN` | worker | allowlisted cell; cross-account AssumeRole |
| `RUNTIME_TASK_DEF_NODE`, `RUNTIME_TASK_DEF_NOTEBOOK` | worker | exact revision/digest approved release |
| `RELAY_WSS_URL`, `BOOTSTRAP_NONCE`, `SANDBOX_ID`, `GENERATION` | runtime | per-launch scoped bootstrap only; no AWS keys; never log env |
| `MAX_ACTIVE`, `MAX_PROJECTS`, `MAX_TASK_SECONDS`, `IDLE_SECONDS` | quota | policy version persisted; dynamic config audited |
| `OTEL_EXPORTER_OTLP_ENDPOINT`, `LOG_LEVEL` | trusted services | scrub request content, no secrets or source |

Fail fast on missing config, health endpoint dependency policy: `/health/live` process event loop, `/health/ready` necessary dependency reachability and migrations; avoid full dependency calls per ALB probe, cache short readiness result. Runtime readiness via relay restore + provider, not public health.

## 6. Code standards and service contracts

Use explicit timeouts on every network call and cancellation on client abort; circuit breakers and bounded queues, no infinite retry. Correlation IDs generated at edge and carried through operation, queue, relay and audit; redact Authorization, Cookie, ticket, bootstrap, path contents and user payload. Metrics labels low cardinality (region/cell/template/status), not owner/sandbox IDs. Structured logs level policy; source/output only displayed to owner and ephemeral buffers. API compatibility: additive fields, versioned `/v1`, deprecation with measured usage; realtime negotiated `protocolVersion=1`; support N and N-1 during rolling deploy; breaking changes require separate endpoint and migration. Database expand/contract. Feature flags server-side, kill switches create/start/preview/registry per cell; cannot relax security gates via flag.

## 7. Implementation definition of done

Every feature includes PRD ID, domain invariants, schema/contract update, happy/error/concurrency tests, threat-model delta, telemetry, rollback, accessibility as applicable, documentation and reviewed code. No merge of unscanned OCI image or infra plan. A feature marked complete must be demonstrable in staging and have an owner and runbook. Production readiness is an evidence checklist in doc 07, not a code-quality adjective.
