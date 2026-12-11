import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  applyPrune,
  composeProjectName,
  isProvisionedEnv,
  planPrune,
  workAtStake,
} from "./git-prune-merged.mjs";
import { withDbPort } from "./env-worktree.mjs";
import { parseWorktrees } from "./worktrees.mjs";

const MAIN = { path: "/repo", branch: "main", locked: false, main: true };
const tree = (branch, extra = {}) => ({
  path: `/repo-${branch}`,
  branch,
  locked: false,
  main: false,
  ...extra,
});
const merged = (headRefName, headRefOid, number = 1) => ({
  number,
  headRefName,
  headRefOid,
});

const MAIN_ENV = "SECRET=abc\nDATABASE_URL=postgres://u:p@localhost:5432/d\n";
const reorderedEnv = () =>
  withDbPort(MAIN_ENV, 5440).trimEnd().split("\n").reverse().join("\n") + "\n";

const EXPO_OUTPUT = [
  "apps/mobile/expo-env.d.ts",
  "apps/mobile/android/app/build.gradle",
  "apps/mobile/ios/Podfile",
  "apps/mobile/.expo/types/router.d.ts",
];

function pruneFixture(t, dockerExit = 99) {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), "prune-merged-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const main = path.join(root, "main", "X");
  const bin = path.join(root, "bin");
  mkdirSync(main, { recursive: true });
  mkdirSync(bin);
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => !key.startsWith("GIT_") && key !== "COMPOSE_PROJECT_NAME",
    ),
  );
  env.PATH = `${bin}${path.delimiter}${env.PATH}`;
  env.GIT_CONFIG_GLOBAL = "/dev/null";
  env.GIT_CONFIG_NOSYSTEM = "1";
  const git = (...args) =>
    execFileSync("git", args, { cwd: main, env, encoding: "utf8" }).trim();

  git("init", "-q", "-b", "main");
  writeFileSync(path.join(main, ".gitignore"), ".env\n.claude/worktrees/\n");
  mkdirSync(path.join(main, "apps/mobile"), { recursive: true });
  writeFileSync(
    path.join(main, "apps/mobile/.gitignore"),
    readFileSync(new URL("../apps/mobile/.gitignore", import.meta.url)),
  );
  git("add", ".gitignore", "apps/mobile/.gitignore");
  git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init");
  const tip = git("rev-parse", "HEAD");
  writeFileSync(path.join(bin, "docker"), `#!/bin/sh\nexit ${dockerExit}\n`, {
    mode: 0o755,
  });

  return {
    main,
    git,
    worktree(branch, dir = branch) {
      const target = path.join(root, "linked", dir);
      git("worktree", "add", "-qb", branch, target);
      return target;
    },
    run(branches, ...args) {
      const prs = branches.map((branch) => merged(branch, tip));
      writeFileSync(
        path.join(bin, "gh"),
        `#!/bin/sh\ncat <<'EOF'\n${JSON.stringify(prs)}\nEOF\n`,
        { mode: 0o755 },
      );
      return spawnSync(
        process.execPath,
        [path.join(import.meta.dirname, "git-prune-merged.mjs"), ...args],
        { cwd: main, env, encoding: "utf8" },
      );
    },
  };
}

describe("prune CLI", () => {
  it("prunes worktrees holding only empty directories, Expo output, or a reordered .env", (t) => {
    const repo = pruneFixture(t, 0);
    const empty = repo.worktree("empty");
    mkdirSync(path.join(empty, ".claude/worktrees/nested"), {
      recursive: true,
    });
    const expo = repo.worktree("expo");
    for (const file of EXPO_OUTPUT) {
      const target = path.join(expo, file);
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, "generated\n");
    }
    const reordered = repo.worktree("reordered");
    writeFileSync(path.join(repo.main, ".env"), MAIN_ENV);
    writeFileSync(path.join(reordered, ".env"), reorderedEnv());
    const edited = repo.worktree("edited");
    writeFileSync(path.join(edited, ".env"), reorderedEnv() + "EXTRA=keep\n");

    const applied = repo.run(
      ["empty", "expo", "reordered", "edited"],
      "--apply",
    );
    assert.equal(applied.status, 0, applied.stderr);
    for (const branch of ["empty", "expo", "reordered"]) {
      assert.ok(applied.stdout.includes(`pruned ${branch}\n`), applied.stdout);
      assert.equal(repo.git("branch", "--list", branch), "");
    }
    for (const dir of [empty, expo, reordered])
      assert.equal(existsSync(dir), false);
    assert.equal(existsSync(edited), true);
  });

  it("prints the same Compose clash keep in dry run and apply", (t) => {
    const repo = pruneFixture(t);
    repo.worktree("collision", "X");
    const preview = repo.run(["collision"]);
    assert.equal(preview.status, 0, preview.stderr);
    assert.match(
      preview.stdout,
      /keep\s+collision \(X\): Compose project "x" is shared with /,
    );
    const applied = repo.run(["collision"], "--apply");
    assert.equal(applied.status, 0, applied.stderr);
    assert.equal(applied.stdout, preview.stdout);
    assert.match(
      repo.git("worktree", "list", "--porcelain"),
      /branch refs\/heads\/collision\b/,
    );
  });

  it("keeps only the worktree that needs an invalid main .env for comparison", (t) => {
    const repo = pruneFixture(t, 0);
    const needsEnv = repo.worktree("needs-env");
    repo.worktree("clean");
    writeFileSync(path.join(needsEnv, ".env"), withDbPort("", 5440));
    writeFileSync(path.join(repo.main, ".env"), "");
    const branches = ["needs-env", "clean"];
    const validPreview = repo.run(branches);
    assert.equal(validPreview.status, 0, validPreview.stderr);
    assert.match(validPreview.stdout, /prune needs-env.*Postgres go too/);

    writeFileSync(
      path.join(repo.main, ".env"),
      "DATABASE_URL=invalid-private-value\n",
    );

    const preview = repo.run(branches);
    assert.equal(preview.status, 0, preview.stderr);
    assert.match(
      preview.stdout,
      /keep\s+needs-env.*cannot compare \.env.*invalid database URL/,
    );
    assert.match(preview.stdout, /prune clean.*Postgres go too/);
    assert.doesNotMatch(
      preview.stdout + preview.stderr,
      /invalid-private-value/,
    );
    const applied = repo.run(branches, "--apply");
    assert.equal(applied.status, 0, applied.stderr);
    assert.match(applied.stdout, /pruned clean/);
    assert.equal(repo.git("branch", "--list", "clean"), "");
    assert.match(
      repo.git("worktree", "list", "--porcelain"),
      /branch refs\/heads\/needs-env\b/,
    );
  });

  it("continues pruning a merged branch without a worktree when the main .env cannot be read", (t) => {
    const repo = pruneFixture(t);
    const needsEnv = repo.worktree("needs-env");
    repo.worktree("no-env");
    repo.git("branch", "branch-only");
    writeFileSync(path.join(needsEnv, ".env"), withDbPort("", 5440));
    mkdirSync(path.join(repo.main, ".env"));

    const applied = repo.run(["needs-env", "no-env", "branch-only"], "--apply");
    assert.equal(applied.status, 0, applied.stderr);
    assert.match(
      applied.stdout,
      /keep\s+needs-env.*cannot compare \.env.*cannot read/,
    );
    assert.match(
      applied.stdout,
      /keep\s+no-env.*cannot determine the Compose project/,
    );
    assert.match(applied.stdout, /pruned branch-only/);
    assert.equal(repo.git("branch", "--list", "branch-only"), "");
  });
});

function decide({
  branch,
  tip = "aaa",
  worktree,
  prs = [],
  stake = [],
  contains,
}) {
  const worktrees = worktree ? [MAIN, worktree] : [MAIN];
  const [decision] = planPrune({
    worktrees,
    branches: [{ name: branch, tip }],
    mergedPrs: prs,
    statusByPath: worktree ? { [worktree.path]: stake } : {},
    projectName: (dir) => dir,
    contains,
  });
  return decision;
}

describe("planPrune", () => {
  it("prunes a branch whose tip is a merged pull request's head", () => {
    const decision = decide({
      branch: "fix/a",
      prs: [merged("fix/a", "aaa", 7)],
    });
    assert.equal(decision.action, "prune");
    assert.equal(decision.reason, "merged as #7");
  });

  it("prunes a clean worktree together with its merged branch", () => {
    const worktree = tree("fix/a");
    const decision = decide({
      branch: "fix/a",
      worktree,
      prs: [merged("fix/a", "aaa")],
    });
    assert.equal(decision.action, "prune");
    assert.equal(decision.worktree, worktree);
  });

  it("keeps a branch with no merged pull request", () => {
    assert.equal(decide({ branch: "feat/b" }).reason, "no merged pull request");
  });

  it("prunes a branch its merged pull request's head moved past", () => {
    const decision = decide({
      branch: "fix/a",
      tip: "aaa",
      prs: [merged("fix/a", "ccc", 7)],
      contains: (pr, tip) => pr.headRefOid === "ccc" && tip === "aaa",
    });
    assert.equal(decision.action, "prune");
    assert.equal(decision.reason, "merged as #7");
  });

  it("keeps a branch with commits after its pull request merged", () => {
    const decision = decide({
      branch: "fix/a",
      tip: "bbb",
      prs: [merged("fix/a", "aaa")],
    });
    assert.equal(decision.reason, "has commits its merged pull request lacks");
  });

  it("matches the right pull request when a branch name was reused", () => {
    const prs = [merged("fix/a", "old", 3), merged("fix/a", "aaa", 9)];
    assert.equal(decide({ branch: "fix/a", prs }).reason, "merged as #9");
  });

  it("keeps a merged branch whose worktree holds work", () => {
    const decision = decide({
      branch: "fix/a",
      worktree: tree("fix/a"),
      prs: [merged("fix/a", "aaa")],
      stake: ["?? notes.md", "!! apps/api/.env"],
    });
    assert.equal(decision.action, "keep");
    assert.match(
      decision.reason,
      /holds work: \?\? notes\.md, !! apps\/api\/\.env$/,
    );
  });

  it("keeps a merged branch whose worktree is locked", () => {
    const decision = decide({
      branch: "fix/a",
      worktree: tree("fix/a", { locked: true }),
      prs: [merged("fix/a", "aaa")],
    });
    assert.match(decision.reason, /is locked$/);
  });

  it("keeps the branch the main checkout is on, even when merged", () => {
    const [decision] = planPrune({
      worktrees: [{ ...MAIN, branch: "chore/x" }],
      branches: [{ name: "chore/x", tip: "aaa" }],
      mergedPrs: [merged("chore/x", "aaa")],
      statusByPath: {},
    });
    assert.equal(decision.reason, "checked out in the main checkout");
  });
});

describe("workAtStake", () => {
  it("drops disposable build output and keeps everything else", () => {
    const status = [
      " M src/a.ts",
      "R  src/new.ts",
      "src/old.ts",
      "?? scratch.txt",
      "!! node_modules/x/index.js",
      "!! .pnpm-store/",
      "!! .husky/_/pre-commit",
      "!! apps/web/src/styles/tokens.css",
      "!! apps/api/.env",
      "!! .claude/settings.local.json",
    ].join("\0");
    assert.deepEqual(workAtStake(status), [
      " M src/a.ts",
      "R  src/old.ts -> src/new.ts",
      "?? scratch.txt",
      "!! apps/api/.env",
      "!! .claude/settings.local.json",
    ]);
  });

  it("drops only an ignored directory that contains no files", (t) => {
    const dir = mkdtempSync(path.join(tmpdir(), "prune-stake-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const ignored = ".claude/worktrees/empty\tbranch/";
    const status = `!! ${ignored}\0`;
    const nested = path.join(dir, ignored, "nested");
    mkdirSync(nested, { recursive: true });

    assert.deepEqual(workAtStake(status, dir), []);
    writeFileSync(path.join(nested, ".env"), "keep\n");
    assert.deepEqual(workAtStake(status, dir), [`!! ${ignored}`]);
  });

  it("drops the mobile app's ignored Expo output", () => {
    const status = EXPO_OUTPUT.map((file) => `!! ${file}`).join("\0");
    assert.deepEqual(workAtStake(status), []);
  });

  it("drops a reordered .env but keeps changed or extra values", (t) => {
    const dir = mkdtempSync(path.join(tmpdir(), "prune-env-stake-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const envFile = path.join(dir, ".env");
    const status = "!! .env";
    const reordered = reorderedEnv();
    writeFileSync(envFile, reordered);
    assert.deepEqual(workAtStake(status, dir, MAIN_ENV), []);

    for (const edited of [
      reordered.replace("SECRET=abc", "SECRET=changed"),
      reordered + "EXTRA=keep\n",
    ]) {
      writeFileSync(envFile, edited);
      assert.deepEqual(workAtStake(status, dir, MAIN_ENV), [status]);
    }
  });

  it("returns nothing for a clean worktree", () => {
    assert.deepEqual(workAtStake(""), []);
  });
});

describe("isProvisionedEnv", () => {
  it("accepts exactly what env:worktree would write", () => {
    assert.ok(isProvisionedEnv(withDbPort(MAIN_ENV, 5440), MAIN_ENV));
  });

  it("rejects an .env edited by hand", () => {
    const edited = `${withDbPort(MAIN_ENV, 5440)}MY_TOKEN=keep-me\n`;
    assert.equal(isProvisionedEnv(edited, MAIN_ENV), false);
  });

  it("rejects a different effective value when duplicate keys are reordered", () => {
    const mainEnv = "SECRET=first\nSECRET=last\n";
    const reordered = withDbPort(mainEnv, 5440).replace(
      "SECRET=first\nSECRET=last\n",
      "SECRET=last\nSECRET=first\n",
    );
    assert.equal(isProvisionedEnv(reordered, mainEnv), false);
  });

  it("rejects an .env that sets no DB_PORT", () => {
    assert.equal(isProvisionedEnv(MAIN_ENV, MAIN_ENV), false);
  });

  it("rejects an .env the main one has since moved on from", () => {
    const worktreeEnv = withDbPort(MAIN_ENV, 5440);
    assert.equal(isProvisionedEnv(worktreeEnv, `${MAIN_ENV}NEW=1\n`), false);
  });
});

describe("composeProjectName", () => {
  const withEnv = (content, fn) => {
    const root = mkdtempSync(path.join(tmpdir(), "compose-name-"));
    const dir = path.join(root, "My_Proj");
    mkdirSync(dir);
    try {
      if (content !== null) writeFileSync(path.join(dir, ".env"), content);
      fn(dir);
    } finally {
      rmSync(root, { recursive: true });
    }
  };

  it("normalizes the folder name the way Compose does", () => {
    assert.equal(composeProjectName("/r/My Proj.X_ü-1", {}), "myprojx_-1");
    assert.equal(composeProjectName("/r/_lead", {}), "lead");
  });

  it("prefers the environment, then the .env, over the folder name", () => {
    withEnv("COMPOSE_PROJECT_NAME=from-file\n", (dir) => {
      assert.equal(composeProjectName(dir, {}), "from-file");
      assert.equal(
        composeProjectName(dir, { COMPOSE_PROJECT_NAME: "from-env" }),
        "from-env",
      );
    });
  });

  it("falls back to the folder name when .env sets no project", () => {
    withEnv("DB_PORT=5440\n", (dir) => {
      assert.equal(composeProjectName(dir, {}), "my_proj");
    });
    withEnv(null, (dir) => {
      assert.equal(composeProjectName(dir, {}), "my_proj");
    });
  });
});

describe("applyPrune", () => {
  async function run(
    decisions,
    composeDown,
    others = [],
    projectName = (dir) => dir,
    stopServers = () => {},
  ) {
    const calls = [];
    const kept = await applyPrune(decisions, {
      worktrees: [
        ...decisions.map((d) => d.worktree).filter(Boolean),
        ...others,
      ],
      projectName,
      stopServers: async (dir) => {
        calls.push(`stop ${dir}`);
        await stopServers(dir);
      },
      composeDown: (dir) => {
        calls.push(`down ${dir}`);
        composeDown(dir);
      },
      removeWorktree: (dir) => calls.push(`remove ${dir}`),
      deleteBranch: (name) => calls.push(`branch ${name}`),
      log: (line) => calls.push(`log ${line}`),
    });
    return { kept, calls };
  }

  it("stops the dev servers, then takes the Postgres down, before removing the worktree and branch", async () => {
    const worktree = tree("fix/a");
    const { kept, calls } = await run(
      [{ branch: "fix/a", worktree }],
      () => {},
    );
    assert.deepEqual(kept, []);
    assert.deepEqual(calls, [
      `stop ${worktree.path}`,
      `down ${worktree.path}`,
      `remove ${worktree.path}`,
      "branch fix/a",
      "log pruned fix/a",
    ]);
  });

  it("keeps a worktree whose work was saved after the plan", async () => {
    const worktree = tree("fix/a");
    const calls = [];
    let saved = false;
    const kept = await applyPrune([{ branch: "fix/a", worktree }], {
      worktrees: [worktree],
      projectName: (dir) => dir,
      stopServers: async () => {
        saved = true; // a file lands while the dev servers stop
      },
      composeDown: (dir) => calls.push(`down ${dir}`),
      removeWorktree: (dir) => calls.push(`remove ${dir}`),
      deleteBranch: (name) => calls.push(`branch ${name}`),
      log: () => {},
      stakeAt: () => (saved ? ["?? draft.txt"] : []),
    });
    assert.equal(kept.length, 1);
    assert.match(kept[0].reason, /draft\.txt/);
    assert.deepEqual(calls, [`down ${worktree.path}`]);
  });

  it("keeps a branch committed to after the plan", async () => {
    const calls = [];
    const kept = await applyPrune([{ branch: "fix/a", tip: "aaa" }], {
      worktrees: [],
      projectName: (dir) => dir,
      stopServers: async () => {},
      composeDown: () => {},
      removeWorktree: () => {},
      deleteBranch: (name) => calls.push(`branch ${name}`),
      log: () => {},
      tipOf: () => "bbb",
    });
    assert.deepEqual(kept, [
      { branch: "fix/a", reason: "fix/a moved during the run" },
    ]);
    assert.deepEqual(calls, []);
  });

  it("keeps the worktree and branch, with the reason, when compose fails", async () => {
    const worktree = tree("fix/a");
    const { kept, calls } = await run([{ branch: "fix/a", worktree }], () => {
      throw new Error("Cannot connect to the Docker daemon");
    });
    assert.equal(kept.length, 1);
    assert.match(
      kept[0].reason,
      /docker compose down -v failed.*Docker daemon/,
    );
    assert.deepEqual(
      calls.filter((call) => /^(remove|branch) /.test(call)),
      [],
    );
  });

  it("keeps the worktree and branch, with the reason, when a dev server will not stop", async () => {
    const worktree = tree("fix/a");
    const { kept, calls } = await run(
      [{ branch: "fix/a", worktree }],
      () => {},
      [],
      undefined,
      () => {
        throw new Error("api (process group 42) survived SIGKILL");
      },
    );
    assert.equal(kept.length, 1);
    assert.match(kept[0].reason, /could not stop the dev servers.*survived/);
    assert.deepEqual(
      calls.filter((call) => /^(down|remove|branch) /.test(call)),
      [],
    );
  });

  it("keeps a worktree whose Compose project another checkout shares, without running down -v", async () => {
    const main = { path: "/a/X", branch: "main", main: true };
    const worktree = { path: "/b/X", branch: "fix/a", main: false };
    const { kept, calls } = await run(
      [{ branch: "fix/a", worktree }],
      () => {
        throw new Error("docker must not run");
      },
      [main],
      (dir) => composeProjectName(dir, {}),
    );
    assert.equal(kept.length, 1);
    assert.match(kept[0].reason, /project "x" is shared with \/a\/X/);
    assert.deepEqual(
      calls.filter((call) => /^(down|remove|branch) /.test(call)),
      [],
    );
  });

  it("needs no Docker for a branch without a worktree", async () => {
    const { kept, calls } = await run(
      [{ branch: "fix/a", worktree: null }],
      () => {
        throw new Error("docker must not run");
      },
    );
    assert.deepEqual(kept, []);
    assert.deepEqual(calls, ["branch fix/a", "log pruned fix/a"]);
  });

  it("keeps going after one worktree fails", async () => {
    const failing = tree("fix/a");
    const fine = tree("fix/b");
    const { kept, calls } = await run(
      [
        { branch: "fix/a", worktree: failing },
        { branch: "fix/b", worktree: fine },
      ],
      (dir) => {
        if (dir === failing.path) throw new Error("down");
      },
    );
    assert.deepEqual(
      kept.map((entry) => entry.branch),
      ["fix/a"],
    );
    assert.ok(calls.includes("branch fix/b"));
  });
});

describe("parseWorktrees", () => {
  it("reads path, branch and lock state, marking the first entry main", () => {
    const porcelain = [
      "worktree /repo",
      "HEAD 111",
      "branch refs/heads/main",
      "",
      "worktree /repo-65",
      "HEAD 222",
      "branch refs/heads/chore/65-mobile-release",
      "locked",
      "",
      "worktree /repo-detached",
      "HEAD 333",
      "detached",
      "",
    ].join("\n");
    assert.deepEqual(parseWorktrees(porcelain), [
      { path: "/repo", branch: "main", locked: false, main: true },
      {
        path: "/repo-65",
        branch: "chore/65-mobile-release",
        locked: true,
        main: false,
      },
      { path: "/repo-detached", branch: null, locked: false, main: false },
    ]);
  });
});
