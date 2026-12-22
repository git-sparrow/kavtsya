import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { it } from "node:test";

const maestroDir = path.resolve(
  import.meta.dirname,
  "../../apps/mobile/.maestro",
);

function runCapture(options) {
  const tmp = mkdtempSync(path.join(tmpdir(), "capture-"));
  function stub(name, body) {
    writeFileSync(path.join(tmp, name), `#!/usr/bin/env bash\n${body}\n`, {
      mode: 0o755,
    });
  }
  try {
    stub("adb", 'if [[ "$1" == get-state ]]; then echo device; fi');
    stub("xcrun", "exit 1");
    stub("pnpm", 'echo "pnpm:$*"');
    stub(
      "maestro",
      `
      if [[ "$1" == --version ]]; then echo "$STUB_MAESTRO_VERSION"; exit 0; fi
      [[ "$1" == test && "$3" == --test-output-dir ]] || exit 1
      echo "maestro:\${4#"$ARTIFACTS/"}"
      [[ "$2" != */50-scanner.yaml || "\${FAIL_SCANNER:-0}" != 1 ]] || exit 1
      mkdir -p "$4/t/flow/takeScreenshot/gallery"
    `,
    );
    const { status, stdout, stderr } = spawnSync(
      "bash",
      [path.join(maestroDir, "capture.sh")],
      {
        encoding: "utf8",
        env: {
          PATH: `${tmp}:${process.env.PATH}`,
          HOME: tmp,
          DEV_SIGN_IN_CODE: "12345678",
          ARTIFACTS: path.join(tmp, "artifacts"),
          SHOTS: path.join(tmp, "shots"),
          STUB_MAESTRO_VERSION: readFileSync(
            path.join(maestroDir, "maestro-version"),
            "utf8",
          ).trim(),
          ...options,
        },
      },
    );
    return {
      status,
      stderr,
      calls: stdout
        .split("\n")
        .filter((line) => /^(pnpm|maestro):/.test(line))
        .map((line) => line.replace(/\+\d+-/, "+RUN-")),
    };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

const reset =
  "pnpm:--filter @kavtsya/api exec tsx scripts/reset-demo-sign-in-attempts.ts";
const largeTextFlows = [
  "60-errors-sign-in",
  "61-errors-onboarding",
  "62-errors-owner",
];
const shift = "pnpm:--filter @kavtsya/api demo-shift";

/** The calls one capture makes: the sign-in lens first spends its two limits. */
function captured(pass, flow) {
  const spend = (kind, name) =>
    `pnpm:--filter @kavtsya/api exec tsx scripts/exhaust-demo-sign-in-attempts.ts ${kind} ${name}+RUN-${pass}@kavtsya.test`;
  return [
    ...(flow === "60-errors-sign-in"
      ? [spend("send", "errors.hourly"), spend("guess", "errors.locked")]
      : []),
    `maestro:${pass}/${flow}`,
  ];
}

it("runs only the intersection of selected flows and passes", () => {
  const { status, stderr, calls } = runCapture({
    FLOWS: "60 62",
    PASSES: "dark-large-text",
  });
  assert.equal(status, 0, stderr);
  assert.deepEqual(calls, [
    reset,
    `${shift} end`,
    ...captured("dark-large-text", "60-errors-sign-in"),
    ...captured("dark-large-text", "62-errors-owner"),
  ]);
});

it("runs the default gallery in its original order", () => {
  const { status, stderr, calls } = runCapture({});
  assert.equal(status, 0, stderr);
  const flows = [
    "10-customer-signup",
    "20-customer-core",
    "30-owner",
    "40-owner-onboarding",
    "60-errors-sign-in",
    "61-errors-onboarding",
    "62-errors-owner",
  ];
  assert.deepEqual(calls, [
    reset,
    `${shift} end`,
    ...["light", "dark"].flatMap((pass) =>
      flows.flatMap((flow) => captured(pass, flow)),
    ),
    ...["light-large-text", "dark-large-text"].flatMap((pass) =>
      largeTextFlows.flatMap((flow) => captured(pass, flow)),
    ),
  ]);
});

it("honors theme, scanner and keep-going settings without repeating a theme", () => {
  const { status, calls } = runCapture({
    FLOWS: "50",
    THEMES: "dark dark light",
    LARGE_TEXT: "0",
    CAPTURE_SCANNER: "1",
    KEEP_GOING: "1",
    FAIL_SCANNER: "1",
  });
  assert.equal(status, 1);
  assert.deepEqual(calls, [
    reset,
    `${shift} end`,
    `${shift} start`,
    "maestro:dark/50-scanner",
    `${shift} end`,
    "maestro:dark/50-scanner-sign-out",
    `${shift} start`,
    "maestro:light/50-scanner",
    `${shift} end`,
    "maestro:light/50-scanner-sign-out",
  ]);
});

it("lists enabled choices and starts no flows when the selection is empty", () => {
  for (const options of [
    { FLOWS: "999" },
    { PASSES: "dark-large-text" },
    { FLOWS: "" },
  ]) {
    const { status, stderr, calls } = runCapture({
      THEMES: "light",
      LARGE_TEXT: "0",
      ...options,
    });
    assert.equal(status, 1);
    assert.match(
      stderr,
      /Valid FLOWS: 10 20 30 40 60 61 62; valid PASSES: light/,
    );
    assert.deepEqual(calls, []);
  }
});
