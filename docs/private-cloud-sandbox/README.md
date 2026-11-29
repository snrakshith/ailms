# Private Cloud Sandbox — engineering blueprint

**Version:** 1.0 | **Status:** proposed design, not deployed | **Date:** 29 November 2026

A CodeSandbox-inspired private cloud IDE for authenticated users. This package is a design and implementation reference, not a clone of CodeSandbox's proprietary implementation, nor a working product. It targets a TypeScript-first MERN control plane and AWS isolated execution. All numerical limits and SLOs are proposed launch targets, subject to load, cost, security and usability validation.

## Reading order

| File | Use | Primary audience |
|---|---|---|
| [01 PRD](docs/01-PRD.md) | Goals, user flows, feature acceptance, scope | Product, UX, engineering |
| [02 HLD](docs/02-HLD.md) | Architecture, boundaries, data flows, sizing, alternatives | Architects, leads |
| [03 LLD](docs/03-LLD.md) | Modules, algorithms, persistence, protocols, failures | Developers |
| [04 Technical specification](docs/04-Technical-Specification.md) | Stack, monorepo, frontend/backend/runtime and build steps | Developers |
| [05 AWS infrastructure](docs/05-AWS-Infrastructure.md) | AWS layout, IaC, deployment, recovery, capacity | Platform/SRE |
| [06 Security and threat model](docs/06-Security-Threat-Model.md) | Hard isolation, abuse, access, release controls | Security, engineering |
| [07 Quality and release](docs/07-Quality-Release.md) | Tests, gates, acceptance, CI/CD | QA, SRE |
| [08 Operations runbook](docs/08-Operations-Runbook.md) | Metrics, incidents, backup, DR, support | On-call |
| [09 Implementation roadmap](docs/09-Implementation-Roadmap.md) | Ordered tasks, dependencies, gates | Delivery team |
| [10 ADRs](docs/10-Architecture-Decisions.md) | Tradeoffs and decision triggers | Architects |
| [11 Templates and runtime](docs/11-Templates-Runtime.md) | Starter files, behavior, notebook execution | Runtime engineers |
| [12 Cost and capacity](docs/12-Cost-Capacity.md) | Workload models, unit economics, budget gates | Engineering, FinOps |
| [13 Traceability](docs/13-Traceability.md) | Requirements-to-verification map | QA, product |
| [API contract](contracts/openapi.yaml) | OpenAPI 3.1 public API baseline | API consumers |
| [Realtime protocol](contracts/realtime-protocol.md) | WS and runtime tunnel contract | Gateway engineers |
| [Data contract](contracts/data-model.md) | MongoDB indexes and persistence | Backend engineers |
| [Package validation](reference/package-validation.md) | Artifact checks and counts | All |
| [Sources](reference/sources.md) | Primary documentation and evidence | All |

The `diagrams/` directory contains standalone SVG architecture and sequence diagrams (view in browser). Markdown is the canonical, editable source format. Contract files are starting specifications: regenerate clients and validate compatibility in CI before implementation.

## Non-negotiable design rules

- Every sandbox belongs to exactly one authenticated owner at launch; private by default and always private in v1. No sharing or anonymous execution.
- One running sandbox = one Fargate task; no two tenants share a task. The task, including its agent, is untrusted from the platform perspective. No task IAM role, privileged container, host mount, public IP or direct path to databases/control APIs.
- Acknowledged IDE saves are durable. Terminal-generated files and notebook writes outside explicit Save are checkpointed best-effort; uncommitted work can be lost if a task disappears. No promise of process-memory persistence.
- MongoDB is the control-plane authority; S3 holds immutable workspace blobs/manifests; Redis is disposable. All transitions and writes are fenced by generation and revision. Queues are at-least-once.
- Preview uses a different registrable domain and short-lived, owner-authorized session. User code is never executed on the app origin or trusted API process.
- Production release requires independent penetration testing, recovery drills, operational acceptance, AWS quota validation and performance/cost proof. A detailed blueprint is not certification of production readiness.

## Illustrative navigation

```text
Sign in → My sandboxes → Choose template → Name → Create → Start
  → IDE / JupyterLab → Edit → Save → Run → Private preview / Terminal
  → Stop (checkpoint) → Resume (new task, restored files) → Export / Delete
```

## Terminology

**Sandbox**: durable project identity and metadata. **Runtime**: ephemeral isolated compute instance. **Generation**: monotonically increasing launch fence. **Revision**: monotonically increasing committed workspace version. **Cell**: a bounded AWS deployment unit, with its own runtime capacity and gateways. **Owner**: application identity mapped from OIDC issuer + subject. **Checkpoint**: manifest commit, not VM memory snapshot. **P0**: mandatory launch scope; **P1/P2**: subsequent investment, never deferred safety requirements.
