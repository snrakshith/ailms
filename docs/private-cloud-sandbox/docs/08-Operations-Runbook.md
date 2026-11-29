# 08 — Operations and on-call runbook

## 1. Service ownership and observability

Assign named primary/secondary on-call for control API, runtime/relay, storage, security and infrastructure before beta. Single incident commander for major incident; status communication owner; security/legal contact for data incidents. OTel traces propagate requestId, operationId, cell and generation across API/queue/worker/relay; avoid source, paths, tokens and terminal content. Per-resource identifiers in restricted logs only, not metrics labels. Use CloudWatch alarms/dashboards (or managed Prometheus/Grafana with retention); audit separate immutable store.

| Signal | Initial page/ticket threshold (tune with baseline) | First action |
|---|---|---|
| Control valid-request 5xx | >1% 5m and 99.9% burn rate high | check recent deploy, DB/edge |
| Save failure/latency | >1% 5m or p95 >1s 15m | inspect S3/Mongo/relay, disable risky writes if integrity |
| Runtime start | >5% failures 10m or p95 > target 15m | inspect ECS failures, quotas, image pulls |
| Queue oldest age | >120s 5m | scale worker, check leases/throttles |
| DLQ | any new message | inspect operation and intent, no blind replay |
| Stale STARTING/STOPPING | >5m or provider ambiguity | reconcile, hold quota |
| Relay disconnect | >10% active tunnels 5m | gateway/NLB/endpoint/network checks |
| Preview error | >2% platform failures 5m | gateway/ticket/relay; exclude user app errors |
| Workspace GC/purge lag | >24h or staging bytes near cap | verify leases; pause GC if integrity risk |
| Atlas backup/replication | failed backup, watermark lag >1h | block DR readiness, restore validation |
| Active vCPU/IP | >70% quota or subnet capacity | request capacity, throttle starts |
| Spend anomaly | actual/forecast > approved daily threshold | disable starts, stop idle/orphan tasks |
| Security alert | cross-tenant/credential/escape suspicion | SEV0 containment immediately |

SLIs: denominator valid platform requests excluding invalid inputs, user-caused command failures and unauthorized requests; do include provider capacity errors for admitted start. Availability error budget at 99.9% ≈43m per 30-day month, monitor multi-window burn. Record end-to-end user-visible metrics and dependency breakdown. No source content in synthetic probes. Canary test uses dedicated account and small template; cleanup guaranteed.

## 2. General incident flow

1. Acknowledge alert, assign severity and commander; check status dashboard and recent release, scope cell/region/template/time. Open incident record and communication channel.
2. Preserve request IDs, operation IDs and provider metadata; do not collect user code/output. Use read-only SSO/JIT role. For suspected security incident follow security containment and legal notifications; do not publicly speculate.
3. Mitigate with smallest blast radius: flag starts/preview/registry by cell, rollback trusted deployment, scale service, stop orphan tasks only after verified tag/ARN. Do not alter Mongo counters or head pointers manually.
4. Verify recovery via synthetic workflow and metrics for 30m; reconcile all in-flight operations, quotas and grants; update status. Close only after backlog cleared and users informed.
5. Postmortem within 5 business days proposed: timeline, root causes, contributing factors, impact, evidence, actions with owner/due date; track follow-through.

## 3. Troubleshooting SOPs

### A — sandbox stuck STARTING / ECS launch failure
- Inspect operation phase, generation, launch intent and worker logs using requestId; check queue age, DLQ, `RunTask failures[]`, cluster task status, stopped reason, image digest, ECR/S3 endpoint, subnet IP, Fargate vCPU/launch quotas, task definition compatibility.
- Example read-only commands (substitute verified account/cluster/ARN):
```bash
aws sts get-caller-identity
aws ecs describe-tasks --cluster "$CLUSTER" --tasks "$TASK_ARN" --region "$REGION"
aws ecs list-tasks --cluster "$CLUSTER" --started-by "$STARTED_BY" --region "$REGION"
aws sqs get-queue-attributes --queue-url "$QUEUE_URL" --attribute-names ApproximateNumberOfMessages ApproximateNumberOfMessagesNotVisible --region "$REGION"
```
Use the CloudWatch `ApproximateAgeOfOldestMessage` metric for queue age. Never paste raw describe-task overrides/bootstrap into ticket. If RunTask response lost, do not launch new token; reconcile intent and provider. If launch capacity issue throttle new starts, communicate retry. If image pull failure verify endpoints/role/signature; rollback new launch image. If ready tunnel missing check bootstrap TTL, PrivateLink/TLS/DNS, relay logs and restore. Stop exact task if unrecoverable; confirm termination before releasing quota.

### B — save failures / data integrity
Check head revision, commit ID, generation, S3 access/latency, Mongo write concern/transaction retries, staging quota and manifest integrity. Distinguish 409 conflict from storage outage. If pointer references missing/corrupt object, declare integrity SEV1/SEV0 if cross-tenant, freeze commits and GC, preserve evidence, restore from verified backup only via reviewed repair tool; do not edit head manually or fabricate ack. For S3/Mongo outage show read-only/unsaved warning, allow retry same commit ID, stop with explicit last-checkpoint warning if needed. Validate saved revision with test source after recovery.

### C — preview/terminal disconnected
Check owner session validity, generation, grant expiry/consumption, route mapping, relay connection, ALB idle timeout, NLB target health and endpoint status. User app port listening? Command exit? Preview 502 from app distinct platform 503; don't access code without consent. Reconnect via fresh ticket; no replay of stdin. If gateway deployment, drain and reconnect. If compromise suspected revoke grants/stop runtime and isolate cell. Browser third-party cookie issue → open new tab; Jupyter cookie/XSRF errors verify adapter integration, not disable auth.

### D — stuck STOPPING / orphan tasks / spend
Check desired state, final checkpoint timeout, provider task status and reservation deadline. Stop exact verified task ARN with approved admin tool (audit reason), confirm STOPPED from ECS, reconciler settles usage and slot. Do not release slot on StopTask response alone. Compare tagged ECS inventory with Mongo intents; quarantine unknown task; stop only after account/cluster/tag verified. Budget anomaly: disable new starts by cell, terminate confirmed idle/orphans, set account quota, examine cost explorer and usage reconciliation. Preserve evidence for abuse. Never mass-stop unrelated workloads.

### E — queue/DLQ and database outage
Scale worker if backlog and safe quotas, check poison event, lease epoch and current state; repair cause, replay message by operation ID only with dedupe/fencing. Mongo primary failover: readiness false for auth-sensitive paths, no unauthenticated bypass, retry transient transactions; verify replica health and connection pool. Redis failover: tickets/rate limits fail closed until durable checks or restored, re-register relay routes; never treat cache as authority. S3 outage: no save ack; protect last revision. Reconcile after recovery.

### F — deletion backlog
Confirm DELETING tombstone, grants revoked, task stopped, commits/exports fenced, retention lease expired. List object versions with sandbox prefix using authorized cleanup service; purge versions/delete markers, recheck inventory; no broad bucket deletion. If legal hold or backup expiry pending, update user-visible status per policy. Verify deletion ledger reapplied after restore. Audit repair, no source logging.

## 4. Backup/restore drill

Quarterly: create synthetic projects with known hashes across templates; record revision watermark, backup timestamp and replica objects. Restore Mongo to isolated recovery environment and validate S3 manifest+blob hashes at watermark; restore only to isolated network, reapply deletion ledger; deploy trusted services, test sign-in with recovery identity mapping, recreate sandbox from last checkpoint, check notebook and export. Record RPO actual (last committed recovered vs outage time) and RTO actual (incident declaration to validated availability); target ≤1h/≤4h. Destroy test recovery resources safely, retain report. Annual regional drill: fence primary writes/credentials before promoting standby, rotate sessions and generations, reconcile old provider tasks, DNS switch, verify no split brain. Failback planned migration, not automatic reverse replication. If no consistent watermark exists, do not claim target met; choose latest verified consistent point and communicate loss window.

## 5. Maintenance and support

Weekly image/dep vulnerability triage; monthly IAM and spend review; quarterly restore/access review; nightly drift plan and backup checks. Runtime upgrades: publish new signed image/template, canary new launches, old tasks expire naturally unless security risk. Support receives sandbox ID, timestamp, request ID, UI error code and opt-in diagnostics; no token, source, terminal output requested by default. Status message template: impact, affected features/cell, mitigation, next communication time; avoid promises without evidence. Operational changes require change ticket, rollback and audit.
