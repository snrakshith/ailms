# 12 — Capacity and cost model (planning assumptions, not AWS quote)

## 1. Baseline and formulas

Assume 10k registered, 1k DAU, 300 peak concurrent (80% 1 vCPU/2GiB, 20% 2 vCPU/4GiB), average 100 running across day for high-load scenario. Weighted per runtime: 1.2 vCPU, 2.4 GiB. Peak =360 vCPU,720 GiB; 30% headroom →468 vCPU,936 GiB equivalent. Check Fargate vCPU quota, task launch rate, ENI, VPC endpoints, ALB/NLB limits and Atlas pool; cell cap initially 300. Use exact AWS regional rates at procurement, not these symbolic illustrative rates. Runtime bill includes launch/image pull through stop per provider billing rules; measure actual and reconcile. Fargate task duration, CPU/memory, additional ephemeral storage, data transfer and logs billed separately where applicable. No Spot assumption.

| Scenario | Avg running | Task-hours/month (30 days) | vCPU-hours | GiB-hours |
|---|---:|---:|---:|---:|
| Pilot | 5 | 3,600 | 4,320 | 8,640 |
| Beta | 25 | 18,000 | 21,600 | 43,200 |
| High load | 100 | 72,000 | 86,400 | 172,800 |

`runtimeCost = taskHours * (1.2 * rateVcpu + 2.4 * rateGiB + rateExtraDisk)`; 20GiB baseline assumed included, verify pricing. For illustration only, if rates were $0.05/vCPU-hour and $0.006/GiB-hour, blended $0.0744/task-hour, runtime only $267.84/$1,339.20/$5,356.80 per 30 days respectively; not verified regional prices. Replace with AWS Pricing Calculator and approved Atlas estimate. Taxes, support, data transfer and other costs excluded. 240 task-min/day free allowance maximum exposure per owner =4h/day × blended cost × number of fully using owners; quota alone is not global budget, enforce cell/admission cap and budget kill switch.

## 2. Non-runtime cost drivers

| Item | Cost input / sizing | Control |
|---|---|---|
| Trusted ECS services | ≥2 replicas per high-availability service; task-hours × profile rates | right-size after load, worker scale to queue |
| Atlas | replica tier + backup storage + transfer/private endpoint | benchmark tx/connection pool; separate prod/dev |
| ElastiCache | multi-AZ nodes, snapshot/transfer | TTL, bounded keys, non-authoritative cache |
| S3 | logical vs retained physical bytes, requests, CRR, versions, KMS | current + retention cap, GC, no cross-tenant dedup |
| SQS/EventBridge | requests/events | batch where safe; avoid excessive polling |
| CloudFront/ALB/NLB/PrivateLink | requests, LCUs, bytes, endpoint-hours | connection reuse, measure WS and cross-AZ traffic |
| NAT/registry | trusted outbound and package downloads | cache immutable artifacts, per-owner bytes cap |
| Observability | log ingestion, retention, traces | sampling/redaction, no terminal/source logging |
| Cognito | active users/auth features | verify tier and MFA costs |
| DR | replica region storage, backups and standby capacity | cold/warm standby choice, drill cost |

Storage planning: 5k projects × avg 30MiB current ≈146.5GiB logical; retained physical multiplier 2–4 illustrative →293–586GiB, plus version/replica overhead and exports. Worst-case 5k ×250MiB ≈1.22TiB current; retained per-sandbox cap 1GiB →~4.88TiB, excluding staging/backup. Monitor actual unique blob bytes vs logical size. A 64KiB save per active editor every 10s at 100 editors yields ~10 commits/sec; terminal scans 15s dirty-only, coalesce; test manifests up to 5k entries. S3 request and Mongo transaction overhead may dominate small writes; tune debounce/coalescing but never weaken ack semantics.

## 3. Cost guardrails and metering

Record per reservation task ARN/profile, provider started/stopped times, wall/task seconds, vCPU-seconds, memory-GiB-seconds and usage day; reconcile to provider tags/cost reports daily (no owner PII tags). Record storage logical/physical bytes and registry/preview bytes. Costs allocated by cell/account plus usage mapping; no billing feature in P0. Admission rejects if cell cap, vCPU quota headroom, owner budget or global daily budget reached. AWS Budgets alerts are delayed, not hard caps; use internal real-time reservation and cost estimate plus watchdog; manual emergency flag stops new launches, then orderly stop idle/orphan tasks. Notify users and preserve last checkpoint. Alert at 70/85/100% thresholds proposed, budget owner approval. Stress test runaway workload and provider delayed stop; actual spend may overshoot, define max exposure and residual risk. Review unit economics weekly in beta; only add warm pools after measured startup/spend tradeoff. P1 paid plans require billing reconciliation, invoice/tax/privacy and fraud design.
