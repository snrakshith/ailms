# 10 — Architecture decision records (ADRs)

Status: proposed, to be ratified after Phase 0 spikes. Each ADR has an owner and explicit revisit trigger; do not interpret a proposed decision as validated implementation.

| ADR | Decision | Rationale and alternatives | Consequence / revisit trigger |
|---|---|---|---|
| 001 | React/TS, Express/Node, Mongo Atlas | MERN familiarity, shared types; PostgreSQL viable for transactional metadata, but Mongo transactions/CAS meet planned model | Benchmark transaction contention; revisit if relational reporting or sharding demands it |
| 002 | Modular control API + specialized workers/gateways | Avoid microservice-per-feature complexity; isolate failure modes for sockets, preview, storage and queue | Extract domain modules only on measured scaling/team boundaries |
| 003 | One Fargate task per active sandbox | AWS hardware isolation, managed host; browser-only lacks full runtime; ordinary containers insufficient for adversarial tenants | Benchmark cost/startup; evaluate gVisor/Kata/Firecracker only with independent security proof |
| 004 | Separate execution account/VPC, no task role | Reduce blast radius; no direct DB/storage route | More PrivateLink/endpoint setup; test image pull and malicious runtime traffic |
| 005 | S3 immutable manifests + Mongo CAS | Explicit durable acknowledgement; no shared NFS mount; EFS has convenient persistence but additional access/credential concerns | Checkpoint lag and restore time; revisit storage only with tenant isolation and durability proof |
| 006 | At-least-once SQS + transactional outbox | No dual-write gap; duplicates handled with leases and provider idempotency | Monitor backlog/reconcile; workflows may move to Step Functions/Temporal if complexity warrants |
| 007 | Private-by-default owner-only | Simpler ACL, safer beta; no teams or public exposure | Teams/public sharing require separate PRD, data migration and threat model |
| 008 | Separate registrable preview domain | Prevent user JS from reading platform cookies/same-origin API | New-tab default; iframe compatibility and cookie adapter proof required |
| 009 | JupyterLab, not custom notebook UI | Standard notebook experience and ecosystem; avoid implementing kernel messaging/UI from scratch | Custom durable contents manager needed; validate XSRF and streaming; revisit if product demands unified editor |
| 010 | Curated package proxy, no general internet | Limit SSRF/abuse and predictable cost; direct npm/pip internet easier but risky | Some packages unsupported; revisit policy by use case and threat model |
| 011 | Single region, cell-aware | Simpler single writer; regional DR with explicit fence | Add cells when capacity/blast radius requires; multi-region active-active deferred |
| 012 | OIDC+BFF opaque session | Avoid browser bearer token persistence; central revoke | Session DB overhead; optimize only with bounded revocation and fail-closed guarantees |
| 013 | OpenTofu + GitHub Actions OIDC | Reproducible infra and CI without static credentials | Provider/version compatibility and state security required |
| 014 | No warm reuse or process hibernation | Avoid cross-tenant residual state and security complexity | Cold startup cost; prewarm only unassigned clean tasks with secure binding proof |
| 015 | Export committed revision, not live disk | Reproducible, survives stopped runtime | Unsaved data excluded; show revision/time and request save before export |
| 016 | No app cookies in ordinary preview initially | Avoid proxy credential collisions; preserve Jupyter-specific cookie behavior through adapter | Auth-heavy sample apps limited; namespace cookie design required for P1 |
| 017 | Durable notebook Save via custom contents manager | User expects saved notebook survives crash; plain periodic scan insufficient | Python adapter must await exact revision commit, test UI behavior and conflicts |
| 018 | Task-minute quota with vCPU/GB-sec metering | Understandable free allowance, separate accurate cost telemetry | Reserve remaining budget conservatively; evaluate finer reservations and paid tiers |

## ADR review template

Context; constraints; options and evidence; selected decision; security and cost impact; migration/rollback; acceptance tests; owner; approval date; revisit trigger. Document changes under new ADR superseding prior record; do not silently rewrite rationale.
