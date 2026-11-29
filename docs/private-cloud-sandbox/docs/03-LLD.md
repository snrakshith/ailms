# 03 — Low-level design (LLD)

## 1. Conventions and module boundaries

All public IDs are opaque UUIDv7 (or cryptographically random UUIDv4 if selected library cannot produce UUIDv7); never authorization credentials. UTC ISO timestamps at interfaces, BSON Date internally. `ownerId` comes from verified server session, not request body. `generation` and `revision` are safe nonnegative integers with explicit max; reject overflow. Errors are RFC 9457-style problem details (`type`, `title`, `status`, `code`, `requestId`, safe `detail`). All APIs JSON unless binary file transfer/export. No internal stack trace to client. Validate all boundaries with shared Zod schemas; OpenAPI contract is external authority, contract tests prevent drift.

| Module | Public interface | Rules |
|---|---|---|
| Identity | `resolveSession`, `revokeSession`, `requireOwner` | Hash opaque tokens, expiry checked synchronously, revoke grants |
| Catalog | `listPublished`, `resolveVersion` | Immutable versions and digests, retirement not mutation |
| Sandbox | `create`, `get`, `list`, `rename`, `requestDelete` | owner filter every read/update; metadata version CAS |
| Quota | `reserveStart`, `reserveProject`, `settle`, `getUsage` | transaction with sandbox mutation; no negative counters |
| Operation | `submit`, `claim`, `renew`, `complete`, `fail` | durable outbox, lease epochs, replay-safe |
| Runtime | `launch`, `inspect`, `stop`, `reconcile` | provider adapter with known task profile, generation fence |
| Workspace | `seed`, `readManifest`, `stageBlob`, `commit`, `export`, `purge` | immutable objects + CAS; owner/generation validation |
| Relay | `register`, `bind`, `openStream`, `revoke` | scoped credentials, no arbitrary destination |
| Realtime | `issueTicket`, `connect`, `dispatch`, `close` | origin/auth validation, bounded multiplex streams |
| Preview | `issueGrant`, `redeem`, `authorize`, `proxy` | host/gen/port binding; separate cookie origin |
| Audit | `append`, `searchRestricted` | structured metadata, retention, no source |

Dependencies: controllers → application services → domain policies/ports → infrastructure adapters. No direct database use in controllers. Avoid circular dependencies. Trusted services share types but not database superuser credentials. Runtime agent uses a distinct protocol package with no Mongo/AWS credentials or trusted adapters bundled.

## 2. State machine and operation processing

| Current | Event / guard | Next | Atomic effects |
|---|---|---|---|
| absent | create, owner quota | CREATING | reserve project; seed operation/outbox; gen=0, rev=0 |
| CREATING | seed manifest committed | STOPPED | rev=1; complete operation |
| CREATING | unrecoverable seed failure | ERROR | retain reservation; failure code SEED_FAILED; delete/retry seed |
| STOPPED or ERROR with head >0 and no unresolved task | start, quota | STARTING | gen++; reserve active slot + budget; create operation/outbox |
| STARTING | ECS task RUNNING and agent restore ready, desired RUNNING | RUNNING | bind task/connection; mark start completed |
| STARTING/RUNNING | user stop, idle, cap, failure | STOPPING | desired STOPPED; revoke new command/preview; stop op |
| STOPPING | provider confirms no live task | STOPPED or ERROR | release slot exactly once; settle usage; store checkpoint outcome |
| RUNNING/STARTING | unexpected task death verified | ERROR | revoke runtime grants; release slot; last committed head unchanged |
| ERROR with head=0 and no task | retry create | CREATING | new seed operation; same immutable template |
| any except DELETED | delete | DELETING | revoke access immediately; desired DELETED; fence commit; delete op |
| DELETING | task absent, object purge verified, leases fenced | DELETED | release project count; retain minimal tombstone |

A state transition must update `stateVersion`, timestamps and operation/audit records in a Mongo transaction. Client cannot set states directly. ERROR does not authorize starting if any prior task remains unresolved. DELETING always wins over start/stop completion. STOPPING can accept current-generation commits only during final checkpoint window; DELETING rejects them. No reuse of generation, even on failed launch. Progress labels are derived from operation phase; terminal state and phase are not interchangeable.

### Start algorithm (transaction + saga)

```ts
async function requestStart(ctx, sandboxId, idemKey) {
  return tx(async session => {
    const replay = await idem.lookup(ctx.ownerId, 'start', sandboxId, idemKey, session);
    if (replay) return replay;
    const s = await repo.requireOwned(ctx.ownerId, sandboxId, session);
    assertStartable(s); // head exists, no active/unresolved provider task
    const reservation = await quota.reserveSlotAndBudget(ctx.ownerId, s.profile, session);
    const g = s.generation + 1;
    const op = await operations.insert({kind:'START', sandboxId, generation:g}, session);
    await repo.cas(s.id, s.stateVersion, {state:'STARTING', desired:'RUNNING', generation:g,
      runtime:{reservationId:reservation.id, phase:'ALLOCATING'}}, session);
    await outbox.insert(op.id, session);
    await idem.record(ctx, idemKey, op, session);
    return op;
  });
}
```

Worker: claim operation via `findOneAndUpdate` guarded by lease expiry; increment `leaseEpoch`; store deterministic launch intent before AWS call (client token = hash env+cell+sandboxId+generation, max provider length; store request hash, task family digest, bootstrap nonce hash). External calls must re-read intent and desired state immediately prior; races may launch after delete but reconciler stops orphan, cannot publish ready. `RunTask` uses same token AND identical parameters for retries. Persist returned ARN by CAS, reject second ARN as incident and stop only proven owned task. If response lost, query provider using recorded `startedBy`/tags and task events; retry same token within AWS idempotency window only. If unknown past window, quarantine reservation, inspect/reconcile before any new launch; never blindly relaunch. Handle `failures[]` even on HTTP 200. Bootstrap credential: generate once per launch, encrypt in trusted store for identical retry, single-use hash in Mongo, TTL 10m; never log overrides. On readiness verify task ARN, cell, launch nonce and generation against expected record and ECS state; agent claims are not attestation. Stale connection cannot modify routing or state. Stop/Delete use StopTask idempotently on exact recorded ARN and verify stopped, not just API success.

### Outbox and queue
Outbox persisted in same transaction as mutation. Publisher leases pending rows, sends SQS message `{operationId,kind,sandboxId,generation}` (no secrets), marks sent. Crash after send can duplicate; worker claims existing op with lease and state guard. Visibility timeout 180s, heartbeat every 30s and extend; lease 90s, epoch fences writes. A long external operation can run after lease lost; exact provider idempotency and compensation required. On transient errors exponential retry with jitter (1s → 60s, max 8 attempts configurable); permanent validation failures complete with safe reason. DLQ alarm and reconciler must still settle stranded operations; redrive after root cause and verifying current intent, not blindly. Reconciler every 30s scans aged transitions, expired leases and ECS tagged tasks; throttling-aware pagination, per-cell leader lease, periodic full inventory. Every task launch requires tags `environment`, `cell`, `sandboxId`, `generation`, `operationId` (no email). Unknown task quarantined and stopped after ownership verification; no broad StopTask across clusters.

## 3. Workspace storage algorithm

### Manifest and persistence model

`headRevision` monotonic, `manifestKey` immutable. Each entry `{path,type,size,sha256,mode}`; directories have type=directory, no hash; regular file content key `workspaces/{sandboxId}/blobs/{sha256}`. Manifest key `workspaces/{sandboxId}/manifests/{revision}-{commitId}.json`. Canonical sorted UTF-8 JSON, SHA256 computed server-side. All hashes scope to sandbox; no cross-tenant dedup timing side channels. Logical quota counts sum current regular file bytes, plus total entries. Physical retention budget separate, initial 1 GiB retained blobs per sandbox + bounded in-flight staging; reject excess or prune safely. No symlinks, hardlinks, devices, FIFOs or sockets persisted. Do not follow symlinks even in parent components; safe directory FD traversal/openat2 or equivalent audited native helper; TOCTOU tests mandatory. Reject absolute paths, empty/`.`/`..` segments, NUL, backslashes, control characters, ambiguous Unicode (normalize NFC consistently), reserved internal paths, max 512 UTF-8 bytes/32 segments. Case-sensitive Linux; reject collisions after normalization. Hidden files allowed except denylist and service-owned directories. `.git`, `.venv`, `node_modules`, `__pycache__`, designated caches excluded with UI indicator. Hardlink inode count >1 not accepted. File mode allowlist 0644 or 0755; no setuid bits.

### Commit protocol
1. Agent identifies base head, unique `commitId`, candidate complete manifest and changed blob hashes. Explicit file save carries `expectedSha256` (null only create). File write under agent mutation mutex compares current local hash, atomically writes temp and rename, then stable scan. External terminal writes are not serialized; detect races by before/after stat and hash; if instability, retry or return conflict, never ack different content as requested.
2. Relay authenticates connection and attaches trusted sandbox/generation (ignore client owner, key prefix). Workspace service validates lifecycle and scope, reserves bounded staging bytes and `commitId`; check operation replay BEFORE stale revision rejection. A stale generation is always rejected even for a new commit ID.
3. Request missing blob uploads over relay; enforce declared and actual length, streaming SHA256, timeout, decompression bounds. Server uses S3 conditional create (If-None-Match `*`) or verifies existing object's size/hash metadata; never overwrite blobs. Stage incomplete uploads TTL; no direct S3 credentials/presigned upload to user task.
4. Write canonical immutable manifest under unique key, verify object exists. In Mongo transaction validate current head == base, current generation == fence, allowed state, commit lease not expired, all staged blob receipts verified, logical/physical quota. Advance head and insert revision + commit outcome + audit summary. Majority commit; if response ambiguous read `commitId` with majority semantics. Acknowledgement includes revision and saved file hash; explicit IDE save only ack if manifest entry matches exact requested content hash.
5. If CAS conflict, return current revision and hash, reload durable manifest; no silent last-writer-wins. Agent reconciles current FS and retries new commit ID after user decision for same-file conflict; if staging orphan, GC later. Preserve acknowledged save by preventing an older checkpoint from overriding a newer head.
6. Checkpoint every 15s while dirty, max commit 20s target, coalesce small writes; if large workspace scan exceeds interval report lag. Snapshot of terminal files is best-effort per stable file, not crash-consistent multi-file transaction. Explicit notebook save goes through same commit path, only return HTTP success after durable ack.

### Restore and garbage collection
Trusted service reads current manifest pointer; validates hashes and quotas, streams blobs via relay with byte cap. Agent creates empty workspace and safe files using nofollow path resolution; verifies digest then signals ready. No runtime starts from partially restored tree. Revision retention: current plus latest 10 and those within 24h if physical cap permits (current always retained); exclude from pruning pinned export/restore leases. Mark all reachable objects from retained revisions and staging leases; two-pass GC with grace > max commit/restore/export TTL, recheck under sandbox maintenance fence before delete; never delete active staged object. Enforce total physical quota under transaction and reconcile S3 inventory; stale multipart uploads lifecycle-aborted. Deletion fences new leases before purge, waits for active ones or expires them; delete all object versions/delete markers in active workspace prefix; report operation pending until verified. Replica/backup expiry separately disclosed. Export streams canonical ZIP with normalized relative names, no symlinks; request pins revision and creates short-lived private artifact. Download via authenticated API stream (not public presign); after expiry regenerate, export bytes never logged.

## 4. Quota, billing and idle logic

Authoritative `ownerQuota` and `dailyUsage` updated in transaction. Start holds active slot and up to 60 minutes of remaining daily task-minutes; extend in 60-minute increments transactionally before reservation deadline if owner budget and 4h cap permit. V1 stops at UTC midnight if budget would cross; explain UI; simultaneous starts can share budget only via separate reservations. Minimum one minute hold; charge measured task seconds from ECS task `startedAt` until `stoppedAt` rounded only in display; reserve launch-time overhead and reconcile billable seconds using provider cost reports. For a daily 14,400-second allowance, atomically reserve `min(remaining,3600,secondsUntilMidnight)`; if less than 60s refuse start. Extension increments reservation seconds and deadline atomically with dailyUsage and checks generation; no double extension on retry (expected reservation version/deadline CAS). Startup wall time counts toward reservation; stop requested before deadline with buffer; overshoot due to provider delay recorded, no new starts until settlement. Runtime max 4h absolute. Release slot only once via reservation status CAS and terminal provider evidence. Idle activity from trusted gateway accepted user actions (file changes, terminal input, notebook interaction, explicit continue); preview requests count only user-initiated launch/explicit activity, not app polling. Notebook gateway distinguishes meaningful mutating kernel/user traffic best effort, explicit Continue available. Running background jobs do not prevent idle stop. Idle deadline server-side, scanner every 30s, warning event at threshold, heartbeat never resets idle. Quota abuse from multiple sessions prevented by owner-scope counters; IP/account/device anomaly signals rate-limit registration but privacy review required.

## 5. Runtime agent, commands and terminal

Agent process supervisor starts as trusted-image code but runtime identity is considered compromised. User processes unprivileged, separate UID where feasible, no setuid, drop capabilities, no Docker socket. Agent opens outbound TLS WSS to relay; reconnect backoff 0.5–30s jitter; renew scoped connection credential (5m) while lease valid; reject stale epoch. Commands are structured `{commandId, requestId}`; agent maps immutable template catalog command to executable + args, working dir workspace, no host `shell -c` from API; terminal intentionally provides interactive shell in sandbox only. Child process group for cancellation; send SIGTERM then SIGKILL after 5s; max 4 command jobs, 2 PTYs; use process/FD limits, `ulimit`, process count monitor, task CPU/mem hard limits; prove Fargate task constraints and kill task on fork/space abuse. Non-root process can still consume task resources; do not depend on per-process limits as tenant boundary. PTY using node-pty or audited Rust/Go helper; sanitized environment, no platform token forwarded intentionally to child (but assume compromise). Terminal dimensions rows 1–200 cols 1–400; sequence numbers per stream, bounded ring; ACK/backpressure pause, drop old output with `gap` notification; no unbounded memory. Browser disables OSC52 clipboard writes and automatic link opening; escape output and use xterm safe renderer. Structured logs for run result with exit status, not command content by default.

## 6. Preview relay details

Host pattern `p-{randomRouteId}.preview.example.net` (128-bit random route per gen/port). Lookup exact normalized host in trusted DB; no wildcard user routing. `POST /__platform/launch` accepts one-time ticket in body (not URL), checks Origin app, atomic redemption and TTL, sets `__Host-preview` Secure HttpOnly SameSite=Lax host-only cookie (top-level default); redirects 303 to `/`. Iframe optional isolated cookie mechanism subject to browser support, never put bearer in URL; fallback open tab. Preview session expiry 15m idle/60m hard, renewable through app grant; revocation checks authority at request and every ≤15s for open WS/stream; close all sessions on stop/delete/logout and generation rotation. No platform CORS wildcard or shared cookie domain. Strip incoming `Cookie` platform credential; application cookies not supported v1 (explicit limitation; avoid proxy auth cookie leakage; Jupyter requires special trusted path handling below). Strip authorization, proxy headers, hop-by-hop headers and user forwarding headers; generate controlled forwarding metadata. Strip upstream Set-Cookie for general app preview v1; preserve application-level auth only after namespaced policy review. Reject service-worker script requests and strip Service-Worker-Allowed; origin never reused. Prevent reserved prefix routing to user app, normalize path once; enforce methods/size/deadline/concurrency, reject CONNECT, TRACE, invalid CL/TE and duplicate Host. Relay forwards only `localhost:approvedPort` via agent, no external destination or redirect following. Response `Location` relative or same preview origin; other destinations browser may navigate by user action but launch ticket never forwarded; Referrer-Policy no-referrer, nosniff, frame-ancestors app origin only if iframe enabled. No user-supplied CSP relaxes platform isolation; preview may execute arbitrary JS on its own origin. Limits 10 MiB request/50 MiB streamed response, 30s idle, 5m max HTTP stream, 30 concurrent streams/sandbox, 2h WS max subject to revocation; HMR WS supported. WAF challenge cannot break websocket; test actual browser.

**Jupyter exception:** route mode selected by template, exact port 8888. Gateway maintains isolated Jupyter upstream cookie jar per preview grant (bounded, encrypted at rest if persisted; preferably memory, reconnect reauth) or pass only explicitly allowlisted Jupyter cookies renamed/host-bound; implement adapter integration test. Jupyter XSRF cookie and header must work; never disable XSRF or global auth. Agent adds per-runtime Jupyter token only on internal requests; no token in browser URL/log; Jupyter auth defense in depth inside same task. Allow Host/Origin only expected preview origin, configure trusted proxy headers and correct base URL. Validate Jupyter cookie/XSRF, terminal and kernel channels before launch; if cookie jar/adapter incompatible choose dedicated Jupyter route with strict cookie allowlist after ADR. Notebook HTML remains on preview origin. See doc 11.

## 7. Frontend state and error semantics

TanStack Query caches metadata keyed by owner/session and sandbox; clear on logout. Zustand or React context local UI state: pane layout, editor tabs, dirty buffers; no tokens localStorage. Monaco models keyed `sandboxId/path` and dispose when closed. Save queue per file; debounce while editing, serialize writes, keep local dirty generation until matching ack. On 409 show diff (local vs current) and offer reload/copy/explicit overwrite with fresh expected hash; overwrite is not bypass CAS. On offline keep edits memory, banner, disable runtime operations; reconnect exponential backoff, refresh state and compare revision. Use browser beforeunload only when dirty. Search project agent bounded max 1000 hits, 2s; ignore cache dirs and binary. Terminal reconnect shows lost gap and does not replay stdin automatically (avoid duplicate shell commands). Dashboard polls pending ops every 2s with jitter/backoff, WS status invalidates query, source of truth REST. React error boundaries per panel, fallback stop/export controls if editor crashes.

| Code | HTTP | Client response |
|---|---|---|
| AUTH_REQUIRED / SESSION_REVOKED | 401 | reauth, preserve unsaved buffer in memory |
| NOT_FOUND | 404 | same for unknown/not owned |
| INVALID_INPUT / PATH_INVALID | 400 | show field errors |
| STATE_CONFLICT / REVISION_CONFLICT | 409 | refresh state, show diff or operation conflict |
| IDEMPOTENCY_MISMATCH | 409 | do not retry changed payload with same key |
| QUOTA_EXCEEDED / RATE_LIMITED | 429 | explain quota/reset; Retry-After if known |
| PAYLOAD_TOO_LARGE | 413 | limit explanation |
| RUNTIME_UNAVAILABLE / STORAGE_UNAVAILABLE | 503 | safe retry with same request/idem key |
| PREVIEW_EXPIRED | 401 | return to app for new launch grant |

## 8. Operational invariants

I1: at most one unresolved task intent per sandbox, one active generation, even if AWS status delayed. I2: every resource access owner predicate, runtime credential never grants owner-wide access. I3: head points to complete immutable manifest and blobs; response acknowledged only after majority commit. I4: stale generation cannot change head, state, preview or quota. I5: active slot release exactly once only after provider termination proof. I6: deletion blocks reads/writes immediately and prevents resurrecting tombstone. I7: no trust in agent claims beyond own scoped workspace. I8: no user content in trusted telemetry by default. Test with property-based state machine, fault injection and concurrent transactions, not only happy paths.
