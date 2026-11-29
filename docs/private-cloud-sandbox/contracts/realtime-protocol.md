# Realtime and runtime relay protocol v1

## Browser → realtime gateway
WSS `wss://studio.example.com/ws`; authenticated REST `POST /v1/sandboxes/{id}/realtime-ticket` returns 30s one-use ticket scoped to session, sandbox and generation. Gateway verifies exact app Origin during upgrade, then receives `hello` within 5s; no data/commands before authentication. Consume ticket atomically, validate session/owner/state/generation against Mongo; do not include token in URL. Maximum 10 unauthenticated connections/IP and bounded upgrade rate. All frames JSON UTF-8, maximum 64KiB encoded (binary payload base64, chunk ≤32KiB). Binary file transfers use REST, not WS. Version field `v:1`, message IDs random UUIDs, stream IDs gateway-issued. Reject unknown message types and additional privileged fields. Websocket compression disabled or strictly bounded; ping 25s/pong timeout 10s. Per-session 4 sockets, per-owner 8; bounded 1MiB outbound queue/socket, disconnect slow receiver with 1013. Per-message schema validation and authorization; recheck session/generation every ≤15s and on revocation event.

| Direction | Type | Payload / behavior |
|---|---|---|
| C→S | `hello` | `{ticket,version:1}`; only first frame, no retry on same ticket |
| S→C | `welcome` | `{connectionId,generation,protocolVersion,heartbeatMs}` |
| S→C | `sandbox.status` | `{state,stateVersion,generation,phase,headRevision,lastCheckpointAt?,deadlineAt?}`; refresh REST on gap |
| C→S | `terminal.open` | `{requestId,cols,rows}`; server grants new stream or error |
| C→S | `terminal.attach` | `{streamId,lastSeq}`; verifies owner/connection/generation |
| C→S | `terminal.input` | `{streamId,seq,dataB64}`; duplicate seq ignored within current session; never replay automatically on reconnect |
| C→S | `terminal.resize` | `{streamId,cols,rows}`; clamp range, throttle |
| C→S | `terminal.close` | `{streamId}`; terminate PTY process group |
| S→C | `terminal.output` | `{streamId,seq,dataB64}`; 64KiB/s sustained, ring 1MiB |
| S→C | `terminal.gap` | `{streamId,fromSeq,toSeq}`; show lost output marker |
| C→S | `stream.ack` | `{streamId,seq}`; release flow credits, no ack beyond sent |
| S→C | `terminal.exit` | `{streamId,exitCode?,signal?}` |
| C→S | `command.run` | `{requestId,commandId}`; resolve approved catalog command |
| C→S | `command.cancel` | `{streamId}`; only own job |
| S→C | `command.output` | `{streamId,seq,channel,dataB64}`; bounded |
| S→C | `command.exit` | `{streamId,exitCode?,signal?}` |
| S→C | `workspace.changed` | `{headRevision,paths?}`; own workspace only, paths bounded; refetch on gap |
| S→C | `idle.warning` | `{deadlineAt,reason}`; Continue via REST |
| S→C | `error` | `{requestId?,code,retryable}`; no stack or secrets |
| S→C | `session.revoked` | close immediately, UI reauth |

Example `{"v":1,"type":"terminal.input","streamId":"server-issued-id","seq":4,"dataB64":"bHMK"}`. Normal close 1000, protocol violation 1002, unauthorized 1008, size 1009, transient overload 1013; no token/PII close reason. Connection reconnect uses fresh ticket; last output sequence optional; if ring absent gap reported. Server commands are generation-scoped, requestId dedupe bounded per generation. Input at-most-once best effort within connection, not exactly-once; client must not replay shell input after reconnect. Run idempotency records in runtime stream manager; on runtime/relay crash, show unknown result rather than silently rerun.

## Runtime → relay (private endpoint)
Outbound TLS WSS only. Agent presents bootstrap nonce plus sandboxId/generation/task metadata ARN; relay resolves launch intent independently, validates expected task identity through trusted lifecycle worker (including possible RunTask response race), consumes bootstrap, issues scoped connection capability. If provider ARN not yet bound, wait bounded/retry bootstrap without consuming until binding exists. Reconnect uses scoped credential with TTL 5min, renewed only if current generation/intent valid; if all credentials expired, authenticated rebootstrap through lifecycle policy or stop/restart (no arbitrary bypass). On gateway failure, new tunnel registration increments connection epoch; old tunnel frames rejected. Agent credentials considered accessible to hostile runtime, therefore no authority outside its own generation. Trusted relay-to-workspace calls carry validated scope, not agent-provided owner ID. Registry auth can use separate scoped capability, bound to package download only.

Frames use protocol version, `connectionEpoch`, `streamId`, `seq`, `type`, and bounded payload. Control frames max 64KiB, binary data frames max 32KiB with stream identifier header, credits 256KiB per stream, aggregate 8MiB/tunnel, 30 concurrent preview streams, 4 command/2 PTY sessions; enforce server-side independently of runtime. Use explicit BEGIN/DATA/END/CANCEL and CREDIT; no data until BEGIN accepted; no unbounded buffering; idle deadlines and cancellation propagated. Agent cannot open arbitrary internal stream types. Negotiation accepts current and previous compatible version only. Close stale/invalid scope, validate frame length before allocation. No arbitrary TCP forwarding; HTTP proxy targets fixed allowed localhost port and normalized request.

| Initiator | Stream or control | Scope |
|---|---|---|
| Agent | REGISTER / RENEW / HEARTBEAT | current sandbox/gen; heartbeat not owner activity |
| Trusted relay | RESTORE | exact committed manifest+blobs; size/hash verified |
| Agent | READY | restored revision/digest; worker verifies provider state and fence |
| Trusted relay | FILE_LIST/READ/WRITE/MKDIR/RENAME/DELETE/SEARCH | authorized user operation with path bounds; no arbitrary host FS |
| Agent | COMMIT_BEGIN/UPLOAD/COMMIT_FINALIZE | current sandbox/gen, manifest and hashes, staging quota and CAS; no storage credentials |
| Trusted relay | CHECKPOINT_FINAL | STOPPING only, bounded deadline; return commit outcome |
| Trusted relay | PTY/COMMAND | owner-authorized request, stream limits |
| Trusted relay | PREVIEW_HTTP/PREVIEW_WS | approved localhost port, stripped headers, authorized grant |
| Either | CANCEL/CREDIT/END | existing stream only; stale/unknown stream rejected |
| Trusted relay | REVOKE | close current connection and all streams, no new commit after fence |

Timeouts: registration 10s per attempt, startup deadline 5m hard (SLO shorter), file read/write 30s, commit 20s target with bounded long operation, restore 4m hard, HTTP 30s idle/5m hard, WS 2h hard plus revoke, final checkpoint ≤60s then forced termination if user/idle policy requires. Backpressure must be measured under slow browser, malicious agent and registry bursts; no proxy path bypasses quota or auth. Protocol schema and binary encoding are implementation spike deliverables, this document defines baseline behavior rather than executable codec.
