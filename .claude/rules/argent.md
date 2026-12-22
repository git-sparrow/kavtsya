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
  your trail and handoff. Boot it with Argent's `boot-device`, passing the
  printed UDID (verified in the vendored `argent-ios-simulator-setup` skill on
  2026-12-22). Boot, shut down and delete only UDIDs you created;
  never `xcrun simctl shutdown all`.

  ```sh
  xcrun simctl create kavtsya-<task> "iPhone 17 Pro"   # prints the UDID
  ```

- **Android emulator.** Boot it with `boot-device` and `readOnly: true`, so your
  instance of the AVD leaves other agents' instances and its snapshot alone.
  A read-only boot discards everything done on the device, including a Google
  account signed in to the Play Store. For a Play-installed build (internal
  testing, Google sign-in), boot writable and only when no one else runs the
  AVD. Receipt: Argent's `boot-device` description says a read-only emulator
  "saves no snapshot and loses its changes when it exits" (read 2026-12-17).
  If `boot-device` fails with "did not register within 60s" and names
  `-check-snapshot-loadable`, boot the AVD yourself on a free even port, then
  stop it with `adb -s emulator-<port> emu kill`:

  ```sh
  emulator -avd Pixel_9 -read-only -no-snapshot-load -no-window -noaudio -port 5562 &
  adb -s emulator-5562 wait-for-device
  ```

  It still keeps the apps installed in the AVD's image. When installing a debug
  build fails with `INSTALL_FAILED_VERSION_DOWNGRADE`, run
  `adb -s emulator-<port> uninstall com.kavtsya.app` first. Observed 2026-12-20:
  Argent 0.35.0, emulator 37.3.10, booted in 19 s.
- **Metro.** Run your own on a port no other checkout uses, through the script
  that records it: `pnpm dev:mobile --port 8082`. Stop it with `pnpm dev:stop`.
  Do not use Argent's `stop-metro`: it signals whatever listens on the port,
  which can be another agent's Metro.
- **Point Expo Go at your Metro for a quick UI check.** On iOS, use the matching
  SDK 57 client and `open-url` with `exp://127.0.0.1:<port>`. Use the standalone
  build below for verification (Expo Go 57 reached the home screen on
  2026-12-12, [PR #552](https://github.com/git-sparrow/kavtsya/pull/552)).
- **Build and install on your own Metro port.** Start `pnpm dev:mobile --port 8082`
  from the checkout root first. Use the same port in the build command. Replace
  `YOUR_SIMULATOR_UDID` or `YOUR_AVD_NAME` with your device's value. Expo CLI
  resolves Android `--device` by name, so use an AVD with a unique name.

  ```sh
  # iOS simulator
  (
    cd apps/mobile || exit
    port=8082
    config=$(mktemp) || exit
    trap 'rm -f "$config"' EXIT
    printf 'RCT_METRO_PORT = %s\n' "$port" > "$config"
    XCODE_XCCONFIG_FILE="$config" npx expo run:ios --device YOUR_SIMULATOR_UDID --port "$port"
  )

  # Android emulator
  (cd apps/mobile && npx expo run:android --device YOUR_AVD_NAME --port 8082)
  ```

  Expo reuses the listener when its working directory matches `apps/mobile`.
  `--no-bundler` skips Metro startup and gives the CLI port 8081. Combining it
  with `--port` raises an error. Kavtsya has no `expo-dev-client` dependency, so
  the `expo-development-client/?url=…` link does not select Metro for this build.
  On iOS, Expo reads `RCTMetroPort` from the built Info.plist. The temporary
  Xcode config sets the build setting that populates that key. Without a port
  override, React Native's iOS bundle URL provider defaults to 8081. On Android,
  Gradle writes the resolved port into `react_native_dev_server_port`, which
  React Native uses by default. Confirm your Metro logs the device's bundle
  request. Checked 2026-12-10: the iOS command built, installed and loaded the
  bundle from Metro on 8082 (iPhone 17 Pro simulator). Whether the Xcode config
  is needed on top of the URL Expo opens is not isolated. Checked 2026-12-20 on
  Android: the command built and installed on an API 35 emulator, and the app
  loaded its bundle from Metro on 8085 (the debugger connected there).

  Receipts (2026-12-10): Expo CLI 57.0.30 `build/src/run/resolveBundlerProps.js`
  (flag conflict, port reuse), `run/ios/XcodeBuild.js` and React Native's
  `RCTBundleURLProvider.mm` (iOS port), `@react-native/gradle-plugin` (Android port).

  The app pairs Metro's host with API port 3000. When your API runs elsewhere,
  set `EXPO_PUBLIC_API_URL` to its device-reachable URL when starting Metro.

- **Session end.** Call `stop-all-simulator-servers` with `devices` naming only
  your UDIDs or serials, run `pnpm dev:stop`, and `xcrun simctl delete` the
  simulators you created.
- **Stale dev build or real crash.** A dev build older than the app's native
  dependencies can crash natively on current JS: it dies at launch with no JS
  error screen. Before you debug, repeat the build and install steps above on
  your own device with your own Metro, then retry.
