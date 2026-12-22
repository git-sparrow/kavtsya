# Argent — Claude drives the app in the simulator (#79)

[Argent](https://github.com/software-mansion/argent) (Software Mansion) gives an AI assistant
direct control of the iOS simulator: boot a device, launch the app, read the screen, tap, type,
screenshot, record & replay flows, diff screenshots, and profile React Native. We use it for two
things, in priority order:

1. **The design iteration loop with Mari** — Claude edits a screen, opens it in the simulator,
   posts a screenshot; Mari judges. See [the Mari loop](#the-mari-design-loop--дизайн-цикл-з-мар%D1%96) below.
2. **Agent-driven E2E / visual checks** on the core flows (scan → Зернятко → fortune; Redemption) —
   complements the unit-test runner, does not replace it.

## What is installed (and how)

Local mode, same philosophy as our vendored skills — everything travels with the repo, no
per-machine global installs:

- **`@swmansion/argent`** pinned **exactly** (`0.35.0`, pre-1.0 API churn) in the root
  `devDependencies`. `pnpm install` is the whole setup on a fresh clone.
- **`.mcp.json`** (committed) registers the MCP server for Claude Code. It runs the project-local
  copy (`node node_modules/@swmansion/argent/dist/cli.js mcp`) — nothing machine-specific in it.
  Claude Code asks each user to approve the server on first use, and the session must be
  **restarted** after `pnpm install` for the `mcp__argent__*` tools to load.
  > Issue #79 originally called for gitignoring the MCP registration as "machine config". The
  > generated config turned out to be fully project-relative (and Argent's own team-setup guidance
  > says to commit it), so we commit it — the decision's real intent was "no per-machine steps",
  > and this is exactly that.
- **Skills** in `.agents/skills/argent-*` with `.claude/skills/` symlinks, tracked in
  `skills-lock.json` — the wizard followed our vendored-skills layout on its own.
- **Rule**: `.claude/rules/argent.md` (loaded for mobile work, see below). Since 0.35 it is only
  the "Argent is not installed" fallback: the usage guidance (tapping, device selection, skill
  routing) ships as the MCP server's own instructions, so it reaches every client that loads the
  server and needs no vendored file. The same release retired the `argent-environment-inspector`
  agent; `init` deletes the copy it shipped.
- **`.codex/config.toml`** is rewritten by `init` as well: it registers the same MCP server for
  Codex, inlines the rules file into `developer_instructions` (Codex has no always-on rules file),
  and writes a per-tool `approval_mode = "approve"` allowlist. That allowlist is Codex parity with
  the `"allow": ["mcp__argent"]` Claude already has in `.claude/settings.json` — not a new
  posture. `approve` there means *pre-approved*, not *asks for approval*: Codex accepts
  `auto | prompt | writes | approve` (read off the parse error from a deliberately bogus value, in
  an isolated `CODEX_HOME`, codex-cli 0.155.1, 2026-09-23), and `AppToolApproval::restrict_to` in
  `codex-rs/config/src/mcp_types.rs` makes `Approve` the identity of the restriction merge — it
  never adds an approval, while `Prompt` always wins. `init` round-trips the file through a TOML
  writer, so **comments in it do not survive** (verified by re-adding ours and re-running `init`
  on 0.25.2, 2026-09-23); document decisions about it here, not in the file.
- **`.argent/install.json`** records local mode so future `argent init` runs (and teammates') stay
  local.
- `pnpm-workspace.yaml → allowBuilds` approves Argent's native build scripts (node-pty,
  tree-sitter, webtransport) — without those entries pnpm skips the builds and the MCP server
  won't start.

**Pruned from the wizard's output** (restore any time by re-running
`./node_modules/.bin/argent init --local`): `argent-tv-interact` and `argent-macos-app-interact`
(no TV or Mac app, and none planned — Kavtsya is a phone app) and `.vscode/mcp.json` (gitignored anyway; nobody drives MCP from VS Code
here). Everything else the wizard ships is vendored.

That prune has to be **re-applied after each bump** — `argent init` restores the full wizard set,
including skills added since the last run. Prune the directory in `.agents/skills/`, its
`.claude/skills/` symlink, **and** its `skills-lock.json` entry; leaving the lock entry behind is
the failure mode that makes the set look tracked when it is not. `pnpm agents:check` now asserts
the prune outright (#263), so a forgotten re-prune fails the gate instead of silently widening
the vendored set — and it sweeps the routing in **both** vendored files, since 0.25 inlines the
same rules text into `.codex/config.toml`.

The rule is **scoped to mobile work**, and that too is re-applied after each bump. `init` writes
it with `alwaysApply: true`, which Claude Code ignores; a rule without `paths:` loads into every
session (checked 2026-11-16, code.claude.com/docs/en/memory). Replace that line with the `paths:`
list (`apps/mobile/**`, `docs/flows/**`) so API- and web-only sessions skip it; mobile sessions
still get it from a matching file read or the explicit read `AGENTS.md` asks for. `pnpm agents:check` asserts it (#430).

A few of the vendored skills are worth calling out, because what they are for is not obvious from
the name:

- **`argent-android-emulator-setup`** — the stack is iOS **and** Android (see `AGENTS.md`), so the
  emulator is a first-class target. It was pruned while #79 kept us iOS-first; that no longer
  holds.
- **`argent-settings-permissions`** — the app asks for camera (`expo-camera`, the CafeOwner scan
  flow) and notifications (`expo-notifications`). This is the only way to pre-authorize, deny, or
  reset those without walking the system Settings UI — including re-enabling one the user already
  denied, which iOS never re-prompts for.
- **`argent-screen-recording`** — mp4 of a flow. The Mari loop judges stills and screenshot diffs,
  but motion is the thing a still cannot show: the scan-success moment and the Ворожка reveal
  (#67) are both animations.
- **`argent-ios-device-setup` / `argent-ios-device-interact`** — a **cabled physical iPhone**, not
  a simulator (the pair arrived in 0.24 and was vendored on the 0.25.2 bump; see that release's
  notes). Kept rather than pruned because the two things we cannot judge on a simulator are
  exactly ours: a real camera reading a QR code, and push delivery. Hardware is app-scoped and
  much narrower — every interaction starts with `launch-app`, and `paste`, `settings-permissions`,
  `rotate`, `shake`, screen recording and every `debugger-*` / `*-profiler-*` / `native-*` tool do
  not exist there (per the vendored `argent-ios-device-interact` SKILL.md, "Only these exist:").

### Argent flows vs the Maestro gallery

We now have two flow systems, so keep the seam sharp rather than letting them drift into the same
job (`docs/flows/README.md` owns the Maestro side):

| | Argent e2e tests (`argent-create-e2e`, `argent-qa-e2e`) | Maestro (`apps/mobile/.maestro/`) |
| --- | --- | --- |
| Driven by | an agent, in-session | `capture.sh` / CI, headless |
| Good for | authoring and replaying a path while iterating; profiling A/B; regression evidence from acceptance criteria | the committed per-role screenshot gallery and E2E smoke suite |
| Lives in | `.argent/e2e/` (0.35 renamed flows to e2e tests; `.argent/flows/` is still read) | `apps/mobile/.maestro/` |

Rule of thumb: if a human will re-run it on a schedule, it belongs in Maestro. If an agent needs to
walk the same path twice in one session, record an Argent e2e test. **Do not port the gallery flows to
Argent** — duplicated E2E is exactly the "state in two places" debt the product principles rule
out.

**Telemetry is off for this project**, and the opt-out is committed: `.argent/config.json`
(`{ "telemetry": { "enabled": false } }`), written by
`./node_modules/.bin/argent init --local --no-telemetry` (0.22.1). It is a *project* opt-out, so it
travels with the repo — nobody has to remember `argent telemetry disable` on a fresh clone, and the
merge is restrictive, so no machine-level setting can turn it back on. `argent telemetry status`
then reports `source: config.json (project and global)`.

Unlike the skill prune above, this one **does not need re-applying after a bump**: verified on
0.25.2 (2026-09-23), 0.27.0 (2026-10-05) and 0.35.0 (2026-11-29) by running a plain `argent init --local` afterwards
and re-reading the file and `telemetry status` — both unchanged. Telemetry is on by the wizard
default otherwise, and excludes source code, paths, and tool inputs; 0.22 moved its transport
from PostHog to OpenTelemetry OTLP (v0.22.0 release notes, read 2026-09-23).

## Running a session

Prerequisites on the machine: macOS + Xcode (simulators), Node per root `package.json`.

```sh
pnpm db:up          # local Postgres
DEV_SIGN_IN_CODE=123456 pnpm dev:api # API on :3000 (runs migrations first)
pnpm dev:mobile     # Metro
```

For verification, [install and launch the standalone dev build](../.claude/rules/argent.md#own-your-devices-and-metro).
For quick UI checks on iOS, Expo Go 57 reached Kavtsya's home screen on 2026-12-12
([PR #552](https://github.com/git-sparrow/kavtsya/pull/552)). Expo Go 56 failed with
an SDK mismatch ([#221](https://github.com/git-sparrow/kavtsya/issues/221)). Use the
standalone build for native changes, native profiling and Google sign-in
(the app checks for `RNGoogleSignin` before showing the option, verified in
`apps/mobile/src/features/account/social-sign-in-native.ts` on 2026-12-22).

Then just ask Claude — the `argent-*` skills route the rest:

> "Boot an iPhone simulator, open the app, go to the scan screen and screenshot it."

Tips learned wiring this up (2026-07-10):

- **Pre-grant the camera in Expo Go** so the scan screen skips the permission prompt:
  `xcrun simctl privacy booted grant camera host.exp.Exponent`
- Expo Go's first-launch dev-menu sheet covers the app; Claude dismisses it by tapping outside the
  sheet (top of the screen), not "Continue".
- Expo Go's floating dev-tools button sits over the top-right corner, where the home screens put
  «Налаштування», and takes the taps meant for it. Turn it off with the "Tools button" switch in
  the dev menu before driving top-right controls (seen on Expo Go 57, 2026-12-12).
- `pnpm dev:api` and `pnpm dev:mobile` stay in the foreground until their server exits: start
  each in its own background command, and stop them with `pnpm dev:stop`. A command chained
  after one runs only once that server stops.
- For Expo Go, re-open the app with `open-url` and the `exp://` URL Metro prints.
- **Demo fixtures**: `pnpm db:seed-demo` (idempotent, additive, local dev DB only) creates/restores
  the defined demo world — run it after any `db:reset`, or before a session to pin the state.
  `pnpm db:seed-demo-fresh` truncates the data tables first (clears accreted junk from past runs).
  See `apps/api/scripts/seed-world.ts` for the full roster. Enter the email, tap
  «Продовжити з email» and type the local API’s `DEV_SIGN_IN_CODE` (`123456` above).
  For the two email-otp requests, see the [curl example](../.agents/skills/verify/SKILL.md#3-api-surface-curl-on-3000).
  The two accounts you reach most:
  - CafeOwner `demo.owner@kavtsya.test` — **Free** café «Кавярня «Демо»» (threshold 5, reward =
    безкоштовний напій); the Plan-gate pitch side.
  - Customer `demo.customer@kavtsya.test`, member code **`KAVA-2026`** (#21), balance one Зернятко
    short of the threshold — a single scan demos earn → redeem → Ворожка.
  - Also seeded: `pro.owner@` (Pro café + analytics history), `barista@` (rostered Barista),
    `new.owner@` / `new.customer@` (empty states) — see `seed-world.ts`.
- **Recorded Expo Go flows** (`.argent/flows/`, replay with `e2e-execute`): `customer-qr-screen` and
  `owner-to-scan-screen` walk from a fresh `open-url` to the respective screen. Prerequisites:
  stack running (`db:up` + `dev:api` + Metro), demo world seeded, simulator booted, the account
  named in the flow's `executionPrerequisite` signed in.

## The Mari design loop / Дизайн-цикл з Марі

**UA:** Марі, тепер можна дивитися на результат одразу, без ручного перезапуску застосунку.
Цикл такий: ти описуєш Клодові, що змінити на екрані (можна українською, як завжди) → Клод
редагує код → сам відкриває екран у симуляторі та надсилає скриншот → ти дивишся і кажеш, що
далі: «ще раз, але тепліший фон», «кнопку нижче», «покажи два варіанти». Якщо просиш кілька
варіантів — Клод може показати їх поруч (skill `argent-lens`) і ти просто обираєш. Нічого
встановлювати чи запускати не треба, крім самого застосунку — якщо він ще не запущений, Клод
запустить.

**EN summary:** Mari describes the change → Claude edits the screen → Claude opens it in the
simulator and posts a screenshot → Mari judges and iterates. `argent-lens` presents multiple
visual variants side-by-side for her to pick; `argent-screenshot-diff` guards refactors with
before/after comparisons. The scan-success moment and the Ворожка reveal (#67) are the screens
this loop is for.

## Updating Argent

Pre-1.0: pin exact, bump deliberately.

```sh
pnpm add -D -w -E @swmansion/argent@<version>
./node_modules/.bin/argent init --local   # refreshes skills/rules; re-prune, check skills-lock.json
```

**`argent init --local` is not optional.** The 0.15 → 0.16 bump (#104) changed only
`package.json` + the lockfile, so the vendored skills and `skills-lock.json` stayed pinned at
`v0.15.0` while the package ran 0.16 — four months of silent drift, caught only during the 0.20
bump. The package and the skills are one unit; move them together or the lockfile is lying.

After `init`, check the diff for every surface it rewrites: `.agents/skills/argent-*`,
`.claude/skills/` symlinks, `skills-lock.json`, `.argent/install.json`, `.codex/config.toml`, and
`.claude/rules/argent.md` (the always-on rule is regenerated, so tool-contract changes land there
— e.g. 0.20 made `stop-all-simulator-servers` take an explicit `devices: [...]` list, because one
tool-server is shared across agents and an unscoped call tears down other sessions' devices; 0.23
relaxed the tapping rule, because interaction tools now return the element tree alongside the
screenshot, so a tap no longer needs its own discovery call — that one is upstream's
"feat(mcp): auto-describe … + relaxed tapping rule", and it is the regenerated rule file, not this
doc, that binds agents). `init` also rewrites `.mcp.json` unformatted; `pnpm format` puts it back.

Bumping within 24h of an npm release trips pnpm 11's `minimumReleaseAge` quarantine — same trap
as the Expo track, and the same fix. See `docs/agents/dependency-updates.md`.
