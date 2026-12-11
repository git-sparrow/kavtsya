import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { findMisdecoded } from "./check-encoding.mjs";

// Escapes only: the check scans this file too.
const UKRAINIAN =
  "\u{AB}\u{417}\u{435}\u{440}\u{43D}\u{44F}\u{442}\u{43A}\u{43E}\u{BB}";
const files = {
  "ok.ts": `const copy = "${UKRAINIAN}";\nconst sign = "\u{B1}1 caf\u{E9}";\n`,
  "double.ts": `ok\n${Buffer.from(UKRAINIAN, "utf8").toString("latin1")}`,
  "broken.md": "x\u{FFFD}\n",
  "image.png": "\u{D0}\u{B7}",
};
const read = (file) =>
  file === "image.png"
    ? Buffer.concat([Buffer.from([0]), Buffer.from(files[file])])
    : Buffer.from(files[file], "utf8");

describe("findMisdecoded", () => {
  it("reports each corrupted line and skips clean and binary files", () => {
    assert.deepEqual(findMisdecoded(Object.keys(files), read), [
      "double.ts:2",
      "broken.md:1",
    ]);
  });
});

describe("check-encoding CLI", () => {
  it("fails on a corrupted file that is not yet tracked", (t) => {
    const repo = mkdtempSync(path.join(tmpdir(), "check-encoding-"));
    t.after(() => rmSync(repo, { recursive: true, force: true }));
    spawnSync("git", ["init", "-q"], { cwd: repo });
    writeFileSync(
      path.join(repo, "new.ts"),
      `ok\n${Buffer.from(UKRAINIAN, "utf8").toString("latin1")}\n`,
    );
    const run = spawnSync(
      process.execPath,
      [path.join(import.meta.dirname, "check-encoding.mjs")],
      { cwd: repo, encoding: "utf8" },
    );
    assert.equal(run.status, 1);
    assert.match(run.stderr, /^new\.ts:2$/m);
  });
});
