import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { setTimeout } from "node:timers/promises";
import { API_TESTS, uncoveredPackages } from "./verify.mjs";

const module = path.join(import.meta.dirname, "verify.mjs");

let dir;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "verify-"));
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
const stubbedEnv = () => ({
  ...process.env,
  PATH: `${dir}:${process.env.PATH}`,
  TMPDIR: dir,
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
  });

  it("exits 1 when one check fails", () => {
    const { status, stdout } = run('[ "$1" != lint ]');
    assert.equal(status, 1);
    assert.deepEqual(stdout.match(/^FAILED \S+/gm), ["FAILED lint"]);
  });
});

describe("API_TESTS", () => {
  /** Runs the group with stub `docker` and `pnpm`; returns its status and their calls. */
  function run({
    running = false,
    startedByUs = !running,
    replaced = false,
    probe = 0,
    up = 0,
    tests = 0,
    stop = 0,
  }) {
    const log = path.join(dir, "calls");
    writeFileSync(log, "");
    stub(
      "docker",
      `case "$*" in
  "stop abc123") exit ${stop} ;;
  "compose ps --status running -q db") echo "${running ? "abc123" : ""}"; exit ${probe} ;;
  "compose create db") exit 0 ;;
  "compose ps --all -q db") [ -e "${dir}/replaced" ] && echo def456 || echo abc123 ;;
  *) exit 64 ;;
esac`,
    );
    stub(
      "pnpm",
      `[ "$1" = db:up ] || exit ${tests}
${replaced ? `touch "${dir}/replaced"` : ""}
[ "$COMPOSE_PROGRESS" = plain ] && echo " Container kavtsya-db-1 ${startedByUs ? "Started" : "Running"} " >&2
exit ${up}`,
    );
    const { status } = spawnSync("sh", ["-c", API_TESTS], {
      // A shell that silences Compose must not hide who started the database.
      env: { ...stubbedEnv(), COMPOSE_PROGRESS: "quiet" },
    });
    return { status, calls: readFileSync(log, "utf8") };
  }

  it("stops the database only if this run started it", () => {
    assert.match(run({ running: false }).calls, /docker stop abc123/);
    assert.doesNotMatch(run({ running: true }).calls, /docker stop/);
  });

  it("leaves a database that someone else started after the probe", () => {
    const { status, calls } = run({ running: false, startedByUs: false });
    assert.equal(status, 0);
    assert.doesNotMatch(calls, /docker stop/);
  });

  it("never stops a container that replaced its own", () => {
    const { calls } = run({ replaced: true });
    assert.match(calls, /^docker stop abc123$/m);
    assert.doesNotMatch(calls, /def456/);
  });

  it("does not recreate a database that is already running", () => {
    const { calls } = run({ running: true });
    assert.match(calls, /^pnpm db:up --no-recreate$/m);
    assert.doesNotMatch(calls, /compose create/);
  });

  it("touches no database when it cannot tell whether one is running", () => {
    const { status, calls } = run({ probe: 1 });
    assert.equal(status, 1);
    assert.doesNotMatch(calls, /db:up|compose create|docker stop/);
  });

  it("skips the tests when the database does not start", () => {
    const { status, calls } = run({ up: 1 });
    assert.equal(status, 1);
    assert.doesNotMatch(calls, /@kavtsya\/api test/);
  });

  it("fails when the tests fail, after stopping the database", () => {
    const { status, calls } = run({ tests: 1 });
    assert.equal(status, 1);
    assert.match(calls, /docker stop abc123/);
  });

  it("fails when it cannot stop the database it started", () => {
    assert.equal(run({ stop: 1 }).status, 1);
  });

  it("stops the database it started when the run is interrupted", async () => {
    const log = path.join(dir, "calls");
    stub("docker", '[ "$2 $3" = "ps --all" ] && echo abc123; exit 0');
    stub(
      "pnpm",
      `[ "$1" = db:up ] && { echo " Container kavtsya-db-1 Started "; exit 0; }
touch "${dir}/testing"; exec sleep 20`,
    );
    const child = spawn("sh", ["-c", API_TESTS], {
      env: stubbedEnv(),
      stdio: "ignore",
      detached: true, // its own process group, to signal as a terminal does
    });
    const closed = once(child, "close");
    while (!existsSync(path.join(dir, "testing"))) await setTimeout(20);
    process.kill(-child.pid, "SIGINT");
    const [status] = await closed;
    assert.notEqual(status, 0);
    assert.match(readFileSync(log, "utf8"), /docker stop abc123/);
  });
});
