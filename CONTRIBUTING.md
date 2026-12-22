# Contributing to Kavtsya (Кавця)

Thanks for helping out. This is a small monorepo (`apps/mobile` + `apps/api` +
`apps/web` + `packages/shared`) with a deliberately simple, strict workflow. Read this once;
it's short.

## The one rule: everything lands via a Pull Request

**No one commits directly to `main` — not features, not fixes, not docs, not the
maintainer.** `main` is always releasable, and every change gets a second pair
of eyes (human or CI) before it merges.

A local `pre-push` hook (`.husky/pre-push`, installed automatically by
`pnpm install`) refuses a direct push to `main`. GitHub branch protection
requires `ci` before a merge but exempts admins, so for the maintainer the hook
is the guard against a direct push. Please don't route around either.

## The lockfile guard

The same hook also refuses to push a broken `pnpm-lock.yaml`, because it's the
one tracked file nothing else checks — it's in `.prettierignore`, and unlike a
`.ts` file, conflict markers in it don't break `tsc`, ESLint, or Prettier. pnpm
compounds this by *hiding* the damage: it prints `Merge conflict detected in
pnpm-lock.yaml and successfully merged`, silently picks a side, and lets a
corrupt lockfile look healthy until CI fails with a confusing version mismatch.

Two things are checked, and both point you at the fix:

1. **Conflict markers**, in every commit you're pushing — not just the tip, so a
   broken intermediate commit can't slip through and poison `git bisect`.
2. **Drift** between the lockfile and the `package.json` files
   (`pnpm install --frozen-lockfile --lockfile-only` — the same check CI runs).

If you hit the first one, don't hand-edit the markers out. Regenerate from a
clean base and amend the offending commit:

```sh
git checkout origin/main -- pnpm-lock.yaml
pnpm install --lockfile-only
```

`git push --no-verify` overrides both, same as the direct-push guard. Note the
drift check reads the registry, so an offline push can land there too.

## Workflow

1. **Branch off `main`.** Name it by intent:
   - `feat/<slug>` — new capability
   - `fix/<slug>` — bug fix
   - `chore/<slug>` / `docs/<slug>` / `refactor/<slug>` — everything else

   The pre-push hook rejects any other prefix.

   ```sh
   git switch main && git pull
   git switch -c feat/short-description
   ```

2. **Make the change.** Match the surrounding code. Use the domain glossary in
   [`GLOSSARY.md`](GLOSSARY.md) exactly — **Зернятко** not "point/stamp",
   **CafeOwner** not "owner", **Purchase** not "transaction", **Ворожка** for
   the coffee fortune. Product bar and priorities live in
   [`PROJECT_BRIEF.md`](PROJECT_BRIEF.md) and [`AGENTS.md`](AGENTS.md).

3. **Run the gate locally before you push:**

   ```sh
   pnpm verify   # agent setup + dependency graph + typecheck + lint + format:check + web build + full test suite
   ```

   The API suite needs Postgres — `pnpm db:up` first (see below). This is the
   local gate; CI also runs Expo Doctor; a web-only PR skips it and runs only the web tests. Check the actual PR checks before merging.

4. **Push your branch and open a PR:**

   ```sh
   git push -u origin HEAD
   gh pr create        # or use the GitHub UI
   ```

5. **CI must be green and the branch up to date with `main` before merge.**
   The `ci` check gates merges; `e2e-android` is advisory until promoted (the bar is in
   `docs/flows/README.md`, "In CI"). After the last push or base
   change, confirm a run actually started for the new head.
   Address review comments by pushing more commits to the same branch.

Open independent fixes as separate PRs off `main`. Stack a PR on another only when
it needs that PR's code, and say so in its description. Merge a stack bottom-up;
after a squash merge, rebase the next PR with
`git rebase --onto origin/main <old parent head>` and retarget it to `main`.

## Commits

Conventional-commit style, matching the existing history:

```
feat(api): surface today's Ворожка pool count on /health (#116)
fix(mobile): …
chore: …
```

Reference the issue (`#123`) in the subject or body. Keep the body to *why*, not
*what* — the diff already says what.

## Local setup

```sh
pnpm install          # also installs the husky hooks
pnpm db:up            # Postgres in Docker for the API + tests
pnpm migrate          # apply migrations
pnpm dev:api          # Hono API
pnpm dev:mobile       # Expo (mobile)
```

If Postgres won't start after its major version changes, see the note on resetting
the volume under Setup in [README.md](README.md).

Issues are tracked in [GitHub Issues](https://github.com/git-sparrow/kavtsya/issues);
labels and triage are described under `docs/agents/`.

## Navigating the API

[`apps/api/src/index.ts`](apps/api/src/index.ts) starts the HTTP server and passes
infrastructure such as the database, clock, auth and push provider to
[`createApp`](apps/api/src/app.ts), which installs middleware and registers the
routes. For example, `POST /api/purchases` goes through
[`src/routes/purchases.ts`](apps/api/src/routes/purchases.ts), which parses the
request, calls `issuePurchase` in [`src/purchases.ts`](apps/api/src/purchases.ts)
and maps the result to an HTTP response.

Scheduled jobs and migration entrypoints live in
[`apps/api/scripts/`](apps/api/scripts/). The
[`prune-push-receipts` job](apps/api/scripts/prune-push-receipts.ts) sets up the
database and push provider and calls
[`prunePushReceipts`](apps/api/src/push-receipts.ts). The production
[`scripts/build.ts`](apps/api/scripts/build.ts) bundles the server and the
listed scripts into `dist/<name>.mjs`, including `dist/index.mjs` and
`dist/prune-push-receipts.mjs`, which the API and cron service run respectively.

Put HTTP handling in `src/routes/`, job startup and cleanup in `scripts/`, and
domain operations in `src/`, including reusable logic with a single scheduled
caller. Keep infrastructure adapters with the provider they wrap and pass their
dependencies in at the entrypoint. See the [deployment guide](docs/deploy.md)
and [coding standards](CODING_STANDARDS.md).

## Tests

- Prefer test-first at the seams (there's a `/tdd` workflow skill).
- API tests run against a **real** Postgres (no mocks) and drive the app through
  the HTTP seam — see `apps/api/test/`.
- CI also runs `bash scripts/backup/integration.sh` with Docker for the backup
  and isolated restore round trip. This check is outside `pnpm verify`.
- Run a single file while iterating; run the full suite (`pnpm verify`) before
  pushing.

Questions? Open an issue or a draft PR and ask there.

## Working with Claude Code and Codex

Both tools follow [`AGENTS.md`](AGENTS.md) and the same PR/verification rules.
Read [`docs/agents/workflow.md`](docs/agents/workflow.md) for setup, skill discovery,
implement/review handoffs and concurrent worktree/database/device ownership.
Run `pnpm agents:check` after changing agent configuration or vendored skill links.
