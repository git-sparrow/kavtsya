import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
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

const script = path.join(import.meta.dirname, "codex-run.mjs");

let dir, head;
beforeEach(() => {
  dir = realpathSync(mkdtempSync(path.join(tmpdir(), "codex-run-")));
  const git = (...args) =>
    execFileSync("git", ["-C", dir, ...args], { encoding: "utf8" });
  git("init", "-q");
  git(
    ...["-c", "user.name=t", "-c", "user.email=t@example.com"],
    ...["commit", "-q", "--allow-empty", "--no-verify", "-m", "x"],
  );
  head = git("rev-parse", "HEAD").trim();
  writeFileSync(path.join(dir, "brief.md"), "Look at the diff.");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Runs the script against a stub `codex` that logs a line, then writes `report` to its `-o`. */
function run(
  mode,
  { report, status = 0, brief = "brief.md", out = "report.md" },
) {
  const files = {
    args: path.join(dir, "args"),
    stdin: path.join(dir, "stdin"),
    next: path.join(dir, "next"),
  };
  if (report !== undefined) writeFileSync(files.next, report);
  writeFileSync(
    path.join(dir, "codex"),
    `#!/bin/sh
echo "$*" > "${files.args}"
cat > "${files.stdin}"
echo "ERROR: You've hit your usage limit."
while [ $# -gt 0 ]; do [ "$1" = -o ] && out=$2; shift; done
if [ -f "${files.next}" ]; then cp "${files.next}" "$out"; fi
exit ${status}
`,
  );
  chmodSync(path.join(dir, "codex"), 0o755);
  const result = spawnSync(
    process.execPath,
    [script, mode, dir, path.join(dir, brief), path.join(dir, out)],
    {
      encoding: "utf8",
      env: { ...process.env, PATH: `${dir}:${process.env.PATH}` },
    },
  );
  const read = (file) => (existsSync(file) ? readFileSync(file, "utf8") : "");
  return { ...result, args: read(files.args), stdin: read(files.stdin) };
}

describe("codex-run", () => {
  it("passes an implementation brief through and accepts any report", () => {
    const { status, args, stdin } = run("implement", { report: "Done.\n" });
    assert.equal(status, 0);
    assert.equal(
      args.trim(),
      `exec -C ${dir} -s workspace-write -c sandbox_workspace_write.network_access=true -o ${dir}/report.md -`,
    );
    assert.equal(stdin, "Look at the diff.");
  });

  for (const [name, report] of [
    ["missing", undefined],
    ["empty", ""],
    ["blank", "\n \n"],
  ]) {
    it(`fails with the log tail when the report is ${name}`, () => {
      const { status, stderr } = run("implement", { report });
      assert.equal(status, 1);
      assert.match(stderr, /report is missing or empty/);
      assert.match(stderr, /You've hit your usage limit/);
    });
  }

  it("does not mistake an earlier run's report for this one's", () => {
    writeFileSync(path.join(dir, "report.md"), "Done.\n");
    assert.equal(run("implement", {}).status, 1);
  });

  it("refuses to overwrite its own brief", () => {
    writeFileSync(path.join(dir, "notes.log"), "Look at the diff.");
    symlinkSync(path.join(dir, "notes.log"), path.join(dir, "link.md"));
    for (const [brief, out] of [
      ["brief.md", "brief.md"],
      ["notes.log", "notes"],
      ["link.md", "notes"],
      // One file only where the filesystem ignores case, as on macOS.
      ...(existsSync(path.join(dir, "BRIEF.md"))
        ? [["brief.md", "BRIEF.md"]]
        : []),
    ]) {
      const { status, stderr, args } = run("implement", { brief, out });
      assert.equal(status, 1);
      assert.match(stderr, /overwrite its own brief/);
      assert.equal(args, "");
      assert.equal(
        readFileSync(path.join(dir, brief), "utf8"),
        "Look at the diff.",
      );
    }
  });

  it("replaces a log symlink instead of writing through it", () => {
    writeFileSync(path.join(dir, "other"), "keep");
    symlinkSync(path.join(dir, "other"), path.join(dir, "report.md.log"));
    assert.equal(run("implement", { report: "Done." }).status, 0);
    assert.equal(readFileSync(path.join(dir, "other"), "utf8"), "keep");
  });

  it("fails when Codex fails after writing a report", () => {
    const { status, stderr } = run("implement", { report: "Half", status: 3 });
    assert.equal(status, 1);
    assert.match(stderr, /exit code 3/);
  });

  it("asks a read-only reviewer for a verdict on the head", () => {
    const { args, stdin } = run("review", { report: "" });
    assert.equal(
      args.trim(),
      `exec -C ${dir} -s read-only -o ${dir}/report.md -`,
    );
    assert.match(stdin, new RegExp(`^Look at the diff\\.[^]*${head}`));
  });

  it("accepts either verdict on the head", () => {
    for (const line of [
      `APPROVE ${head}`,
      `**CHANGES REQUESTED** — \`${head}\``,
      `__APPROVE__: ${head}.`,
      `APPROVE ${head.toUpperCase()}`,
    ]) {
      const { status, stdout } = run("review", { report: `${line}\n\nWhy.` });
      assert.equal(status, 0);
      assert.ok(stdout.startsWith(line), stdout);
    }
  });

  it("rejects a review without a verdict on the head", () => {
    for (const line of [
      "All good.",
      "APPROVE",
      `APPROVE ${head.slice(0, 8)}`,
      `APPROVE ${"0".repeat(40)}`,
      `I cannot APPROVE ${head}`,
      `APPROVE or CHANGES REQUESTED ${head}`,
      `APPROVE ${"0".repeat(40)} (expected ${head})`,
      `\nAPPROVE ${head}`,
    ]) {
      const { status, stderr } = run("review", { report: line });
      assert.equal(status, 1, line);
      assert.match(stderr, /not a verdict/);
    }
  });
});
