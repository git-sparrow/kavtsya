// Removes local branches, and their worktrees, whose pull request has merged.
// Prints the plan by default; `--apply` carries it out. Policy:
// docs/agents/workflow.md, "Working concurrently".
import { execFileSync, spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { isDeepStrictEqual, parseEnv } from "node:util";
import { RECORD_DIR, stopRecorded } from "./dev.mjs";
import { withDbPort } from "./env-worktree.mjs";
import { parseWorktrees } from "./worktrees.mjs";

/** Ignored paths a fresh install or build recreates; anything else ignored may exist nowhere else. */
const DISPOSABLE = [
  "node_modules/",
  ".pnpm-store/",
  ".expo/",
  "dist/",
  "web-build/",
  ".astro/",
  ".husky/_/",
  "coverage/",
  `${RECORD_DIR}/`,
];

const GENERATED_NATIVE = ["android/", "ios/"];

/**
 * Whether a worktree's `.env` has the same lines and values that
 * `pnpm env:worktree` would write now from the main checkout's.
 */
export function isProvisionedEnv(worktreeEnv, mainEnv) {
  const values = parseEnv(worktreeEnv);
  const port = values.DB_PORT;
  if (!/^\d+$/.test(port ?? "")) return false;
  const generated = withDbPort(mainEnv, port);
  const lines = (text) => new Set(text.replace(/\n$/, "").split("\n"));
  // Reordering duplicate keys or multiline values can change their meaning.
  return (
    isDeepStrictEqual(lines(worktreeEnv), lines(generated)) &&
    isDeepStrictEqual(values, parseEnv(generated))
  );
}

function containsOnlyDirectories(dir) {
  try {
    return readdirSync(dir, { withFileTypes: true }).every(
      (entry) =>
        entry.isDirectory() &&
        containsOnlyDirectories(path.join(dir, entry.name)),
    );
  } catch {
    return false;
  }
}

function isDisposable(file, dir) {
  return (
    DISPOSABLE.some(
      (output) => file.startsWith(output) || file.includes(`/${output}`),
    ) ||
    GENERATED_NATIVE.some(
      (output) =>
        file.startsWith(output) || file.startsWith(`apps/mobile/${output}`),
    ) ||
    file === "apps/mobile/expo-env.d.ts" ||
    file === "apps/web/src/styles/tokens.css" ||
    // A replacement character may stand for a filename Git emitted as raw bytes.
    (file.endsWith("/") &&
      !file.includes("\uFFFD") &&
      containsOnlyDirectories(path.join(dir, file)))
  );
}

/**
 * One decision per local branch. `branches` is [{ name, tip }], `mergedPrs` is
 * [{ number, headRefName, headRefOid }], `statusByPath` maps a worktree path to
 * its `workAtStake` lines. `contains(pr, tip)` says whether the pull request's
 * merged head includes `tip`, as when "Update branch" moved it past the local one.
 */
export function planPrune({
  worktrees,
  branches,
  mergedPrs,
  statusByPath,
  projectName = composeProjectName,
  contains = () => false,
}) {
  const mainBranch = worktrees.find((tree) => tree.main)?.branch;
  return branches.map(({ name, tip }) => {
    const worktree = worktrees.find((tree) => tree.branch === name) ?? null;
    const keep = (reason) => ({
      branch: name,
      worktree,
      action: "keep",
      reason,
    });

    if (name === "main" || name === mainBranch) {
      return keep("checked out in the main checkout");
    }
    const prs = mergedPrs.filter((pr) => pr.headRefName === name);
    if (prs.length === 0) return keep("no merged pull request");
    const pr =
      prs.find((candidate) => candidate.headRefOid === tip) ??
      prs.find((candidate) => contains(candidate, tip));
    if (!pr) return keep("has commits its merged pull request lacks");
    if (worktree?.locked) return keep(`worktree ${worktree.path} is locked`);
    const stake = worktree ? (statusByPath[worktree.path] ?? []) : [];
    if (stake.length > 0) {
      return keep(`worktree ${worktree.path} holds work: ${stake.join(", ")}`);
    }
    if (worktree) {
      const reason = composeBlocker(worktree, worktrees, projectName);
      if (reason) return keep(reason);
    }
    return {
      branch: name,
      tip,
      worktree,
      action: "prune",
      reason: `merged as #${pr.number}`,
    };
  });
}

/** Returns undefined for a missing .env and null when it cannot be read. */
function readEnv(dir) {
  try {
    return readFileSync(path.join(dir, ".env"), "utf8");
  } catch (error) {
    return error.code === "ENOENT" ? undefined : null;
  }
}

/** Whether `pr`'s merged head has `tip` in its history. Local only: see `fetchMissingHeads`. */
function prHeadContains(pr, tip) {
  return (
    spawnSync("git", ["merge-base", "--is-ancestor", tip, pr.headRefOid])
      .status === 0
  );
}

/**
 * Fetches the merged heads of local branches that are not in this clone, as
 * after GitHub's "Update branch". Runs before any tip or status is read, so no
 * network wait sits between the safety checks and the deletion.
 */
function fetchMissingHeads(mergedPrs) {
  const local = new Set(
    git(["for-each-ref", "--format=%(refname:short)", "refs/heads"])
      .trim()
      .split("\n"),
  );
  const missing = mergedPrs.filter(
    (pr) =>
      local.has(pr.headRefName) &&
      spawnSync("git", ["cat-file", "-e", `${pr.headRefOid}^{commit}`])
        .status !== 0,
  );
  if (missing.length === 0) return;
  // GitHub keeps every PR head under refs/pull; a failed fetch keeps those branches.
  spawnSync(
    "git",
    [
      "fetch",
      "-q",
      "--no-write-fetch-head",
      "origin",
      ...missing.map((pr) => `pull/${pr.number}/head`),
    ],
    { timeout: 30_000, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } },
  );
}

/**
 * The Compose project name `docker compose` would use in `dir`:
 * COMPOSE_PROJECT_NAME from the environment, else from the directory's `.env`,
 * else its base name lowercased with every character outside [a-z0-9_-] and
 * any leading dash or underscore dropped. Null means the name is unknown.
 */
export function composeProjectName(dir, env = process.env) {
  if (env.COMPOSE_PROJECT_NAME) return env.COMPOSE_PROJECT_NAME;
  const text = readEnv(dir);
  if (text === null) return null;
  const fromFile = parseEnv(text ?? "").COMPOSE_PROJECT_NAME;
  if (fromFile) return fromFile;
  return path
    .basename(dir)
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "")
    .replace(/^[-_]+/, "");
}

function composeBlocker(worktree, worktrees, projectName) {
  const unreadable = (dir) =>
    `cannot determine the Compose project for ${dir}: cannot read its .env`;
  const name = projectName(worktree.path);
  if (name === null) return unreadable(worktree.path);
  for (const other of worktrees) {
    if (other.path === worktree.path) continue;
    const otherName = projectName(other.path);
    if (otherName === null) return unreadable(other.path);
    if (otherName === name) {
      return `Compose project "${name}" is shared with ${other.path}; docker compose down -v would delete its Postgres too`;
    }
  }
  return null;
}

function git(args, cwd) {
  return execFileSync("git", args, { cwd, encoding: "utf8" });
}

/**
 * Carries out the prune decisions. A worktree's recorded dev servers, then its
 * Postgres (its Compose project, container and volume) go before the worktree
 * does; when either fails the worktree and branch stay, so a later run
 * finishes the job. So do they when another checkout in `worktrees` shares the
 * Compose project name, since `down -v` would delete that checkout's database
 * too. Returns the `{ branch, reason }` of each one kept.
 */
export async function applyPrune(
  decisions,
  {
    worktrees,
    projectName,
    stopServers,
    composeDown,
    removeWorktree,
    deleteBranch,
    log,
    stakeAt = () => [],
    tipOf = () => undefined,
  },
) {
  const kept = [];
  const remaining = new Map(worktrees.map((tree) => [tree.path, tree]));
  for (const { branch, tip, worktree } of decisions) {
    // Earlier teardowns take seconds; work saved or committed meanwhile keeps it.
    const changed = ({ files = true } = {}) => {
      const now = tipOf(branch);
      const stake = worktree && files ? stakeAt(worktree.path) : [];
      if (now === tip && stake.length === 0) return false;
      const reason =
        now === tip
          ? `worktree ${worktree.path} holds work saved during the run: ${stake.join(", ")}`
          : `${branch} moved during the run`;
      kept.push({ branch, reason });
      log(`kept   ${branch}: ${reason}`);
      return true;
    };
    if (worktree) {
      if (changed()) continue;
      const blocker = composeBlocker(worktree, remaining.values(), projectName);
      if (blocker) {
        kept.push({ branch, reason: blocker });
        log(`kept   ${branch}: ${blocker}`);
        continue;
      }
      try {
        await stopServers(worktree.path);
      } catch (error) {
        const reason = `could not stop the dev servers recorded in ${worktree.path}: ${error.message}`;
        kept.push({ branch, reason });
        log(`kept   ${branch}: ${reason}`);
        continue;
      }
      try {
        composeDown(worktree.path);
      } catch (error) {
        const reason = `docker compose down -v failed in ${worktree.path}: ${error.stderr?.trim() || error.message}`;
        kept.push({ branch, reason });
        log(`kept   ${branch}: ${reason}`);
        continue;
      }
      if (changed()) continue;
      removeWorktree(worktree.path);
      remaining.delete(worktree.path);
    }
    // Any worktree is gone by now; only the branch can still have moved.
    if (changed({ files: false })) continue;
    deleteBranch(branch);
    log(`pruned ${branch}`);
  }
  return kept;
}

/** The entries from NUL-delimited Git porcelain that hold work. */
export function workAtStake(status, dir, mainEnv) {
  const stake = [];
  const entries = status.split("\0").filter(Boolean);
  for (let index = 0; index < entries.length; index++) {
    const entry = entries[index];
    if (/[RC]/.test(entry.slice(0, 2))) {
      // Git's NUL format puts the old path in the next field.
      stake.push(
        `${entry.slice(0, 3)}${entries[++index]} -> ${entry.slice(3)}`,
      );
    } else if (!entry.startsWith("!! ") || !isDisposable(entry.slice(3), dir)) {
      stake.push(entry);
    }
  }
  const envIndex = stake.indexOf("!! .env");
  if (envIndex === -1) return stake;

  let reason;
  if (mainEnv === null) {
    reason = "cannot read the main checkout's .env";
  } else if (mainEnv === undefined) {
    reason = "the main checkout has no .env";
  } else {
    const worktreeEnv = readEnv(dir);
    if (worktreeEnv === null || worktreeEnv === undefined) {
      reason = "cannot read the worktree's .env";
    } else {
      try {
        if (isProvisionedEnv(worktreeEnv, mainEnv)) stake.splice(envIndex, 1);
      } catch (error) {
        if (error.code !== "ERR_INVALID_URL") throw error;
        reason = "the main checkout's .env has an invalid database URL";
      }
    }
  }
  if (reason) stake[envIndex] += ` (cannot compare .env: ${reason})`;
  return stake;
}

async function main() {
  const apply = process.argv.includes("--apply");
  const mergedPrs = JSON.parse(
    execFileSync(
      "gh",
      [
        "pr",
        "list",
        "--state",
        "merged",
        "--limit",
        "1000",
        "--json",
        "number,headRefName,headRefOid",
      ],
      { encoding: "utf8" },
    ),
  );
  fetchMissingHeads(mergedPrs);
  const worktrees = parseWorktrees(git(["worktree", "list", "--porcelain"]));
  const branches = git([
    "for-each-ref",
    "--format=%(refname:short) %(objectname)",
    "refs/heads",
  ])
    .trim()
    .split("\n")
    .map((line) => {
      const [name, tip] = line.split(" ");
      return { name, tip };
    });
  const mainEnv = readEnv(worktrees.find((tree) => tree.main).path);
  const stakeAt = (dir) =>
    workAtStake(
      git(
        [
          "status",
          "--porcelain",
          "-z",
          "--untracked-files=all",
          "--ignored=matching",
        ],
        dir,
      ),
      dir,
      mainEnv,
    );
  const statusByPath = Object.fromEntries(
    worktrees
      .filter((tree) => !tree.main)
      .map((tree) => [tree.path, stakeAt(tree.path)]),
  );

  const plan = planPrune({
    worktrees,
    branches,
    mergedPrs,
    statusByPath,
    contains: prHeadContains,
  });
  for (const { branch, worktree, action, reason } of plan) {
    const where =
      worktree && !worktree.main ? ` (${path.basename(worktree.path)})` : "";
    const postgres =
      action === "prune" && worktree
        ? "; its dev servers and Postgres go too (docker compose down -v)"
        : "";
    console.log(`${action.padEnd(5)} ${branch}${where}: ${reason}${postgres}`);
  }

  const prunable = plan.filter((decision) => decision.action === "prune");
  if (!apply) {
    if (prunable.length > 0)
      console.log(`\nRun with --apply to prune ${prunable.length}.`);
    return;
  }
  const kept = await applyPrune(prunable, {
    worktrees,
    projectName: composeProjectName,
    stopServers: stopRecorded,
    composeDown: (cwd) =>
      execFileSync("docker", ["compose", "down", "-v"], {
        cwd,
        encoding: "utf8",
        stdio: "pipe",
      }),
    // --force: workAtStake has cleared every file but disposable build output.
    removeWorktree: (dir) => git(["worktree", "remove", "--force", dir]),
    stakeAt,
    tipOf: (name) => git(["rev-parse", `refs/heads/${name}`]).trim(),
    deleteBranch: (name) => git(["branch", "-D", name]),
    log: console.log,
  });
  git(["worktree", "prune"]);
  if (kept.length > 0) process.exitCode = 1;
}

// Not `import.meta.main`: matches scripts/deps-check/check-deps.mjs.
if (process.argv[1] && import.meta.filename === path.resolve(process.argv[1])) {
  await main();
}
