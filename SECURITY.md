# Security policy

## Supported version

Security fixes apply to the current release on the default branch.

## Reporting a vulnerability

Please use GitHub's private vulnerability-reporting or Security Advisory route when it is available for this repository. Do not publish live credentials, private images, session material or an exploitable production URL in a public issue.

If private reporting is unavailable, open a public issue containing only a short description that a security problem exists and ask for a private contact route. Do not include reproduction secrets or sensitive user data.

## Deployment boundary

This repository is an integration pattern, not a hosted service. Every installer is responsible for the security of the portal into which it is merged.

Before deployment:

- connect both image routes to the portal's real server-side authentication;
- confirm unauthenticated upload and retrieval return `401`;
- keep the R2 bucket private;
- use a bucket-scoped Object Read & Write token;
- store all R2 credentials in protected server environment variables;
- enable the ten-day lifecycle rule for the `images/` prefix;
- protect the companion portal itself with authentication;
- inspect saved threads, sync and memory for accidental image data;
- test provider failure and retry without silently dropping an attachment.

The included adapter deliberately fails closed when production authentication has not been connected. Do not weaken that behaviour for convenience.

## If a credential leaks

1. Revoke or rotate the exposed R2 credential immediately.
2. Review R2 object activity and remove unexpected objects.
3. Check deployment logs and repository history for further exposure.
4. Replace the server environment values and redeploy.
5. If a portal session secret was exposed, rotate it and invalidate existing sessions.

