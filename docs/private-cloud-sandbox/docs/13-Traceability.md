# 13 — Requirements traceability and acceptance ledger

Every P0 requirement maps to design sections and test evidence in doc 07. Status is NOT RUN for all; no software or infra has been built by this blueprint. Replace evidence with staging report URL, SHA, date, approver and result.

| Requirement | Design ownership | Test IDs | Gate |
|---|---|---|---|
| R-01 | Identity/API, LLD §1, security §2 | T01,T02 | NOT RUN |
| R-02 | API list + web dashboard | T02,T06 | NOT RUN |
| R-03 | Catalog, doc 11 | T03 | NOT RUN |
| R-04 | Create saga, LLD §2 | T03,T04,T23 | NOT RUN |
| R-05 | Lifecycle/worker/reconcile | T04,T05,T16,T23 | NOT RUN |
| R-06 | Workspace + IDE, LLD §3,7 | T06,T12,T24 | NOT RUN |
| R-07 | Agent commands, doc 11 | T03,T07 | NOT RUN |
| R-08 | Realtime protocol/PTY | T08,T21 | NOT RUN |
| R-09 | Preview gateway, LLD §6 | T09,T19,T25 | NOT RUN |
| R-10 | Notebook adapter, doc 11 | T10,T25 | NOT RUN |
| R-11 | Registry gateway, security §3 | T11 | NOT RUN |
| R-12 | Workspace durability, LLD §3 | T12,T05,T10 | NOT RUN |
| R-13 | Export and lease/GC | T13,T24 | NOT RUN |
| R-14 | Delete and tombstone | T14,T05,T26 | NOT RUN |
| R-15 | Quota, LLD §4, doc 12 | T15,T20 | NOT RUN |
| R-16 | Idle/watchdog, LLD §4 | T16,T23 | NOT RUN |
| R-17 | Threat model, privacy, UX | T17,T19,T22,T24,T25 | NOT RUN |
| R-18 | Infra/runbook/quality | T18,T20,T21,T26 | NOT RUN |
| R-19 | P1 roadmap | future acceptance | DEFERRED |
| R-20 | P2 roadmap | future acceptance | DEFERRED |

## Cross-cutting release matrix

| Gate | Evidence required | Owner role | Status |
|---|---|---|---|
| Isolation | real AWS adversarial tests, independent penetration review | Security | NOT RUN |
| Durability | save crash-boundary tests, restore drill, manifest integrity | Storage lead | NOT RUN |
| Performance | p95 metrics and 300 runtime soak | SRE | NOT RUN |
| Cost | regional quotes, budget caps, actual metering reconciliation | FinOps | NOT RUN |
| Accessibility | keyboard, screen-reader, browser matrix | UX/QA | NOT RUN |
| Privacy | terms, deletion and retention review | Legal/privacy | NOT RUN |
| Operations | alarms, rollback, DR, on-call | SRE | NOT RUN |

## Open issues register

O-01 Fargate profile and launch latency/cost; O-02 no-role network isolation and endpoints; O-03 Jupyter durable adapter and cookie/XSRF; O-04 preview browser support; O-05 physical storage/GC throughput; O-06 backup consistency watermark/DR; O-07 quotas and residency; O-08 exact dependency versions and licenses; O-09 safe filesystem helper portability; O-10 support/abuse policy. Each must be assigned, resolved or explicitly scoped before GA; no exception for isolation and durability correctness.
