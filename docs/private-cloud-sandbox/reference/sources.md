# Primary documentation and verification references

Reviewed 29 November 2026 for design context. These sources establish general capabilities, not a claim that the proposed architecture has been deployed or validated. Recheck versions, availability, regional support, pricing and API constraints at implementation.

- **S01 — CodeSandbox**: https://codesandbox.io/ and https://sandpack.codesandbox.io/docs — product inspiration and browser-based template/preview alternative. No proprietary implementation inferred.
- **S02 — AWS ECS Fargate security**: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/security-fargate-ec2.html and https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-security-considerations.html — task isolation and shared task boundary.
- **S03 — Task roles and execution roles**: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task-iam-roles.html and https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_execution_IAM_role.html — separate agent vs application credentials.
- **S04 — ECS networking and ECR endpoints**: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-task-networking.html and https://docs.aws.amazon.com/AmazonECR/latest/userguide/vpc-endpoints.html — awsvpc ENIs and private image pulling.
- **S05 — Task definitions/storage**: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_definition_parameters.html and https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-task-storage.html — supported parameters, ephemeral storage and stop timeout.
- **S06 — Kubernetes tenancy alternative**: https://kubernetes.io/docs/concepts/security/multi-tenancy/ and https://gvisor.dev/docs/architecture_guide/intro/ — isolation tradeoffs.
- **S07 — Jupyter Server security**: https://jupyter-server.readthedocs.io/en/stable/operators/security.html — Jupyter auth, authorization and kernel/terminal channels.

## Implementation reference reading (verify at kickoff)
- MongoDB transactions: https://www.mongodb.com/docs/manual/core/transactions/ ; indexes: https://www.mongodb.com/docs/manual/indexes/
- AWS ECS API RunTask: https://docs.aws.amazon.com/AmazonECS/latest/APIReference/API_RunTask.html
- AWS S3 conditional writes: https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html
- AWS pricing: https://aws.amazon.com/fargate/pricing/ ; calculator: https://calculator.aws/
- OpenTofu: https://opentofu.org/docs/ ; GitHub Actions OIDC: https://docs.github.com/en/actions/security-for-github-actions/security-hardening-your-deployments/about-security-hardening-with-openid-connect
- OpenAPI: https://spec.openapis.org/oas/v3.1.0 ; Problem Details RFC 9457: https://www.rfc-editor.org/rfc/rfc9457
- OWASP ASVS: https://owasp.org/www-project-application-security-verification-standard/ ; WSTG: https://owasp.org/www-project-web-security-testing-guide/
- Monaco: https://microsoft.github.io/monaco-editor/ ; xterm: https://xtermjs.org/ ; JupyterLab: https://jupyterlab.readthedocs.io/ ; nbformat: https://nbformat.readthedocs.io/
- WCAG 2.2: https://www.w3.org/TR/WCAG22/
