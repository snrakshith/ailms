# 02 — High-level design (HLD)

## 1. Architecture principles

Separate control plane, trusted data plane and untrusted execution plane. Start with a modular monolith for business APIs, independent worker and gateway deployments for different failure/scaling modes. AWS ECS Fargate for both trusted services and sandbox tasks, in separate accounts/VPCs. Fargate provides task-level hardware virtualization; isolation does not remove application responsibility for authorization, egress, resource abuse and preview origin safety [S02–S05]. Do not place user code in the Express process, shared Docker daemon, shared Kubernetes pod, or browser app origin. All runtime outputs are hostile inputs, including agent messages.

**Decision:** a single region, three AZs where supported, cell-aware interfaces; one cell initially, scale by adding cells/accounts. Each sandbox metadata record has immutable home region and current cell assignment. Single-writer routing per workspace. No active-active multi-region writes in v1. Production and nonproduction are separate accounts. Use global DNS, CDN and TLS; API routing to home region. See diagrams.

## 2. Logical components

| Component | Responsibility | State / boundary |
|---|---|---|
| React web app | Dashboard, Monaco editor, xterm terminal, status and preview launch | Static S3/CloudFront, memory-only unsaved buffers; no direct AWS access |
| Cognito/OIDC | Login, MFA, account recovery, token issuance | External identity authority; app maps immutable issuer+sub |
| Express BFF/API | Session, REST, owner authorization, quota policy, CRUD, operation submission | MongoDB transactions; Redis cache/rate limiting not authoritative |
| Lifecycle worker | Durable outbox dispatch, queue consumer, ECS launch/stop, state reconciliation | SQS + Mongo operation/leases; narrow cross-account role |
| Workspace service | Immutable manifest commits, quota, blob validation, export, GC, restore | Mongo metadata + S3 SSE-KMS; no user cloud credentials |
| Realtime gateway | Authenticated browser WS; terminals, status/events, file relay, backpressure | Redis ephemeral routing, bounded process buffers |
| Preview gateway | Owner ticket exchange and HTTP/WS reverse proxy | Separate registrable domain and cookies; no shared app session |
| Runtime relay | Outbound agent connection, capability issuance/renewal, command multiplex | Trusted; per sandbox generation, no arbitrary destinations |
| Registry gateway | npm/pip mirror/proxy and allowlisted package fetch | Untrusted requests, separate network and limited permissions |
| Sandbox task | User process, PTY, per-runtime agent, notebook server; local FS | One task per sandbox; no IAM task role; no persistent mount |
| MongoDB Atlas | Owners, sessions, project metadata, operations, usage, manifest pointers | Dedicated replica set with private connectivity and PITR |
| Redis/Valkey | Presence, transient stream routes, rate-limiter, cache | Multi-AZ, failure safe; not source of truth |
| S3 | Workspace blobs/manifests, templates, exports, backups | Private buckets; KMS; versioning and lifecycle per data class |
| Observability | Metrics/traces, scrubbed logs, audit, alarms | Trusted only; untrusted output not operational logs by default |

### Physical boundaries

Edge: `studio.example.com` (app + API via CDN path routing; no cache for API/WS), `*.preview.example.net` (separate site, ALB dedicated to preview). Trusted services in private subnets. Runtime VPC in execution account has no direct peering/TGW routing to data subnets; private endpoints to relay/registry via AWS PrivateLink endpoint services backed by NLBs; endpoint security groups restrict source/destination. No public task ENIs, no NAT route in runtime subnets. Registry service has controlled outbound access. Trusted control worker invokes ECS through AWS APIs with narrowly scoped role in execution account. No incoming connection to sandbox; runtime initiates TLS WebSocket tunnel. Gateway routes by server-resolved `(sandboxId,generation,connectionId)`, never user-provided IP or host. MongoDB private endpoint, Redis and S3 access only trusted roles.

For image pulling use ECR interface endpoints and S3 gateway endpoint with policy restricting image layers; optional logs endpoint only if trusted runtime bootstrap logs needed, but runtime stdout stays on scoped relay. Task execution role is for ECS agent, not exposed as application task role. AWS endpoint routes are explicit infrastructure dependencies and must be tested from within malicious sandbox. Resolver DNS Firewall default deny except platform/registry names; no DNS-over-HTTPS endpoint bypass through proxy. Fargate task metadata may be visible to user code, but must expose no usable IAM role credentials or secret material outside own runtime.

## 3. Primary data flows

### Identity and authorization
Browser → OIDC hosted login with PKCE/state/nonce → BFF callback validates tokens, maps subject → opaque random session ID cookie Secure HttpOnly SameSite=Lax (`__Host-`), server-side hash stored in Mongo. Mutating REST needs CSRF token and Origin check. Every resource lookup filters ownerId; not-found is uniform for other owners. WebSocket handshake requires same app origin and short-lived single-use ticket; every subsequent operation resolves server-bound identity and generation. Preview tickets are minted only by authorized API, redeemed at dedicated preview host and exchanged for host-only cookie. Logout revokes app session plus associated preview/realtime grants; checks fail closed if authority unavailable.

### Create and start
API validates template, owner and quota; transaction inserts sandbox CREATING, operation, durable outbox and idempotency record. Worker copies template logical manifest into sandbox-scoped blob keys (never shared writable path), commits revision 1, transitions STOPPED. User start reserves runtime slot and budget atomically, increments generation and sets STARTING. Lifecycle worker calls ECS RunTask with deterministic clientToken, exact approved task definition and resource profile, bootstrap nonce; ECS launch is retried safely. Agent establishes outbound TLS tunnel, redeems single-use bootstrap credential bound to task/generation, restores committed files via scoped stream. Worker verifies expected ECS task status + scoped agent readiness, sets RUNNING. Reconciler resolves lost events and ambiguous launches; no new generation until old task confirmed terminated.

### Editing and checkpoint
IDE fetches tree/file through gateway and authorized runtime agent; write includes operation ID and expected file hash. Agent serializes IDE mutations, atomically replaces file, requests scoped commit via relay. Workspace service validates manifest, limits and hashes, writes immutable blobs and manifest, then transactionally compares head revision + generation + lifecycle state before advancing Mongo head. Acknowledgement sent only after commit; duplicate operation IDs resolve to recorded result. Terminal-generated changes are scanned periodically (15s target, bounded) and explicit Stop requests final scan; stable file capture, not atomic snapshot of arbitrary concurrent terminal processes. Excluded directories (`node_modules`, `.venv`, caches, `.git` v1) are ephemeral. Failed commits keep previous durable revision. Export reads committed revision independently of live task.

### Execution and preview
Run action selects allowlisted template command ID, maps to predefined executable/args inside task. Interactive terminal lets owner run arbitrary commands within task limits; Jupyter uses local Python kernel. No user-supplied command string sent to host or ECS overrides. Preview API selects allowed port; issue one-time launch ticket bound to owner/session/sandbox/gen/port/origin. Browser posts ticket to preview launch route, then redirected to app path. Gateway authenticates cookie and current generation before forwarding via relay to localhost allowed port, strips credentials/forwarding headers, bounds requests and response streams. User app never sees platform session or preview ticket. WS upgrade is routed with identical authorization and closes on revoke/stop. Separate origin per sandbox generation+port; do not reuse origins across generations.

### Stop/delete
STOPPING blocks new commands, permits bounded final checkpoint; suspend or terminate user processes best-effort before final scan. On commit success (or explicit force/timeout), revoke runtime grants and call StopTask. Terminal confirmation from ECS releases active slot; state STOPPED with checkpoint outcome. Delete revokes user access first, fences new commits, stops tasks, tombstones metadata, deletes active workspace blobs/manifests and export artifacts asynchronously. Deletion waits for in-flight restore/export/commit leases or fences them; backup retention handled separately. Deleting is idempotent and audited.

## 4. Availability and consistency

| Concern | Strategy |
|---|---|
| API availability | ≥2 tasks across AZs, ALB health checks, autoscale CPU/request count, rolling deployment |
| Durable authority | Mongo majority writes and transaction retry; S3 immutable object first, metadata commit last |
| Job delivery | Outbox + SQS standard queue, dedupe operation IDs, lease heartbeat, DLQ/replay; never exactly-once assumption |
| Runtime authority | Task ARN + generation fenced lease, ECS reconciliation; Redis route cache can vanish without losing ownership |
| Gateway failover | Reconnect to alternate instance; agent re-registers, client retries status; terminal replay limited and gap explicit |
| Workspace conflicts | CAS head plus per-file expected hash; single active generation; do not auto-merge terminal edits |
| AZ failure | Trusted services continue other AZs; lost sandbox task replaced only after termination verified; files restored; kernel/PTY lost |
| Regional failure | Restore replicated committed data to standby, reconcile Mongo pointer/object dependencies; no dual-writer activation |
| Degraded dependencies | Mongo unavailable → no new auth-sensitive actions; Redis unavailable → fail closed on tickets/rate limits, existing sessions only if authorization verified; S3 unavailable → no durable save acknowledgement |

SLOs are targets in PRD. Separate control-plane from runtime availability. No claim of 100% uptime or no data loss from unsaved edits.

## 5. Capacity and scaling

Planning baseline: 10,000 registered users, 1,000 DAU, 300 simultaneous runtimes peak (240 standard, 60 notebook), 2k–5k persistent projects initially. Peak runtime vCPU = 240 + 120 = 360; memory = 480 + 240 = 720 GiB; ENIs at least 300 plus trusted services, scaling/headroom and task replacement. Reserve at least 30% headroom, validate regional Fargate vCPU and launch-rate quotas, subnet IP capacity and ALB/NLB/PrivateLink capacity. Example request load 100 REST RPS steady/300 burst; 600 browser WS, 300 runtime tunnels, 300 preview WS; benchmark gateway memory/stream limits before setting autoscale thresholds. Start with one runtime cell cap 300; grow only after quota and incident blast-radius review. Pricing and sensitivity in doc 12.

## 6. Alternatives and exclusions

- Browser-only Sandpack: efficient for web snippets, not uniform server-side Node/Python or terminal semantics. Could add fast lightweight browser mode later, separate trust model.
- EKS + sandboxed RuntimeClass/gVisor/Kata or EC2 Firecracker microVM fleet: more placement/control and potentially lower unit cost, but patching/scheduler/security operational burden. Evaluate at scale after measuring Fargate startup and spend; ordinary pods not accepted as hard tenant boundary [S06].
- EFS persistent mounts: convenient but avoid shared NFS access and task role credentials in v1; immutable S3 snapshots provide explicit durable boundary and recovery, with known checkpoint semantics. Reassess only with strong tenant storage isolation proof.
- Multi-region active-active, microservice-per-feature, custom IDE engine and kernel protocol from scratch: deferred. Reuse mature libraries and JupyterLab; ownership boundaries and interface contracts allow extraction later.

## 7. Validation before freeze

Benchmark Fargate image pull and notebook boot, verify task security settings on actual platform, test no-role metadata and endpoint policy, validate PrivateLink DNS and relay throughput, determine notebook contents-manager compatibility, run preview cookie/browser matrix and cross-origin attack tests, verify Atlas private endpoint/PITR and backup replication, test quota and cleanup under AWS API throttling. An ADR changes if evidence invalidates assumptions.
