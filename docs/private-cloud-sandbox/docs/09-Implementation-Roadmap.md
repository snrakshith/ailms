# 09 — Implementation roadmap and delivery backlog

## 1. Execution method

Order by dependencies, not by UI screens alone. P0 is release-critical; P1/P2 only after safe production baseline. Estimates intentionally omitted until team size, skill and benchmarks known. Each story requires code, tests, telemetry, threat review, documentation and demo. Workstreams can run in parallel after interface freeze. Track owner, status (initially NOT STARTED), dependencies, evidence and risk in issue tracker. Do not expose real user code until isolation gate passes.

| Phase | Deliverable | Exit gate |
|---|---|---|
| 0 | Architecture spikes and decision freeze | Fargate isolation/network, preview/Jupyter, Atlas/commit feasibility validated |
| 1 | Repo, CI, IaC foundation, identity | repeatable dev/staging, auth and security baseline |
| 2 | Catalog, metadata, lifecycle and quota | fake provider and real cloud launch/stop, invariant tests |
| 3 | Workspace persistence and IDE | durable saves, conflict/restore/export, path security |
| 4 | Terminal, runtime execution, preview and notebooks | all templates end-to-end, browser and containment tests |
| 5 | Operational maturity, scale and release | security review, load/DR, cost, evidence gate |
| 6 | P1/P2 extensions | separate PRDs and threat review |

## 2. P0 backlog (breakable engineering tasks)

Each row is a work package; split further into PR-sized issues as needed. IDs stable for tracking.

### Architecture and spikes

- [ ] ARC-01 — Confirm product scope/limits and residency.
- [ ] ARC-02 — Spike Fargate launch/stop and task boundary.
- [ ] ARC-03 — Prove no task IAM credentials or peer network access.
- [ ] ARC-04 — Spike isolated VPC ECR image pull and PrivateLink.
- [ ] ARC-05 — Benchmark startup for Node and notebook images.
- [ ] ARC-06 — Prototype immutable S3 commit and Mongo CAS.
- [ ] ARC-07 — Prototype preview ticket and cross-site browser behavior.
- [ ] ARC-08 — Prototype Jupyter contents adapter and XSRF/WS.
- [ ] ARC-09 — Validate Atlas private endpoint and PITR.
- [ ] ARC-10 — Approve threat model, ADRs and capacity targets.

### Developer platform

- [ ] DEV-01 — Scaffold pnpm TypeScript monorepo.
- [ ] DEV-02 — Configure strict TS and module boundaries.
- [ ] DEV-03 — Configure ESLint/Prettier and shared config.
- [ ] DEV-04 — Set up Husky lint-staged precommit.
- [ ] DEV-05 — Set up pre-push Vitest/typecheck/TruffleHog.
- [ ] DEV-06 — Implement PR GitHub Actions and branch protections.
- [ ] DEV-07 — Add SAST/SCA/secrets/IaC scanners.
- [ ] DEV-08 — Add OCI build/sign/SBOM pipeline.
- [ ] DEV-09 — Configure local replica-set Mongo/cache/fakes.
- [ ] DEV-10 — Add contract lint and generated client CI.
- [ ] DEV-11 — Create test fixtures and architecture lint.
- [ ] DEV-12 — Write onboarding and contribution docs.

### Cloud foundation

- [ ] INF-01 — Create AWS accounts and SSO roles.
- [ ] INF-02 — Bootstrap encrypted OpenTofu state and lock.
- [ ] INF-03 — Create control VPC/subnets/routes/SGs.
- [ ] INF-04 — Create execution VPC and isolated task subnets.
- [ ] INF-05 — Configure ECR/S3 endpoint policies.
- [ ] INF-06 — Configure PrivateLink relay endpoint service.
- [ ] INF-07 — Configure registry endpoint service and egress.
- [ ] INF-08 — Configure DNS firewall and flow logs.
- [ ] INF-09 — Provision KMS and S3 buckets/replication.
- [ ] INF-10 — Provision Atlas and private connectivity.
- [ ] INF-11 — Provision Valkey and auth/TLS.
- [ ] INF-12 — Provision SQS/DLQ/EventBridge.
- [ ] INF-13 — Configure Cognito pool and callbacks.
- [ ] INF-14 — Configure domains/ACM/CloudFront/ALB/WAF.
- [ ] INF-15 — Create ECS clusters and trusted service roles.
- [ ] INF-16 — Create no-task-role runtime task definitions.
- [ ] INF-17 — Implement cross-account launcher IAM.
- [ ] INF-18 — Configure budget/quota and drift alarms.

### Identity and API

- [ ] API-01 — Create Express middleware and problem details.
- [ ] API-02 — Implement OIDC PKCE callback/session store.
- [ ] API-03 — Implement CSRF/origin/rate limiting.
- [ ] API-04 — Implement revoke and logout grant invalidation.
- [ ] API-05 — Implement owner authorization repository guard.
- [ ] API-06 — Implement schema validation and migrations.
- [ ] API-07 — Implement catalog list and immutable version resolver.
- [ ] API-08 — Implement dashboard list/search/cursor.
- [ ] API-09 — Implement create/rename/get/delete submission.
- [ ] API-10 — Implement idempotency storage and replay.
- [ ] API-11 — Implement operation status API.
- [ ] API-12 — Implement quota read/reset display.
- [ ] API-13 — Implement account deletion workflow.
- [ ] API-14 — Add audit event service and redaction tests.

### Lifecycle and quota

- [ ] LIF-01 — Implement pure lifecycle state machine.
- [ ] LIF-02 — Implement state machine property tests.
- [ ] LIF-03 — Implement owner quota counter transactions.
- [ ] LIF-04 — Implement daily budget reservation/settlement.
- [ ] LIF-05 — Implement outbox publisher and leases.
- [ ] LIF-06 — Implement SQS worker dedupe/lease epochs.
- [ ] LIF-07 — Implement fake provider adapter.
- [ ] LIF-08 — Implement ECS adapter with approved profiles.
- [ ] LIF-09 — Implement durable launch intent and clientToken.
- [ ] LIF-10 — Implement bootstrap nonce redemption.
- [ ] LIF-11 — Implement task readiness gate.
- [ ] LIF-12 — Implement stop/cancel and timeout flow.
- [ ] LIF-13 — Implement idle/activity/deadline watchdog.
- [ ] LIF-14 — Implement ECS event consumer.
- [ ] LIF-15 — Implement full reconciler and orphan quarantine.
- [ ] LIF-16 — Implement DLQ repair and replay tooling.
- [ ] LIF-17 — Test lost RunTask responses and duplicate events.
- [ ] LIF-18 — Test start/stop/delete concurrency and quota races.

### Workspace

- [ ] WSP-01 — Implement manifest schema/canonical hash.
- [ ] WSP-02 — Implement safe path normalization and native FD helper.
- [ ] WSP-03 — Implement template seed immutable revision.
- [ ] WSP-04 — Implement stage leases and streaming blob validation.
- [ ] WSP-05 — Implement conditional S3 put and manifest write.
- [ ] WSP-06 — Implement head CAS and commit replay.
- [ ] WSP-07 — Implement explicit save exact-hash acknowledgement.
- [ ] WSP-08 — Implement periodic terminal checkpoint.
- [ ] WSP-09 — Implement final checkpoint and forced stop outcome.
- [ ] WSP-10 — Implement restore hash checks.
- [ ] WSP-11 — Implement per-project physical/logical quota.
- [ ] WSP-12 — Implement retention and lease-aware GC.
- [ ] WSP-13 — Implement export revision pin/ZIP stream.
- [ ] WSP-14 — Implement authenticated export download and expiry.
- [ ] WSP-15 — Implement delete purge all object versions.
- [ ] WSP-16 — Implement deletion ledger and restore fence.
- [ ] WSP-17 — Fuzz paths/symlinks/archive limits.
- [ ] WSP-18 — Fault-inject every commit boundary.

### Web application

- [ ] WEB-01 — Create responsive shell/theme/accessibility primitives.
- [ ] WEB-02 — Build sign-in/session/CSRF client.
- [ ] WEB-03 — Build dashboard and empty/error states.
- [ ] WEB-04 — Build catalog and create wizard.
- [ ] WEB-05 — Build lifecycle toolbar and status polling.
- [ ] WEB-06 — Build usage/quota and idle warning UI.
- [ ] WEB-07 — Build file tree and virtualized explorer.
- [ ] WEB-08 — Integrate Monaco and model lifecycle.
- [ ] WEB-09 — Build tabs and dirty buffer state.
- [ ] WEB-10 — Implement save queue/debounce/conflict diff.
- [ ] WEB-11 — Build file CRUD/upload/download/search.
- [ ] WEB-12 — Build terminal panel with xterm.
- [ ] WEB-13 — Build command panel and cancellation.
- [ ] WEB-14 — Implement realtime hook and reconnect.
- [ ] WEB-15 — Build private preview launcher and fallback.
- [ ] WEB-16 — Build notebook launch and save-status indicators.
- [ ] WEB-17 — Build settings/delete/export flows.
- [ ] WEB-18 — Add keyboard and screen reader checks.
- [ ] WEB-19 — Add Playwright browser matrix.

### Runtime and gateways

- [ ] RUN-01 — Build hardened Node runtime image.
- [ ] RUN-02 — Build hardened Python/Jupyter image.
- [ ] RUN-03 — Implement agent supervisor and command allowlist.
- [ ] RUN-04 — Implement scoped relay registration/renewal.
- [ ] RUN-05 — Implement bounded multiplex streams and credits.
- [ ] RUN-06 — Implement PTY input/resize/output/replay.
- [ ] RUN-07 — Implement process cancellation and resource guards.
- [ ] RUN-08 — Implement browser WS ticket/authorization.
- [ ] RUN-09 — Implement route re-registration and revocation.
- [ ] RUN-10 — Implement preview route and one-time launch exchange.
- [ ] RUN-11 — Implement HTTP proxy header/path validation.
- [ ] RUN-12 — Implement WS/HMR forwarding and revocation.
- [ ] RUN-13 — Implement preview origin/service worker controls.
- [ ] RUN-14 — Implement curated npm/pip registry gateway.
- [ ] RUN-15 — Implement Jupyter token/cookie/XSRF adapter.
- [ ] RUN-16 — Implement durable Jupyter contents manager.
- [ ] RUN-17 — Implement notebook kernel and explicit save tests.
- [ ] RUN-18 — Build six templates with lockfiles.
- [ ] RUN-19 — Sign and publish immutable catalog versions.
- [ ] RUN-20 — Test malicious runtime/preview/agent payloads.

### Production acceptance

- [ ] REL-01 — Implement OTel scrubbed traces and metrics.
- [ ] REL-02 — Build SLO and quota/cost dashboards.
- [ ] REL-03 — Configure alert routing and on-call contacts.
- [ ] REL-04 — Implement kill switches and audit.
- [ ] REL-05 — Implement backup watermark and replication checks.
- [ ] REL-06 — Run restore and region fencing drill.
- [ ] REL-07 — Run 300-runtime load and soak tests.
- [ ] REL-08 — Run chaos tests for all dependencies.
- [ ] REL-09 — Run authenticated DAST and preview abuse tests.
- [ ] REL-10 — Commission independent isolation penetration test.
- [ ] REL-11 — Remediate security findings and rerun.
- [ ] REL-12 — Verify retention and account deletion policy.
- [ ] REL-13 — Verify accessibility and browser compatibility.
- [ ] REL-14 — Validate cost/metering and budget caps.
- [ ] REL-15 — Implement canary release and rollback.
- [ ] REL-16 — Run staging smoke for all templates.
- [ ] REL-17 — Review production evidence and release approvals.
- [ ] REL-18 — Launch invite-only beta and monitor SLOs.
- [ ] REL-19 — Review beta metrics, abuse and costs before GA.

**Total P0 work packages: 148.** All initially not started.

## 3. P1/P2 backlog and dependencies

| ID | Priority | Feature | Prerequisite |
|---|---|---|---|
| EXT-01 | P1 | GitHub import/export | Scoped OAuth, credential broker and egress policy |
| EXT-02 | P1 | User template publishing | Artifact validation and moderation |
| EXT-03 | P1 | Revision history UI | Retention/physical quota model |
| EXT-04 | P1 | Additional language runtimes | Isolation/size/image smoke tests |
| EXT-05 | P1 | LSP and richer debugging | Resource budgets and protocol review |
| EXT-06 | P2 | Teams and collaboration | ACL model, concurrency and tenant threat review |
| EXT-07 | P2 | Public sharing | Public abuse, content policy, separate preview auth |
| EXT-08 | P2 | Secrets/private registries | Secret broker, user-code access semantics |
| EXT-09 | P2 | Paid plans | Metering, payment compliance and billing lifecycle |
| EXT-10 | P2 | VM hibernation/GPU/custom image | New runtime isolation and capacity design |

## 4. Critical path

ARC → INF/DEV → API + LIF → WSP + RUN → WEB integration → REL. Build UI against fake contracts in parallel; no real untrusted runtime before ARC security proof. Freeze API and protocol v1 before gateway implementation; change via ADR and migration. Delivery risks: startup latency/cost, Jupyter adapter compatibility, relay complexity and immutable workspace GC. Address these first via spikes, not late integration.
