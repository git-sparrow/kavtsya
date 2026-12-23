import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { API_TESTS, uncoveredPackages } from "./verify.mjs";

const module = path.join(import.meta.dirname, "verify.mjs");

let dir;
beforeEach(() => {
  // Absolute, because the stubs go on PATH and the gate runs from the repo root.
  dir = realpathSync(mkdtempSync(path.join(tmpdir(), "verify-")));
  // PATH would split such a folder into several.
  assert.ok(
    !dir.includes(path.delimiter),
    `TMPDIR contains "${path.delimiter}"`,
  );
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("runGroups", () => {
  /** Runs `groups` in a process of its own, as `pnpm verify` does. */
  function run(groups) {
    const code = `import { runGroups } from ${JSON.stringify(module)};
      process.exitCode = (await runGroups(${JSON.stringify(groups)})) ? 0 : 1;`;
    return spawnSync(
      process.execPath,
      ["--input-type=module", "--eval", code],
      { encoding: "utf8", env: { ...process.env, TMPDIR: dir } },
    );
  }

  it("passes when every group passes", () => {
    const { status, stdout } = run({ one: "true", two: "true" });
    assert.equal(status, 0);
    assert.match(stdout, /ok +one/);
    assert.match(stdout, /ok +two/);
  });

  it("fails with the failing group's log and still finishes the others", () => {
    const { status, stdout } = run({
      bad: "echo out; echo why >&2; exit 3",
      slow: "sleep 0.3; echo quiet",
    });
    assert.equal(status, 1);
    assert.match(stdout, /FAILED bad .*\nout\nwhy\n/);
    assert.match(stdout, /ok +slow/);
    assert.doesNotMatch(stdout, /quiet/);
  });

  it("runs the groups at once", () => {
    // Each group waits for a file that only the other one writes.
    const wait = (mine, other) =>
      `cd "$TMPDIR"; touch ${mine}; for i in $(seq 50); do [ -e ${other} ] && exit 0; sleep 0.1; done; exit 1`;
    assert.equal(run({ a: wait("a", "b"), b: wait("b", "a") }).status, 0);
  });
});

describe("uncoveredPackages", () => {
  it("names a package whose tests no group runs", () => {
    for (const [folder, name, scripts] of [
      ["apps/api", "@kavtsya/api", { test: "vitest run" }],
      ["packages/new", "@kavtsya/new", { test: "vitest run" }],
      ["packages/odd", "constructor", { test: "vitest run" }],
      ["packages/shared", "@kavtsya/shared", { typecheck: "tsc" }],
    ]) {
      mkdirSync(path.join(dir, folder), { recursive: true });
      writeFileSync(
        path.join(dir, folder, "package.json"),
        JSON.stringify({ name, scripts }),
      );
    }
    assert.deepEqual(uncoveredPackages(dir).sort(), [
      "@kavtsya/new",
      "constructor",
    ]);
  });
});

/** Puts a stub on PATH that logs its call, then runs `body`. */
function stub(name, body) {
  writeFileSync(
    path.join(dir, name),
    `#!/bin/sh\necho "${name} $*" >> "${path.join(dir, "calls")}"\n${body}\n`,
  );
  chmodSync(path.join(dir, name), 0o755);
}
/** Only the stubs and `sh` are on PATH, so a broken stub can never reach a real tool. */
function stubbedEnv() {
  if (!existsSync(path.join(dir, "sh")))
    symlinkSync("/bin/sh", path.join(dir, "sh"));
  return { ...process.env, PATH: dir, TMPDIR: dir };
}

describe("stubbedEnv", () => {
  it("hides the real tools", () => {
    const { stdout } = spawnSync(
      "sh",
      ["-c", "command -v pnpm || command -v docker || echo none"],
      { encoding: "utf8", env: stubbedEnv() },
    );
    assert.equal(stdout, "none\n");
  });
});

describe("pnpm verify", () => {
  /** Runs the script itself, with every command it starts stubbed. */
  function run(pnpm) {
    stub("docker", "exit 0");
    stub("pnpm", pnpm);
    return spawnSync(process.execPath, [module], {
      encoding: "utf8",
      env: stubbedEnv(),
    });
  }

  it("exits 0 when every check passes", () => {
    const { status, stdout } = run("exit 0");
    assert.equal(status, 0, stdout);
    const calls = readFileSync(path.join(dir, "calls"), "utf8").trim();
    assert.deepEqual(calls.split("\n").sort(), [
      "docker compose ps --status running -q db",
      "pnpm --filter @kavtsya/api test",
      "pnpm --filter @kavtsya/mobile test",
      "pnpm --filter @kavtsya/web build",
      "pnpm --filter @kavtsya/web test",
      "pnpm agents:check",
      "pnpm contrast:check",
      "pnpm db:up",
      "pnpm deps:check",
      "pnpm encoding:check",
      "pnpm format:check",
      "pnpm lint",
      "pnpm test:scripts",
      "pnpm typecheck",
    ]);
  });

  it("exits 1 when one check fails", () => {
    const { status, stdout } = run('[ "$1" != lint ]');
    assert.equal(status, 1);
    assert.deepEqual(stdout.match(/^FAILED \S+/gm), ["FAILED lint"]);
  });
});

describe("API_TESTS", () => {
  /** Runs the group with stub `docker` and `pnpm`; returns its status and their calls. */
  function run({ running = false, probe = 0, up = 0, tests = 0 }) {
    stub("docker", `echo "${running ? "abc123" : ""}"; exit ${probe}`);
    stub("pnpm", `[ "$1" = db:up ] && exit ${up}; exit ${tests}`);
    const { status } = spawnSync("sh", ["-c", API_TESTS], {
      env: stubbedEnv(),
    });
    const calls = readFileSync(path.join(dir, "calls"), "utf8");
    return { status, calls: calls.trim().split("\n").slice(1) };
  }
  const TESTS = "pnpm --filter @kavtsya/api test";

  it("starts the database, then tests", () => {
    assert.deepEqual(run({}), { status: 0, calls: ["pnpm db:up", TESTS] });
  });

  it("does not recreate a database that is already running", () => {
    assert.deepEqual(run({ running: true }), {
      status: 0,
      calls: ["pnpm db:up --no-recreate", TESTS],
    });
  });

  it("touches no database when it cannot tell whether one is running", () => {
    assert.deepEqual(run({ probe: 1 }), { status: 1, calls: [] });
  });

  it("skips the tests when the database does not start", () => {
    assert.deepEqual(run({ up: 1 }), { status: 1, calls: ["pnpm db:up"] });
  });

  it("fails when the tests fail", () => {
    assert.equal(run({ tests: 1 }).status, 1);
  });
});
