// Runs `codex exec` headless and fails when it leaves no usable report.
// Usage: node scripts/codex-run.mjs <implement|review> <worktree> <brief> <report>
// Codex's own output goes to <report>.log. Neither file may exist yet.
import { spawnSync } from "node:child_process";
import {
  closeSync,
  existsSync,
  openSync,
  readFileSync,
  realpathSync,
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
/** Codex logs whole files on one line. */
const LOG_LINE_CHARS = 500;
/** One verdict and one full SHA, alone on the line apart from Markdown marks. */
const VERDICT =
  /^[\s#*_`]*(?:APPROVE|CHANGES REQUESTED)[\s*_`:—–-]+([0-9a-fA-F]{40})[\s*_`.]*$/;

class RunFailure extends Error {}

function fail(message) {
  throw new RunFailure(message);
}

function main() {
  const [mode, worktree, brief, reportArg, ...extra] = process.argv.slice(2);
  if (!Object.hasOwn(SANDBOX, mode ?? "") || !reportArg || extra.length) {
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

  /** Creates `file`, never touching an existing one, so no run can pass off or destroy another's. */
  function create(file) {
    try {
      return openSync(file, "wx");
    } catch (error) {
      return fail(`Give each run a new report path: ${error.message}`);
    }
  }
  closeSync(create(reportArg));
  // Absolute, because Codex runs in the worktree. Native, because the JavaScript
  // version drops `..` before it follows symlinks and can name another file.
  const report = realpathSync.native(reportArg);
  const logPath = `${report}.log`;
  const log = create(logPath);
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
      .map((line) => line.slice(0, LOG_LINE_CHARS))
      .join("\n");
    fail(`Codex run failed: ${reason}\n--- end of ${logPath}\n${tail}`);
  }

  if (codex.error) failRun(codex.error.message);
  if (codex.status !== 0) {
    failRun(
      codex.signal ? `killed by ${codex.signal}` : `exit code ${codex.status}`,
    );
  }
  const text = existsSync(report) ? readFileSync(report, "utf8") : "";
  if (!text.trim()) failRun("it left no report");

  const [firstLine] = text.split("\n");
  if (
    mode === "review" &&
    VERDICT.exec(firstLine)?.[1].toLowerCase() !== head
  ) {
    failRun(
      `the report's first line is not a verdict on ${head}: ${firstLine}`,
    );
  }
  console.log(`${firstLine}\nReport: ${report}`);
}

try {
  main();
} catch (error) {
  if (!(error instanceof RunFailure)) throw error;
  console.error(error.message);
  // Not process.exit(), which can cut off a piped stderr.
  process.exitCode = 1;
}
