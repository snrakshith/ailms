# Sandbox runtime gateway

The private-cloud blueprint in [private-cloud-sandbox](private-cloud-sandbox/README.md) is the target architecture. The Daytona integration described below is a prototype and does not implement the blueprint's Fargate isolation, durable S3 revisions, or private preview architecture. Do not treat it as the blueprint's production implementation.

The built-in Daytona adapter supports registry dependencies per project. Configure the API with a server-side `DAYTONA_API_KEY` and `DAYTONA_SANDBOX_SNAPSHOT` naming a private, non-root Linux snapshot with Node 22.12+, npm, curl, Python 3 and JupyterLab. Configure the Vite allowed host for your provider preview domain using `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS` in that snapshot. The Daytona deployment must support domain allowlists and signed previews. A run uploads the saved files to a fresh sandbox, installs the project's package.json with npm and runs its start script. The registry resolves scoped names, versions, tags and transitive dependencies. Packages that require external downloads or system libraries depend on the snapshot and network policy. Console runs release their sandbox on exit. Private preview sessions expire after 15 minutes.

The API never runs learner code. Configure `SANDBOX_RUNTIME_URL` and `SANDBOX_RUNTIME_TOKEN` with a managed isolated-runtime gateway.

For the direct Daytona path, build the supplied `docker/daytona-workspace.Dockerfile`, publish the resulting image to your private registry and create the named Daytona snapshot from it. The direct adapter takes precedence when `DAYTONA_API_KEY` is configured.

The gateway must require the bearer token and provide:

- `POST /v1/sessions` accepting `{ environment, files, sessionId? }` and returning `{ id, expiresAt? }`.
- `POST /v1/sessions/:id/execute` accepting `{ environment, files }` and returning `{ stdout, stderr, exitCode, previewUrl?, jupyterUrl? }`.

It must create an unprivileged ephemeral runtime per session, apply CPU/memory/disk/PID/time limits, block general outbound traffic, permit only approved registry access, and return preview/Jupyter URLs through an authenticated proxy. Never mount host paths, inject platform credentials, or expose container ports directly.
