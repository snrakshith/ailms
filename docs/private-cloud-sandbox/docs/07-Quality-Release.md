# 07 — Testing, CI/CD and production acceptance

## 1. Testing pyramid and environments

Unit Vitest for domain, validation, UI hooks and utility code; pytest for notebook adapter; integration Testcontainers with Mongo replica set and local fake AWS adapters; contract tests against OpenAPI and protocol schemas; real AWS staging for provider semantics, PrivateLink, Fargate isolation and failover; Playwright Chromium/Firefox/WebKit for owner workflows; k6 for API/WS/preview load, chaos and security exercises. Local mocks cannot establish hard isolation. Test accounts and synthetic sources only. Target ≥85% branch coverage in critical domain modules and ≥80% line coverage overall initially; coverage is not a substitute for invariant tests.

| Test ID | Level | Scenario and expected result |
|---|---|---|
| T01 | E2E/security | Sign-in/OIDC/CSRF/logout; expired session and revoked WS/preview rejected |
| T02 | integration | 2 owners list/get/rename/delete/operation/export; no cross-owner access; uniform 404 |
| T03 | E2E | All six template variants render catalog and start with correct file/command/port |
| T04 | integration/chaos | Duplicate create/start and concurrent starts; one sandbox and one provider launch intent; replay returns same op |
| T05 | integration/chaos | Stop during start; delete during start/stop; stale ready cannot resurrect; slot released after proof |
| T06 | E2E | Tree CRUD, rename, search, binary upload/download, autosave and conflicts; revision/hash correct |
| T07 | E2E | JS/TS/Node commands and React HMR preview; command exit and cancellation correct |
| T08 | E2E/load | PTY resize/input/reconnect, bounded replay gap, malicious ANSI/clipboard blocked |
| T09 | security/E2E | Preview launch ticket one use, exact host/gen/port, owner only, cookies stripped, stop/logout revokes |
| T10 | E2E | Notebook run cell/all, interrupt/restart, explicit save commit, reopen retained outputs; no auto-execution |
| T11 | security/cloud | npm/pip proxy install works; arbitrary URL/IP, DNS tunnel, peer task, metadata credentials, DB access denied |
| T12 | chaos | Crash before/after blob, manifest, Mongo commit, ack; acknowledged revision recoverable; stale CAS fails |
| T13 | E2E | Export stopped/running committed revision, correct ZIP contents, ownership and expiry |
| T14 | integration | Delete fences reads/writes, stops task, purges active versions, audit and backup retention |
| T15 | property/load | Concurrent quotas across sessions/UTC rollover, budget reservation, no negative counters; hard cap |
| T16 | cloud/chaos | Idle warning/stop, heartbeat not activity, 4h cap, AWS delayed stop and settlement |
| T17 | security/accessibility | XSS/path traversal, malformed frames, security headers, account deletion, keyboard/screen reader |
| T18 | chaos/DR | Mongo/Redis/S3/SQS outage, gateway task death, AZ loss simulation, region restore, rollback |
| T19 | cloud security | Inspect task role absence, no public ENI, no host mount/privilege, attempt cross-tenant access; independent review |
| T20 | load/soak | 300 concurrent runtime peak, start burst, 600 WS, preview and save p95, memory/queue/cost bounded |
| T21 | contract | Generated client schema compatibility; malformed inputs; N/N-1 realtime compatibility |
| T22 | security | Supply chain signature/scan failures block release; no secrets in logs; dependency review |
| T23 | cloud | Lost RunTask response, duplicate ECS events, orphan cleanup, DLQ redrive, rate throttling |
| T24 | security/fuzz | ZIP/path symlink races, unicode collision, decompression/manifest limits, malformed proxy HTTP and WS |
| T25 | browser | Preview top-level cookie on Chrome/Firefox/Safari; third-party iframe optional, open-tab fallback; Jupyter XSRF |
| T26 | operations | On-call pages, runbook drills, budget alerts, kill switch, restore deletion ledger |

### Critical invariant test example
```ts
// Vitest pseudocode; adapter and fixture functions to implement
it('does not acknowledge stale runtime commit after restart', async () => {
  const s = await seedAndStart();
  const g1 = s.generation;
  await stopAndConfirm(s.id);
  const g2 = (await startAndReady(s.id)).generation;
  expect(g2).toBeGreaterThan(g1);
  await expect(commitFrom(g1, s.id)).rejects.toMatchObject({code:'STALE_GENERATION'});
  expect((await getHead(s.id)).revision).toBe(s.headRevision);
});
```
Property-based tests generate sequences create/start/stop/ready/crash/delete/commit/retry; assert LLD I1–I8 after each action. Inject process death at every saga boundary. Race tests use barriers not sleep. Test database transaction retry labels, commit-unknown, lease fencing, outbox send-before-mark, AWS RunTask response loss and token window. Use fixture manifests with random binary, large notebook, Unicode, symlink and terminal races. Do not run destructive cloud tests against production.

## 2. CI/CD pipeline

| Stage | Required checks | Failure behavior |
|---|---|---|
| Local pre-commit | lint-staged ESLint, Prettier, staged secret scan | reject commit; CI still mandatory |
| Local pre-push | typecheck, Vitest fast suite, TruffleHog diff | reject push |
| PR CI | frozen lock, lint, typecheck, unit, integration, contract lint/generate diff, SAST/SCA/secrets, IaC validate/policy, review | block merge |
| Build | multi-stage reproducible image, minimal non-root base, SBOM, Trivy scan, Cosign sign/provenance, immutable ECR digest | block publish |
| Dev | migrate, deploy, smoke all templates | rollback or halt |
| Staging | full Playwright, real AWS tests, authenticated DAST, load/chaos, restore drill schedule | block promotion |
| Prod approval | release manifest, security evidence, cost/quotas, operations sign-off, reviewed IaC plan | no auto approval |
| Canary | 5/25/100 traffic if configured; error/save/preview/queue alarms, runtime start canary | auto halt, approved rollback |
| Postdeploy | smoke, metrics 30m observation, audit, version inventory | incident/rollback on breach |

GitHub Actions OIDC trust restricts repository/ref/environment; no long-lived keys. Pin actions by commit SHA; least permissions per job; untrusted fork PRs cannot access credentials, avoid privileged `pull_request_target` on untrusted code. Separate plan/apply environments with reviewer; immutable build artifact promoted, not rebuilt for production. Test workflow examples in implementation repo, not included here. Schedule dependency scans nightly and patch images; scan on registry push too. DAST test credentials scoped staging, no user source. Secrets scanning baseline exceptions reviewed, rotate actual leaked secret immediately; deletion from Git is not remediation alone.

## 3. Performance and resilience acceptance

Baseline ramp 10→50→150→300 active runtimes across profiles, sustain 2h and 24h soak at approved cost; simultaneous start burst 30/min initially; 100 REST RPS steady/300 burst, 600 browser WS, 300 relay tunnels, 300 preview WS. 64KiB save p95 ≤1s, startup p95 targets PRD, gateway overhead measured against same runtime app direct reference (controlled staging instrumentation). Test worst-case 250MiB restore and report separate large-workspace SLO; do not hide it in median. Observe CPU, memory, event loop, WS buffers, queue age, Atlas connections, Fargate quotas, ENIs and budget. Failure drills: kill gateway/reconnect, terminate runtime, throttle AWS, Redis failover, Mongo primary failover, inject S3 error, delayed replication, registry upstream outage. Control API must degrade safely, no unauthorized requests succeed, no stale ack. Stop performance and deletion backlog measured. Validate graceful drain and rolling compatibility with long-lived sockets.

## 4. Release sign-off evidence checklist

- Product: R-01–R-18 traceability all pass, private UX and limits understood, accessibility issues resolved or documented with approved alternatives.
- Engineering: exact dependency versions and image digests, lint/coverage/contract reports, race and failure tests, no known correctness blocker.
- Security: threat model reviewed, independent penetration test (no unresolved high/critical exploitable findings), no cross-tenant access, signed images, egress and preview browser proof.
- SRE: SLO dashboards and alerts exercised, backup/restore and DR targets measured, on-call staffing, rollback tested, capacity/quotas and budget confirmed.
- Privacy/legal: consent/terms, retention/deletion, residency, abuse response and third-party processor agreements approved.
- FinOps: metering reconciliation, caps, runaway spend drill, pricing/allowance approved.
- Release manager: staged canary evidence, rollback version, change ticket, decision owner and timestamp.

Record evidence URI, test execution date, environment, artifact SHA, result, approver and expiry. Gate status defaults **NOT RUN** in this blueprint. All P0 items require evidence; no numerical assertion of 100% production readiness without implementation and validation.
