# Coding standards

Reviewers, human or agent, apply these during code review. This file holds only **judgement calls**. Anything a tool can check belongs in ESLint, TypeScript, a test or CI, and the reviewer skips findings those tools already report.

Report a finding only when it meets the validity test in [`docs/agents/workflow.md`](docs/agents/workflow.md#taking-turns-implementation-and-review), step 4.

## Also apply

- `AGENTS.md`, **Product principles**: a breach of the **non-negotiable floor** is a hard violation.
- `AGENTS.md`, **Working agreement**, "Keep it simple": flag added comments, docs or lines that restate code, issue history or another file.
- `GLOSSARY.md`: domain terms in identifiers, user-facing copy and comments.
- `docs/adr/`: a diff that contradicts an accepted ADR without superseding it.

## Rules

### Kept promises

A **stated guarantee** is an ADR, doc comment or code comment that promises behaviour, such as "never blocked", "sent at most once a day" or "only the owner can confirm".

- **Look for:** a diff that changes, or fails to deliver, behaviour a guarantee describes. This includes widening who can reach a guarded code path.
- **Fix:** restore the promised behaviour, or change the governing ADR or comment on purpose and say why in the diff. Either way, a test asserts the behaviour the guarantee now states.
- **Why:** #253, #251, and the PR #275 and PR #77 reviews.

### Async results applied to the state they started from

- **Look for:** async work whose result lands after the user or the app has changed the state it was started from, and then overrides that change. The work may be an animation end, a timer, a resolved request or a poll. Overriding means dismissing, clearing, navigating, writing or showing again.
- **Fix:** tie the result to the state it started from. Key the component by that state, cancel the work on change or unmount, check `finished` or a token before acting, or record the local change (for example, the dismissed id) so a stale result cannot undo it.
- **Why:** PRs #279 and #236.

### Attempt limits for typed secrets

- **Look for:** a code, PIN or password a person types without a server-side attempt limit per account or address.
- **Fix:** enforce the limit in shared storage so it survives restarts and holds across API instances. See `apps/api/src/sign-in-limits.ts` (PostgreSQL-backed reservations checked 2026-12-22).
- **Why:** the #551 audit.

### Account linking by email

- **Look for:** an identity linked to an existing account by matching email outside the conditions in [ADR 0021](docs/adr/0021-passwordless-sign-in.md), or a first email verification that leaves unproven identities or sessions active.
- **Fix:** link only when both sides verify the email and ADR 0021 accepts the provider's verification for that address. It accepts Apple's for any domain and Google's only for Gmail, Googlemail and Workspace. Otherwise decline the link and ask for an email code. A new provider needs its own entry in the ADR first. Revoke unproven identities and sessions on first verification. See `mapProfileToUser` in `apps/api/src/auth.ts` and `apps/api/src/social-sign-in.ts`.
- **Why:** #560.

### API changes and installed builds

- **Look for:** an API change that the latest released mobile build cannot work with, such as a new required field, a removed or renamed response field, or a tighter input format. The API deploys on merge; installed apps update later, or never.
- **Fix:** keep the old behaviour working alongside the new one. Otherwise name in the PR's **Merge Danger** the build that must ship first, with the maintainer's agreement.
- **Why:** #606 moved sign-in codes from six digits to eight, and email sign-in stopped on every installed build when the API deployed.
