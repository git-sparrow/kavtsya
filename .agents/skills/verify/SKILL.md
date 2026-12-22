---
name: verify
description: Verify a change in Kavtsya before a commit or PR. Run the static gate, then check the changed behavior through the API or mobile app. Argent is the current method for interactive mobile checks.
---

# Verify a change in Kavtsya

Two distinct layers. The local gate runs on every slice before
commit; runtime verification drives the actual surface the diff touches.

## 1. Static gate (always, before commit/PR)

```sh
pnpm verify
```

One root script = `agents:check && encoding:check && deps:check && typecheck && lint && format:check && web build && test`
(`typecheck`/`test` fan out with `pnpm -r`; `lint` is one repo-wide eslint) —
also run in `.github/workflows/ci.yml`. CI additionally runs Expo Doctor, and on a
web-only PR (`scripts/ci/changed-scope.mjs`) skips Expo Doctor and `pnpm test`, and runs only `pnpm --filter @kavtsya/web test`. Green
gate ≠ verified — exercise the changed surface next. For agent setup changes,
that means configuration/skill discovery, not an unrelated simulator run.

To fix `format:check`, run the root `pnpm format`, never `prettier` from a package
directory: Prettier reads `.prettierignore` only from where it runs, so a package-level
run reformats generated files (checked with `prettier --file-info` on Prettier 3.9.10,
2026-11-25).

**Read the gate's own exit code.** Run it directly and inspect the tool's exit
code; do not infer success from the last line of a piped log.

Before tests, follow `docs/agents/workflow.md`: use a task-owned
`TEST_DATABASE_URL` or serialize runs against the shared test database. A second
agent must not reset that database or run its suite concurrently.

## 2. Bring up the stack

```sh
pnpm db:up             # local Postgres (docker compose); needs Docker running: open -a Docker
pnpm migrate           # apply schema changes before seeding
pnpm db:seed-demo      # idempotent demo world (additive; safe to re-run mid-demo)
# pnpm db:seed-demo-fresh   # wipe data tables then reseed — clears accreted junk
DEV_SIGN_IN_CODE=12345678 pnpm dev:api # API on :3000 (PORT=3001 for another) — runs migrations first (predev)
pnpm dev:mobile        # Metro on :8081 (--port 8082 for another; only needed for mobile surfaces)
pnpm dev:stop          # when done: stops the servers this checkout started, and only those
```

Choose an account for the scenario from the [demo fixture guide](../../../docs/argent-howto.md#running-a-session)
or the [full seed roster](../../../apps/api/scripts/seed-world.ts).

## 3. API surface (curl on :3000)

With the local API started as above, request a code and exchange it for a
session cookie. A new address creates an account on successful verification.

```sh
curl -fsS -o /dev/null http://localhost:3000/api/auth/email-otp/send-verification-otp \
  -H 'content-type: application/json' \
  -d '{"email":"demo.customer@kavtsya.test","type":"sign-in"}' &&
curl -si http://localhost:3000/api/auth/sign-in/email-otp \
  -H 'content-type: application/json' \
  -d '{"email":"demo.customer@kavtsya.test","otp":"12345678"}' \
  | grep -i '^set-cookie'
# then: curl -s http://localhost:3000/api/me/balances -H "cookie: <that cookie>"
```

Reuse the cookie across checks. Even with `DEV_SIGN_IN_CODE`, sends are
limited to one every 30 seconds and five per rolling hour per address.

## 4. Mobile verification

1. Confirm that the running build contains the change. Set up the required
   sign-in state and, when signed in, confirm the account role and starting data.
2. Exercise the changed behavior and assert the expected UI and data effects where
   relevant. For example, a Purchase check can assert the Ukrainian confirmation
   text and the Customer's resulting Зернятко balance.
3. Capture evidence for each assertion, such as a screenshot for visible output or
   a state read for a data change. Report the build, device, starting account
   state, and the flow or check used. State what the evidence covers,
   its limitations, and which known gaps remain unchecked.

Before running a mobile check, follow the
[resource ownership rules](../../../docs/agents/workflow.md#working-concurrently)
and select the demo fixtures from the guide in section 2. For the Maestro gallery
and regression flows, follow the [standalone dev-build workflow](../../../docs/flows/README.md#layer-2--the-gallery-deterministic-screenshots).

### How to run an interactive check with Argent

Read `.claude/rules/argent.md` (the shared Argent rules), then the relevant
setup and UI skills. Use Argent MCP tools for discovery, navigation, screenshots
and permissions. Do not copy simulator IDs or assume another session's app mode.

- On iOS Simulator, run `pnpm sim:pin-keyboard [UDID]` before the first typed
  input. See the [keyboard notes](../../../docs/flows/README.md#writing-flows-against-this-app).
- Prefer an existing [Maestro flow](../../../docs/flows/README.md) when it matches the
  acceptance criteria; verify its account, app and device prerequisites before replay.
- For any other runtime check, read [`docs/argent-howto.md`](../../../docs/argent-howto.md)
  and check the flow's prerequisites first.
- For camera access, use `argent-settings-permissions` as directed by that skill.
- **Observe device storage** (SecureStore) from the JS runtime with
  `debugger-evaluate`. The read is async, so park the result in a global with one
  call, then read the global with a second:
  `globalThis.expo.modules.ExpoSecureStore.getValueWithKeyAsync(key, {}).then((v) => (globalThis.__probe = v))`,
  then `globalThis.__probe`. `null` means the entry is absent. This is an
  undocumented Expo internal (worked in the #402 session, 2026-11-24, expo 57.0.29;
  if it breaks, look up the module under `globalThis.expo.modules`).
- If Gboard opens handwriting under Argent taps on the Android emulator, turn it
  off with `adb shell settings put secure stylus_handwriting_enabled 0`
  (seen 2026-11-28, unverified on other emulator images).
- If Argent tools are missing, check the
  [client setup and tool discovery steps](../../../docs/agents/workflow.md#repository-setup);
  do not treat a config file as proof of a connection.

## Gotchas

- `pnpm db:reset` wipes the volume — re-run `db:seed-demo` after.
- **Metro under `CI=1` doesn't watch files.** It logs "Metro is running in CI
  mode, reloads are disabled" and keeps serving the bundle it built at start
  (`@expo/cli` 57.0.30). On 2026-11-28 a main-vs-PR screenshot comparison was
  really PR vs PR. Start Metro without `CI` for any before/after capture, or
  restart it after each branch switch.
- After an app config change, run `npx expo prebuild --clean` before a local native build (Expo CLI 57.0.30's `ensureNativeProject.js` reuses existing native projects, checked 2026-12-22).
- **`npx expo config --type introspect` is not evidence of native permissions.**
  With an old gitignored `apps/mobile/android/` it still lists permissions the
  config removed, because `withPermissions` only adds (#401). To inspect the
  real manifest, use the clean prebuild above in a scratch copy with `CI=1`
  and `--no-install`.
- **Return on the scanner's member-code field accrues.** `scan.member-code-input`
  submits on Return exactly like «Нарахувати за кодом», so it records a real
  Purchase and Зернятко for that Customer. After such a check, run
  `db:seed-demo-fresh` to restore the core loop's one-short balance.
- API dates cross the wire as strings: `apiFetch` deliberately
  overrides Better Auth's Date-reviving parser — don't "fix" string dates you
  see in responses.
