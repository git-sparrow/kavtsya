---
description: What to do when this project uses Argent but Argent is not available in this environment
paths:
  - "apps/mobile/**"
  - "docs/flows/**"
---

This project uses Argent, through its `argent` MCP server, to drive, test and profile apps on simulators, emulators, phones, TVs and Chromium. The server's own instructions carry the usage guidance.

Check once per session whether argent is available; do not re-probe before later calls:

1. Are argent tools (such as `mcp__argent__*`) in your tool list? If none, argent is not available.
2. If unsure, run `command -v argent`. Non-zero exit = the CLI is not on PATH.

If argent is available, skip the rest of this section.

If argent is absent, treat it as an expected state, not an error to retry. Do not call argent tools, run `argent` commands or attempt any argent workflow. Tell the user once, and ask if you should continue without argent:

> Argent isn't installed in this environment. To enable the mobile/Chromium tooling this repo is configured for, run `npx @swmansion/argent@latest init -y` (or `npm i -g @swmansion/argent@latest && argent init -y`).

## Own your devices and Metro

Several agents drive devices on one machine. Each agent owns only the
simulators, emulators and Metro it started, and cleans up only those
(`docs/agents/workflow.md`, "Working concurrently").

- **Simulator.** Create your own, named after your task, and write its UDID in
  your trail and handoff. Boot, shut down and delete only UDIDs you created;
  never `xcrun simctl shutdown all`.

  ```sh
  xcrun simctl create kavtsya-<task> "iPhone 17 Pro"   # prints the UDID
  ```

- **Android emulator.** Boot it with `boot-device` and `readOnly: true`, so your
  instance of the AVD leaves other agents' instances and its snapshot alone.
- **Metro.** Run your own on a port no other checkout uses, through the script
  that records it: `pnpm dev:mobile --port 8082`. Stop it with `pnpm dev:stop`.
  Do not use Argent's `stop-metro`: it signals whatever listens on the port,
  which can be another agent's Metro.
- **Point the app at your Metro explicitly.** In Expo Go, `open-url`
  `exp://127.0.0.1:<port>`. For a dev build, install it with
  `npx expo run:ios --device <udid> --port <port> --no-bundler`
  (unverified: that `--port` alone points a `--no-bundler` build at that port;
  confirm Metro logs the device's bundle request). The app pairs Metro's host
  with API port 3000, so when your API runs elsewhere, start Metro with
  `EXPO_PUBLIC_API_URL=http://localhost:<api-port>`.
- **Session end.** Call `stop-all-simulator-servers` with `devices` naming only
  your UDIDs or serials, run `pnpm dev:stop`, and `xcrun simctl delete` the
  simulators you created.
- **Stale dev build or real crash.** A dev build older than the app's native
  dependencies can crash natively on current JS: it dies at launch with no JS
  error screen. Before you debug, rebuild it on your own device and against
  your own Metro, then retry:
  `npx expo run:ios --device <udid> --port <port> --no-bundler`, or
  `npx expo run:android --device <serial> --port <port> --no-bundler`
  (`docs/flows/README.md`, "One-time setup"). A crash that survives the
  rebuild is real.
