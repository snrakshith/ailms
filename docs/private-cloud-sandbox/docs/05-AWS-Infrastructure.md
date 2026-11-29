# 05 — AWS infrastructure, IaC and provisioning SOP

## 1. Account and environment layout

AWS Organizations: management (no workload), security/log archive, shared tooling, dev, staging, prod-control, prod-execution-cell-001, optional prod-recovery. Separate workload accounts and roles; SCPs deny disabling audit, public S3, unexpected regions and unauthorized privilege escalation, with documented break-glass. IAM Identity Center MFA, no long-lived admin keys. Select `ap-south-1` as planning region only; verify Fargate/Atlas/private endpoints/quotas and data residency before deployment. Three AZs where supported; disaster standby region selected after legal review. Tag environment, owner team, cost center, cell, data classification; no PII tags.

## 2. Network plan (example CIDRs; confirm non-overlap)

| VPC | CIDR | Subnets per AZ | Routing |
|---|---|---|---|
| Control | 10.20.0.0/16 | public edge /24; private service /22; isolated data /24 | IGW only edge; NAT per AZ for approved trusted outbound; data no default Internet |
| Execution cell | 10.40.0.0/16 | isolated task /20; endpoint /24 | no IGW/NAT default route; ECR/S3 endpoints + PrivateLink to relay/registry |
| Recovery | 10.60.0.0/16 | similar trusted topology | no runtime until DR activation |

Reserve IP capacity for ENIs, endpoints, replacement headroom; avoid overlapping Atlas peering ranges. Enable VPC flow logs to security account, DNS support/hostnames. No direct transit/peering from execution to control/data. DNS resolver firewall allowed names for ECR, layer storage, relay/registry and required platform endpoints; deny arbitrary DNS including exfiltration labels; test exact AWS service DNS dependencies. SG execution egress only TCP 443 to relay/registry endpoint SGs, ECR interface endpoint SGs, S3 managed prefix list for image layers with endpoint policy, optional tightly scoped logs endpoint. No ingress; default egress removed. SG endpoint inbound only task SG (within execution VPC); endpoint services require explicit account principal acceptance, NLB target SG restricted; authenticate every relay request regardless of network. Control service SGs separate by role; DB only API/worker/workspace roles/SG per private connectivity. No direct internet inbound to tasks.

## 3. Provisioning sequence (OpenTofu)

### Step 0 — prerequisites and decisions
Install supported OpenTofu + AWS CLI + Git; configure SSO profile and verify `aws sts get-caller-identity`. Obtain two registrable domains, DNS delegation, AWS accounts, Atlas project and approved budget. Confirm provider supported versions and lock files. Document RTO/RPO, retention and security reviewer. Request Fargate vCPU and launch rate quotas before deployment; confirm subnet/IP and PrivateLink endpoint capacity. No production changes from personal AWS credentials.

### Step 1 — state bootstrap
Bootstrap state bucket via reviewed bootstrap stack (separate local state until migration). S3 block public access, versioning, SSE-KMS, TLS-only policy, restricted IAM, access logging; enable supported S3 lockfile backend or compatible locking mechanism after verifying OpenTofu version; do not use unlocked concurrent applies. Separate state keys per environment/module/account; no secret values in IaC where avoidable; state encrypted and tightly restricted. Backup state versions and test recoverability. CI OIDC role for plan and separate apply role; apply only reviewed plan artifact with checksum and expiry.

```bash
# illustrative module commands after implementation
aws sso login --profile sandbox-dev
export AWS_PROFILE=sandbox-dev
aws sts get-caller-identity
tofu -chdir=infra/bootstrap init
tofu -chdir=infra/bootstrap plan -out=bootstrap.plan
tofu -chdir=infra/bootstrap apply bootstrap.plan
tofu -chdir=infra/envs/dev init
tofu -chdir=infra/envs/dev fmt -check -recursive
tofu -chdir=infra/envs/dev validate
tofu -chdir=infra/envs/dev plan -out=dev.plan
# review plan + security policy results; apply through approved pipeline
```
No actual IaC modules are included; these are implementation steps, not deployable commands from this ZIP. Never destroy prod for rollback.

### Step 2 — network and security foundation
Create VPCs/subnets/route tables, endpoint policies, SGs, DNS Firewall, flow logs, NAT only trusted networks. Set up Route 53 zones, ACM certificates (CloudFront cert in us-east-1, ALB cert in workload region), WAF rate rules and TLS policies. Validate from test task: no public IP, no arbitrary Internet/DNS, no database/private RFC1918 route, no other task ingress; ECR image pull succeeds. PrivateLink endpoint service requires acceptance; verify AZ mapping and DNS names. Use explicit service domains from trusted DNS.

### Step 3 — durable stores
Provision Atlas dedicated replica set multi-AZ with private endpoint, encryption, backups/PITR; restrict IP access list to private connectivity (no 0.0.0.0/0). Database users per service/collection least privilege; Atlas API keys only CI secret store, rotate. S3 buckets templates/workspace/export/audit with KMS keys, versioning, lifecycle (exports short retention; noncurrent versions cleanup after policy; active workspace delete all versions), cross-region replication for workspace and template to recovery account; KMS replica policy; S3 inventory and incomplete multipart abort. ElastiCache Valkey multi-AZ automatic failover, TLS/auth, maxmemory policies; use separate logical deployments if rate limits must not be evicted by cache. SQS standard queue + DLQ encryption, long polling, alarms, visibility 180s; event rule ECS task state → queue, event source policy. Secrets Manager rotation for trusted services only. Test Mongo transaction, S3 conditional write, restore, queue replay and Redis failover.

### Step 4 — container registries and identities
ECR repos separate trusted services/runtime images; tag immutability, encryption, scan on push/enhanced scanning, lifecycle retain active digests and rollback. Build images in CI, sign digest with Cosign and verify before task definition registration. Runtime execution role permits ECR image pulls and minimal approved logs, no task IAM role. Trusted tasks use per-service task roles; do not reuse execution role. Worker assumes cross-account launcher role scoped to cell, exact approved task definition families, cluster and PassRole restricted to execution role and ECS service principal. IAM conditions where supported, application checks and CloudTrail alerts for overrides. No ECS Exec for sandbox tasks. No secrets in task definition environment except scoped launch bootstrap injected per task; redact ECS API event details from broad readers. Confirm access to task descriptions is restricted.

### Step 5 — trusted services and edge
Create ECS cluster/service per API, worker, workspace, realtime, relay, preview, registry. Initial API/gateways 2 tasks across AZs; scale workers based on queue age/depth; gateways based on connections, memory, bytes/sec and CPU. ALB app path routes `/v1/*`, `/ws`, auth and health; static app CloudFront S3 origin access control, deny direct public bucket. API/WS behavior no caching, forward required cookies/headers/query, verify CloudFront origin protection (private origin where supported or ALB restricted to managed prefix list plus secret origin header). Preview ALB in dedicated security boundary/WAF, wildcard DNS and cert; no shared cookies. NLB endpoint services for relay and registry; no public relay. HTTP/2 browser, HTTP/1.1 WS upgrade where required, ALB idle timeout > heartbeat (e.g. 120s; app heartbeat 25s), drain 60s with reconnect. Enforce TLS in transit; internal service mTLS/service identity. Health checks and deployment circuit breaker; avoid sending traffic before migration and ready.

### Step 6 — runtime task definitions
Node profile 1024 CPU units/2048 MiB, notebook 2048/4096, Linux Fargate, `awsvpc`, platform version pinned to tested supported release, 20 GiB ephemeral storage. One essential agent/supervisor container or agent + user container within same task (not trust boundary); image digest pinned; read-only root where compatible, explicit writable workspace/tmp/cache mounts, non-root UID/GID, drop all capabilities supported, no privileged mode/device/host mounts, stopTimeout 120s max supported; no taskRoleArn, no public IP, no ECS Exec. Test actual Fargate support and required writable paths; do not assume Kubernetes seccomp/pid settings exist. Agent can use PTY and Python kernels under restricted user. Fargate capacity provider on-demand for P0 (not Spot); later Spot only opt-in with explicit loss semantics. Task definitions immutable; new versions canary. Agent output bounded and not cloud logs by default.

Illustrative RunTask input (not deployable without resolved ARNs):
```json
{"cluster":"<cell-cluster-arn>","taskDefinition":"<approved-family:revision>","launchType":"FARGATE","count":1,"clientToken":"<deterministic-token>","enableExecuteCommand":false,"networkConfiguration":{"awsvpcConfiguration":{"subnets":["<isolated-subnet>"],"securityGroups":["<runtime-sg>"],"assignPublicIp":"DISABLED"}},"overrides":{"containerOverrides":[{"name":"agent","environment":[{"name":"BOOTSTRAP_NONCE","value":"<ephemeral-scope-only>"}]}]}}
```
Actual request includes fixed sandbox ID/generation/relay endpoint, startedBy and tags. Never permit user-submitted overrides (image, IAM, network, command, resources).

### Step 7 — deploy application and catalog
Deploy DB migration as one-off trusted task; check migration version, then deploy compatible services and frontend assets (hashed static files, index no-cache). Build and publish six signed template versions, smoke test each in staging; promote same digests to prod. Set flags initially allowlist users and low cell cap. Run smoke sign-in/create/start/save/preview/stop/resume/export/delete. Validate notebook cells and save; run security tests (doc 06) and load test; validate alerts and backups. Record release manifest with Git SHA, image digests, task definition ARNs, IaC commit, schema version, template versions. No automatic prod deployment of unreviewed images.

## 4. Deployment and rollback

Pipeline: PR checks → merge → build reproducible artifact → SBOM/sign → dev deploy → staging migrations + E2E/security/load → approval → prod canary trusted services (5%, then 25%, then 100% after SLO checks) → runtime image canary on newly launched sandboxes → verify → promote. Use supported ECS/ALB deployment mechanism; choose rolling with deployment circuit breaker or blue/green if configured, never claim canary without actual weighted target groups. Existing runtime tasks remain pinned; N/N-1 tunnel protocol supported. For rollback route traffic to prior known-good service task definitions, revert frontend index asset reference, disable new starts if incompatible, never downgrade DB destructively. Runtime rollback only affects new tasks; for compromised image revoke and stop affected tasks, warn possible uncommitted data loss. Infra rollback apply reviewed forward correction, not blind `tofu destroy`. Preserve old task defs/digests until rollback window.

## 5. Backup, DR and operations

Mongo PITR backups + scheduled restore test; S3 CRR and object integrity verification; ensure manifest/blob replication catches up before publishing recovery pointer. Atlas backup to supported recovery region/account path validated independently (do not assume direct S3 replication of Mongo). Track replication lag and recovery point, record consistent backup watermark where every referenced blob exists. On regional disaster freeze source region writes/leases and credentials, confirm fencing (no active dual writer), restore Mongo at compatible watermark and S3 replica objects, update cell mapping and deploy standby trusted services with new generation fences, reconcile old tasks/quotas; rotate preview hosts/grants, update DNS; users resume from committed checkpoint. RPO ≤1h/RTO ≤4h are targets requiring drill. Backups contain personal data; restrict access, expiry ≤35 days proposed, restore process reapplies deletion tombstones before opening service. Quarterly restore drill and annual region failover drill (more often beta). See runbook.

## 6. IaC module inputs/outputs and checklist

| Module | Inputs | Outputs |
|---|---|---|
| bootstrap | account, region, key policy | state bucket, KMS, lock config |
| network | CIDRs, AZs, service endpoints | subnet IDs, SG IDs, VPC IDs |
| identity | domains, callback URLs, MFA policy | issuer/client IDs, auth domain |
| data | VPC endpoint, backup retention, KMS | Atlas connection secret ARN, bucket names, cache endpoint, queues |
| edge | zones, certs, origins, WAF rules | app URL, preview zone, ALB target groups |
| ecs | images/digests, profiles, roles, subnets | clusters, task defs, services, endpoint service names |
| monitoring | SLO thresholds, contacts, log retention | dashboards, alarms, incident topics |

Pre-prod checklist: plan reviewed by platform/security; no public buckets/DB/task; endpoint access verified from attack test; no wildcard IAM without justified provider necessity; all secrets rotated; quotas/headroom; CI OIDC constrained repo/ref/environment; backup restore; alarms page real on-call; runbooks reviewed; cost budget; disaster fencing; deletion and retention verified. Drift detection nightly via read-only plan; alert on unauthorized changes. Every environment deployed from same modules with environment-specific config, not manual console snowflakes.
