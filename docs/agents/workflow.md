# Working with Claude Code and Codex

Either tool can implement or review. Both follow `AGENTS.md`, the domain docs and
the same PR gate. The default is one implementer followed by the other tool's
review; switch roles whenever useful.

## Repository setup

| Concern | Shared source | Claude Code | Codex |
| --- | --- | --- | --- |
| Project rules | `AGENTS.md` | `CLAUDE.md` imports it | Reads `AGENTS.md` |
| Project verification | `.agents/skills/verify/` | `.claude/skills/verify/SKILL.md` symlink | Repository skill discovery |
| Argent skills | `.agents/skills/argent-*/` | `.claude/skills/` symlinks | Repository skill discovery |
| Matt Pocock skills | `.agents/plugins/mattpocock-skills/` | Local plugin declared in `.claude/settings.json` | `.agents/skills/` symlinks to the same pin |
| Argent MCP | Local pinned dependency | `.mcp.json` | `.codex/config.toml` |
| Cloudflare MCP (read-only) | `mcp.cloudflare.com/mcp`, signed in per tool with Read scopes | `cloudflare` plugin in `.claude/settings.json` | `.codex/config.toml`; `execute` prompts every call |
| Argent rules | `.claude/rules/argent.md` | Claude rule file | Explicit read directed by `AGENTS.md` |

Keep model choices, account sign-in, credentials and personal permission settings
in each tool's user configuration. This repository config does not change the
application's AI provider or share subscription credentials between tools.

### Start a fresh checkout or worktree

1. Install the project prerequisites from `README.md`, then run
   `pnpm install --frozen-lockfile` from the checkout root.
2. Run `pnpm agents:check`. It checks the shared import, relative skill links,
   manifest coverage and matching Argent MCP commands.
   It requires neither an AI account nor a running simulator.
3. Open that checkout's root in the chosen client and complete its normal
   sign-in and workspace trust flow. Project Codex MCP settings require a trusted
   project. Global settings and tokens stay in the user's configuration.
4. For Claude's local plugin registration, follow the existing
   [first-run instructions](../../.agents/plugins/README.md#first-run-on-a-new-machine).
   Those instructions describe the versions tested there, not a Codex setup step.
5. Confirm that `verify`, Matt's `tdd`, `to-spec`, `handoff` and the Argent skills are in
   the client's skill list. Confirm that Argent MCP tools are exposed. Restart
   the client after setup if the additions have not appeared. A configuration
   file alone is not evidence of a successful MCP connection.
6. Before actual mobile work, read `.claude/rules/argent.md` and the applicable
   setup skill. Select a device only after coordinating ownership below.

**Done when** `pnpm agents:check` exits 0 and the client lists the skills and
Argent MCP tools from step 5.

## Skills and plugins per client

In Codex, invoke a discovered skill by its displayed name, for example
`$mattpocock-skills:tdd` or `$verify`. An isolated `skills/list` smoke check with
Codex CLI 0.160.0 on 2026-10-05 returned all 27 of Matt's skills with the
`mattpocock-skills:` prefix, despite their unprefixed `SKILL.md` names.
In Claude, use `/verify` or the plugin's canonical `/mattpocock-skills:tdd`.
For Matt's review, select it by full name: `mattpocock-skills:code-review` from
the repository skill list in Codex, or `/mattpocock-skills:code-review` in Claude.
A client's built-in review command is a different review. If a pinned skill
mentions a client-specific command, follow its intent using available tools,
report any unavailable capability, and leave the vendored copy unchanged.

`implement-spec` is pinned but **not adopted**. Each implementer works in its own
worktree, which needs `pnpm env:worktree` and `pnpm db:up` before any test: a
worktree without a `.env` nested inside the main checkout (such as
`.claude/worktrees/`) makes the API refuse to start rather than reach the main
checkout's database. Its close-out also asks for `code-review` by bare name, which in
Claude resolves to the built-in review rather than Matt's. Implement tickets one
at a time with `implement` or `tdd`, then run `mattpocock-skills:code-review`
explicitly.

Matt's `tdd` asks you to confirm the test seams with the user before writing a
test. On a `ready-for-agent` issue nobody is there to confirm: choose the seams
yourself and name them in the PR body, where the reviewer checks them.

The Expo plugin remains configured for Claude in `.claude/settings.json`. It is
not installed for Codex by this change. For Codex Expo work, use the shared Argent
workflow and the official Expo documentation route in
[llms-resources.md](llms-resources.md). Adding another plugin is a deliberate
dependency/configuration change, not a prerequisite for using both coding tools.

The existing GitHub `@claude` workflow remains as configured. Local Codex use does
not require a second GitHub AI workflow. Neither setup grants an agent permission
to merge or expands the task the user authorized.

## Taking turns: implementation and review

1. Start from an issue with acceptance criteria; follow `CONTRIBUTING.md` for
   branch naming and delivery. Record the issue, checkout path, branch and who
   currently owns edits in the task conversation.
2. The implementer edits and verifies the change. Before handing off, stop
   editing, commit intentional changes when ready, and identify any uncommitted
   work explicitly. Never stash, reset or overwrite unfamiliar changes.
3. Give the next tool the handoff below. The reviewer reads the actual diff
   against the base and checks the acceptance criteria and verification evidence.
   It starts read-only; transfer edit ownership explicitly before fixes. With
   `skills:cross-review` (from the `skills@git-sparrow` plugin) the edit owner
   runs the other engine (or both) as read-only reviewers and reads their
   reports from files, so the maintainer relays nothing.
4. Address valid findings, repeat affected checks, run `pnpm verify`, and inspect
   the current PR's CI. Merge only when separately authorized.

Record durable decisions in issues, commits, PRs and linked evidence. Chat history
and personal memory are not the handoff.

### Handoff template

Write it to a task-owned file, `handoff.md` in the task folder, and give the next
tool that path. Keep one current handoff per task: each change of ownership,
including the return, rewrites it. The vendored `handoff` skill can prepare it; link existing artifacts
instead of duplicating their content. Post an issue/PR comment only when the task
authorizes it.

```text
Task / issue / validation contract (link; each assertion: actor and state → action → expected response and data effects → evidence; blocking, and who may accept a gap):
Checkout path / branch / PR; base and head SHA for each PR (every PR in a stack):
Next role (review or implement) / current edit owner:
Changes and decisions (links):
Pending human decisions (policy, merge, risk acceptance, production access):
Issues discovered and not fixed:
Uncommitted or unrelated work to preserve:
Checks: exact command, commit tested, exit code; checks not run:
Runtime resources owned: database name, server ports, device ID, app/build:
Remaining work / known failures / next action:
```

Write the contract before implementation, in the issue or spec, and link it. The
receiver confirms the head SHA it read before acting on a handoff; a later head
makes the handoff, and any pass recorded in it, stale. Findings carry their
evidence: reproduced on the head (and on the base, for a claimed regression), or
marked unverified. Only the maintainer accepts a remaining gap or risk.

Exclude secrets, connection strings containing credentials, cookies and private
customer data. Record resource identifiers and environment-variable names instead.

## Working concurrently

**One active editor per checkout and per change set.** A PR, or a stack of PRs,
has one edit owner at a time; rebases and fixes go through that owner. Reviewers
work read-only and may run in parallel. Use a separate branch and worktree for each
independent implementation. Do not switch branches in another tool's working
directory. Git's worktree documentation is linked below; a typical setup is:

```sh
git fetch origin
git worktree add -b feat/issue-123 ../kavtsya-issue-123 origin/main
cd ../kavtsya-issue-123
pnpm install --frozen-lockfile
pnpm env:worktree
pnpm agents:check
```

Choose a unique task branch, and put the worktree you implement in beside the main
checkout (`../kavtsya-<slug>`): macOS purges `/tmp`, which deletes a worktree there
and leaves its branch locked until `git worktree prune`. A new worktree starts without dependencies,
ignored environment files or generated native builds: provision each one it
needs; `pnpm env:worktree` writes its `.env` from the main checkout's.

Worktrees separate source edits and, through `DB_PORT`, Postgres. Agree on the
other runtime resources before starting services or checks:

| Resource | Policy |
| --- | --- |
| API test database | Each checkout runs its own Postgres via `DB_PORT`; one test run at a time per checkout. |
| Development database | Each checkout runs its own Postgres via `DB_PORT`. Never reset or seed another checkout's. |
| API / Metro | Each checkout's own, on ports no other checkout uses (`PORT=3001 pnpm dev:api`, `pnpm dev:mobile --port 8082`). |
| Simulator / emulator | Each agent's own, created for its task: `.claude/rules/argent.md`, "Own your devices and Metro". |

The test harness reads `TEST_DATABASE_URL` in
`apps/api/test/helpers/testDb.ts`. Its `fileParallelism: false` setting coordinates
files within a run; it is not a cross-agent lock. Do not run simultaneous suites
against one database. `pnpm db:up` starts the checkout's own `db` service: Compose
names the container and data volume after the checkout folder and publishes
`DB_PORT` (5432 when unset) from the checkout's `.env`. Both outlive the folder, so
run `docker compose down -v` in a worktree before removing it by hand;
`pnpm git:prune-merged --apply` does this for you.

`pnpm dev:api` and `pnpm dev:mobile` record the server's process group in the
checkout's gitignored `.dev/`; `pnpm dev:stop` stops what that checkout recorded
and nothing else. Record ownership in the handoff and release it
when done. After a PR merges, run `pnpm git:prune-merged` from the main checkout:
it lists each local branch with a keep or prune decision, and `-- --apply`
removes the merged branches with their worktrees, each worktree's recorded dev
servers and its Postgres (`docker compose down -v`; a worktree stays, with the
reason, when either fails or
when another checkout shares its Compose project name). It
keeps any worktree that holds uncommitted, untracked or non-build ignored files,
including a `.env` that differs from what `pnpm env:worktree` would write. Stop only task-owned processes (`pnpm dev:stop`) and Argent device servers, naming the
devices used. Never run a machine-wide cleanup or `db:reset` as handoff housekeeping.

## Maintenance and verification sources

Run `pnpm agents:check` after any skill/configuration update. `pnpm verify` includes
it, and CI runs it explicitly. Preserve upstream skill contents and the manifest
pin; update only the symlinks when manifest membership changes.

Documented contracts checked on **2026-09-19**:

- [OpenAI: AGENTS.md discovery](https://learn.chatgpt.com/docs/agent-configuration/agents-md).
- [Claude: shared instructions via import](https://code.claude.com/docs/en/memory#import-additional-files).
- [OpenAI: skill discovery and symlink support](https://learn.chatgpt.com/docs/build-skills).
- [OpenAI: project MCP configuration](https://learn.chatgpt.com/docs/extend/mcp?surface=cli).
- [OpenAI: project custom agents](https://learn.chatgpt.com/docs/agent-configuration/subagents).
- [OpenAI: app-server skill listing](https://learn.chatgpt.com/docs/app-server).
- [Git: worktrees](https://git-scm.com/docs/git-worktree).

The setup checker validates repository structure; it does not prove login,
subscription access, mobile builds, runtime behavior or client skill discovery.
Record actual smoke-check commands and isolation conditions in the setup PR.
