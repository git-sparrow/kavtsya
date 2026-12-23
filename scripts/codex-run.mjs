// Runs `codex exec` headless and fails when it leaves no usable report.
// Usage: node scripts/codex-run.mjs <implement|review> <worktree> <brief> <report>
// Codex's own output goes to <report>.log.
import { spawnSync } from "node:child_process";
import {
  closeSync,
  existsSync,
  openSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";

const SANDBOX = {
  implement: [
    "-s",
    "workspace-write",
    "-c",
    "sandbox_workspace_write.network_access=true",
  ],
  review: ["-s", "read-only"],
};
const LOG_TAIL_LINES = 20;

function fail(message) {
  console.error(message);
  process.exit(1);
}

const [mode, worktree, brief, report, ...extra] = process.argv.slice(2);
if (!Object.hasOwn(SANDBOX, mode ?? "") || !report || extra.length) {
  fail(
    "Usage: node scripts/codex-run.mjs <implement|review> <worktree> <brief> <report>",
  );
}
if (!existsSync(brief) || statSync(brief).size === 0) {
  fail(`The brief is missing or empty: ${brief}`);
}

let prompt = readFileSync(brief, "utf8");
let head;
if (mode === "review") {
  const git = spawnSync("git", ["-C", worktree, "rev-parse", "HEAD"], {
    encoding: "utf8",
  });
  if (git.status !== 0) fail(`Not a git checkout: ${worktree}`);
  head = git.stdout.trim();
  prompt += `\n\nThe first line of your final message is the verdict, APPROVE or CHANGES REQUESTED, then the full head SHA you reviewed: ${head}\n`;
}

// A report left by an earlier run must not pass for this one's.
rmSync(report, { force: true });
const logPath = `${report}.log`;
const log = openSync(logPath, "w");
const codex = spawnSync(
  "codex",
  ["exec", "-C", worktree, ...SANDBOX[mode], "-o", report, "-"],
  { input: prompt, stdio: ["pipe", log, log] },
);
closeSync(log);

function failRun(reason) {
  const tail = readFileSync(logPath, "utf8")
    .trimEnd()
    .split("\n")
    .slice(-LOG_TAIL_LINES)
    .join("\n");
  fail(`Codex run failed: ${reason}\n--- end of ${logPath}\n${tail}`);
}

if (codex.error) failRun(codex.error.message);
if (codex.status !== 0) {
  failRun(
    codex.signal ? `killed by ${codex.signal}` : `exit code ${codex.status}`,
  );
}
const text = existsSync(report) ? readFileSync(report, "utf8").trim() : "";
if (!text) failRun("the report is missing or empty");

const [firstLine] = text.split("\n");
if (
  mode === "review" &&
  !(
    /^\W*(APPROVE|CHANGES REQUESTED)\b/.test(firstLine) &&
    firstLine.includes(head)
  )
) {
  failRun(`the report's first line is not a verdict on ${head}: ${firstLine}`);
}
console.log(`${firstLine}\nReport: ${report}`);
