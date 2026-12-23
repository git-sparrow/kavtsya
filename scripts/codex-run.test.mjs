import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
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
  { report, status = 0, out = "report.md", relative = false, logged = "" },
) {
  const files = {
    args: path.join(dir, "args"),
    stdin: path.join(dir, "stdin"),
    next: path.join(dir, "next"),
  };
  writeFileSync(path.join(dir, "logged"), `${logged}\n`);
  if (report !== undefined) writeFileSync(files.next, report);
  writeFileSync(
    path.join(dir, "codex"),
    `#!/bin/sh
echo "$*" > "${files.args}"
cat > "${files.stdin}"
cat "${dir}/logged"
echo "ERROR: You've hit your usage limit."
while [ $# -gt 0 ]; do [ "$1" = -o ] && out=$2; shift; done
if [ -f "${files.next}" ]; then cp "${files.next}" "$out"; else rm "$out"; fi
exit ${status}
`,
  );
  chmodSync(path.join(dir, "codex"), 0o755);
  const result = spawnSync(
    process.execPath,
    [
      script,
      mode,
      dir,
      path.join(dir, "brief.md"),
      relative ? out : path.join(dir, out),
    ],
    {
      cwd: dir,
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
      assert.match(stderr, /left no report/);
      assert.match(stderr, /You've hit your usage limit/);
    });
  }

  it("shows the final error after a very long log line", () => {
    const { status, stderr } = run("implement", {
      logged: "x".repeat(500_000),
    });
    assert.equal(status, 1);
    assert.match(stderr, /You've hit your usage limit/);
    assert.ok(stderr.length < 20_000);
  });

  it("runs nothing and changes no file when an output path is taken", () => {
    const taken = path.join(dir, "taken.log");
    writeFileSync(taken, "keep");
    symlinkSync(taken, path.join(dir, "link.md"));
    symlinkSync(path.join(dir, "nowhere"), path.join(dir, "dangling.md"));
    for (const out of [
      "brief.md",
      "taken",
      "taken.log",
      "link.md",
      "dangling.md",
    ]) {
      const { status, stderr, args } = run("implement", {
        report: "Done.",
        out,
      });
      assert.equal(status, 1, out);
      assert.match(stderr, /new report path: EEXIST/);
      assert.equal(args, "");
    }
    assert.equal(readFileSync(taken, "utf8"), "keep");
    assert.equal(
      readFileSync(path.join(dir, "brief.md"), "utf8"),
      "Look at the diff.",
    );
    assert.ok(!existsSync(path.join(dir, "nowhere")));
  });

  it("gives Codex the file it created when the path has .. after a symlink", () => {
    mkdirSync(path.join(dir, "a/b"), { recursive: true });
    symlinkSync(path.join(dir, "a/b"), path.join(dir, "link"));
    writeFileSync(path.join(dir, "notes.md"), "keep");
    // The filesystem reads this as a/notes.md, a textual cleanup as notes.md.
    const { status, args } = run("implement", {
      report: "Done.",
      out: "link/../notes.md",
      relative: true,
    });
    assert.equal(status, 0);
    assert.ok(args.includes(` -o ${dir}/a/notes.md `), args);
    assert.equal(readFileSync(path.join(dir, "notes.md"), "utf8"), "keep");
  });

  it("gives Codex an absolute path for a relative report", () => {
    const { args } = run("implement", { report: "Done.", relative: true });
    assert.match(args, new RegExp(` -o ${dir}/report\\.md -`));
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
    for (const [i, line] of [
      `APPROVE ${head}`,
      `**CHANGES REQUESTED** — \`${head}\``,
      `__APPROVE__: ${head}.`,
      `APPROVE ${head.toUpperCase()}`,
    ].entries()) {
      const { status, stdout } = run("review", {
        report: `${line}\n\nWhy.`,
        out: `${i}.md`,
      });
      assert.equal(status, 0);
      assert.ok(stdout.startsWith(line), stdout);
    }
  });

  it("rejects a review without a verdict on the head", () => {
    for (const [i, line] of [
      "All good.",
      "APPROVE",
      `APPROVE ${head.slice(0, 8)}`,
      `APPROVE ${"0".repeat(40)}`,
      `I cannot APPROVE ${head}`,
      `APPROVE or CHANGES REQUESTED ${head}`,
      `APPROVE ${"0".repeat(40)} (expected ${head})`,
      `\nAPPROVE ${head}`,
    ].entries()) {
      const { status, stderr } = run("review", {
        report: line,
        out: `${i}.md`,
      });
      assert.equal(status, 1, line);
      assert.match(stderr, /not a verdict/);
    }
  });
});
