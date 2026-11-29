# Sandbox runtime gateway

The API never runs learner code. Configure `SANDBOX_RUNTIME_URL` and `SANDBOX_RUNTIME_TOKEN` with a managed isolated-runtime gateway.

The gateway must require the bearer token and provide:

- `POST /v1/sessions` accepting `{ environment, files, sessionId? }` and returning `{ id, expiresAt? }`.
- `POST /v1/sessions/:id/execute` accepting `{ environment, files }` and returning `{ stdout, stderr, exitCode, previewUrl?, jupyterUrl? }`.

It must create an unprivileged ephemeral runtime per session, apply CPU/memory/disk/PID/time limits, block general outbound traffic, permit only approved registry access, and return preview/Jupyter URLs through an authenticated proxy. Never mount host paths, inject platform credentials, or expose container ports directly.
