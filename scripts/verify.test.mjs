import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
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
      `touch ${dir}/${mine}; for i in $(seq 50); do [ -e ${dir}/${other} ] && exit 0; sleep 0.1; done; exit 1`;
    assert.equal(run({ a: wait("a", "b"), b: wait("b", "a") }).status, 0);
  });
});

describe("uncoveredPackages", () => {
  it("names a package whose tests no group runs", () => {
    for (const [folder, name, scripts] of [
      ["apps/api", "@kavtsya/api", { test: "vitest run" }],
      ["packages/new", "@kavtsya/new", { test: "vitest run" }],
      ["packages/shared", "@kavtsya/shared", { typecheck: "tsc" }],
    ]) {
      mkdirSync(path.join(dir, folder), { recursive: true });
      writeFileSync(
        path.join(dir, folder, "package.json"),
        JSON.stringify({ name, scripts }),
      );
    }
    assert.deepEqual(uncoveredPackages(dir), ["@kavtsya/new"]);
  });
});

describe("API_TESTS", () => {
  /** Runs the group with stub `docker` and `pnpm`; returns its status and their calls. */
  function run({ running, testStatus = 0 }) {
    const log = path.join(dir, "calls");
    writeFileSync(log, "");
    const stub = (name, body) => {
      writeFileSync(
        path.join(dir, name),
        `#!/bin/sh\necho "${name} $*" >> "${log}"\n${body}\n`,
      );
      chmodSync(path.join(dir, name), 0o755);
    };
    stub(
      "docker",
      `[ "$2" = ps ] && echo "${running ? "abc123" : ""}"; exit 0`,
    );
    stub("pnpm", `[ "$1" = db:up ] || exit ${testStatus}`);
    const { status } = spawnSync("sh", ["-c", API_TESTS], {
      env: { ...process.env, PATH: `${dir}:${process.env.PATH}` },
    });
    return { status, calls: readFileSync(log, "utf8") };
  }

  it("stops the database only if this run started it", () => {
    assert.match(run({ running: false }).calls, /docker compose stop db/);
    assert.doesNotMatch(run({ running: true }).calls, /compose stop/);
  });

  it("keeps the tests' exit code after stopping the database", () => {
    const { status, calls } = run({ running: false, testStatus: 1 });
    assert.equal(status, 1);
    assert.match(calls, /docker compose stop db/);
  });
});
