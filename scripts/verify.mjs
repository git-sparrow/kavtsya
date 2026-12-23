// `pnpm verify`: every local check, in independent groups that run at once.
// One exit code for all of them; a failed group prints the end of its log.
import { spawn } from "node:child_process";
import {
  closeSync,
  globSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const LOG_TAIL_LINES = 40;
const root = path.resolve(import.meta.dirname, "..");

// Leaves Postgres as it found it: a server that was already up may be in use, so
// it is neither recreated after a changed port or image nor stopped. Compose prints
// "Started" only when this run started it, not when someone else just did. The id is
// read before the start, so a container that replaces this one is never stopped.
// On Ctrl-C the trap ends the tests but not this shell, so it still cleans up.
export const API_TESTS = `
trap : INT TERM HUP
running=$(docker compose ps --status running -q db) || exit 1
[ -n "$running" ] || docker compose create db || exit 1
id=$(docker compose ps --all -q db) || exit 1
up=$(COMPOSE_PROGRESS=plain pnpm db:up --no-recreate 2>&1)
status=$?
echo "$up"
if [ $status -eq 0 ]; then
  pnpm --filter @kavtsya/api test
  status=$?
fi
case "$up" in
  *Container*" Started"*) docker stop "$id" || status=1 ;;
esac
exit $status`;

const GROUPS = {
  static:
    "pnpm agents:check && pnpm encoding:check && pnpm deps:check && pnpm contrast:check",
  types: "pnpm typecheck",
  lint: "pnpm lint",
  format: "pnpm format:check",
  scripts: "pnpm test:scripts",
};

/** The test group of each workspace package that has a `test` script. */
export const PACKAGE_TESTS = {
  "@kavtsya/api": API_TESTS,
  "@kavtsya/mobile": "pnpm --filter @kavtsya/mobile test",
  "@kavtsya/web":
    "pnpm --filter @kavtsya/web build && pnpm --filter @kavtsya/web test",
};

/** Names of the workspace packages under `cwd` with a `test` script and no group here. */
export function uncoveredPackages(cwd) {
  return globSync("{apps,packages}/*/package.json", { cwd })
    .map((file) => JSON.parse(readFileSync(path.join(cwd, file), "utf8")))
    .filter(
      ({ name, scripts }) =>
        scripts?.test && !Object.hasOwn(PACKAGE_TESTS, name),
    )
    .map(({ name }) => name);
}

/** Runs one group and resolves to whether it passed. */
function runGroup(name, command, logs) {
  const start = performance.now();
  const logPath = path.join(logs, `${name.replace("@kavtsya/", "")}.log`);
  const log = openSync(logPath, "w");
  return new Promise((resolve) => {
    const child = spawn("sh", ["-c", command], {
      cwd: root,
      stdio: ["ignore", log, log],
    });
    child.on("error", () => resolve(false));
    child.on("close", (status) => resolve(status === 0));
  }).then((passed) => {
    closeSync(log);
    const seconds = Math.round((performance.now() - start) / 1000);
    console.log(`${passed ? "ok    " : "FAILED"} ${name} (${seconds}s)`);
    if (!passed) {
      const lines = readFileSync(logPath, "utf8").trimEnd().split("\n");
      console.log(lines.slice(-LOG_TAIL_LINES).join("\n"));
      console.log(`--- full log: ${logPath}`);
    }
    return passed;
  });
}

/** Runs every group at once and resolves to whether all of them passed. */
export async function runGroups(groups) {
  const logs = mkdtempSync(path.join(tmpdir(), "kavtsya-verify-"));
  const results = await Promise.all(
    Object.entries(groups).map(([name, command]) =>
      runGroup(name, command, logs),
    ),
  );
  const passed = results.every(Boolean);
  if (passed) rmSync(logs, { recursive: true });
  return passed;
}

if (import.meta.main) {
  const uncovered = uncoveredPackages(root);
  if (uncovered.length) {
    console.error(
      `No test group for ${uncovered.join(", ")}. Add one to PACKAGE_TESTS in scripts/verify.mjs.`,
    );
    process.exitCode = 1;
  } else if (!(await runGroups({ ...GROUPS, ...PACKAGE_TESTS }))) {
    process.exitCode = 1;
  }
}
