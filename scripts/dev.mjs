// Runs a dev server owned by this checkout, and stops only what this checkout
// started. Policy: docs/agents/workflow.md, "Working concurrently".
//
//   node scripts/dev.mjs api [args]     pnpm dev:api: the API on $PORT (3000)
//   node scripts/dev.mjs metro [args]   pnpm dev:mobile: Metro on --port (8081)
//   node scripts/dev.mjs stop           pnpm dev:stop
import { execFileSync, spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";
import { setTimeout as sleep } from "node:timers/promises";

/** Where a checkout records the servers it started: `<checkout>/.dev/<service>.json`. */
export const RECORD_DIR = ".dev";

const METRO = ["pnpm", "--filter", "@kavtsya/mobile", "start"];

const SERVICES = {
  // The API reads PORT from the environment first, then the checkout's .env.
  api: (args, root) => {
    const envFile = path.join(root, ".env");
    const fromFile = existsSync(envFile)
      ? parseEnv(readFileSync(envFile, "utf8")).PORT
      : undefined;
    return {
      command: ["pnpm", "--filter", "@kavtsya/api", "dev", ...args],
      port: Number(process.env.PORT ?? fromFile ?? 3000),
    };
  },
  metro: (args) => {
    const at = args.findIndex((arg) => /^(--port|-p)(=|$)/.test(arg));
    if (at === -1) {
      return {
        command: [...METRO, ...args, "--port", "8081"],
        port: 8081,
      };
    }
    const [, inline] = args[at].split("=");
    return {
      command: [...METRO, ...args],
      port: Number(inline ?? args[at + 1]),
    };
  },
};

/**
 * The leader's start time, which tells a live server from a recycled PID; null
 * once it is gone. Pinned to one locale and zone, since `lstart` follows both
 * and the shell that stops a server need not be the one that started it.
 */
function startTime(pid) {
  try {
    return execFileSync("ps", ["-o", "lstart=", "-p", String(pid)], {
      encoding: "utf8",
      env: { ...process.env, LC_ALL: "C", TZ: "UTC" },
    }).trim();
  } catch {
    return null;
  }
}

function groupAlive(pgid) {
  try {
    process.kill(-pgid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}

/**
 * Whether `record` still names the server it started: its leader runs with the
 * recorded start time. The leader's group holds only pnpm, whose script shells
 * open groups of their own, so once the leader is gone the record is stale.
 */
export function isLive(record, readStartTime = startTime) {
  return readStartTime(record.pgid) === record.lstart;
}

function readRecords(dir) {
  const recordDir = path.join(dir, RECORD_DIR);
  if (!existsSync(recordDir)) return [];
  return readdirSync(recordDir)
    .filter((file) => file.endsWith(".json"))
    .map((file) => ({
      file: path.join(recordDir, file),
      record: JSON.parse(readFileSync(path.join(recordDir, file), "utf8")),
    }));
}

/**
 * The process groups a server spans: its own and every group its descendants
 * opened. pnpm 11 runs each script's shell in a group of its own, so tsx and
 * expo never share the leader's group.
 */
export function serverGroups(pgid, table) {
  const groups = new Set([pgid]);
  const queue = table.filter((proc) => proc.pgid === pgid).map((p) => p.pid);
  while (queue.length > 0) {
    const parent = queue.shift();
    for (const proc of table.filter((p) => p.ppid === parent)) {
      groups.add(proc.pgid);
      queue.push(proc.pid);
    }
  }
  return [...groups];
}

function processTable() {
  return execFileSync("ps", ["-A", "-o", "pid=,ppid=,pgid="], {
    encoding: "utf8",
  })
    .trim()
    .split("\n")
    .map((line) => {
      const [pid, ppid, pgid] = line.trim().split(/\s+/).map(Number);
      return { pid, ppid, pgid };
    });
}

function signalGroups(groups, signal) {
  for (const group of groups.filter(groupAlive)) {
    try {
      process.kill(-group, signal);
    } catch (error) {
      if (error.code !== "ESRCH") throw error;
    }
  }
}

async function waitGone(groups, ms) {
  for (let waited = 0; waited < ms; waited += 100) {
    if (!groups.some(groupAlive)) return true;
    await sleep(100);
  }
  return !groups.some(groupAlive);
}

/**
 * Stops every server recorded in checkout `dir` and deletes its record:
 * SIGTERM to each of its process groups, then SIGKILL after 5 s. A record whose
 * group is gone or was replaced is just deleted. Throws, keeping the record,
 * when a group survives. Returns the records it stopped.
 */
export async function stopRecorded(dir) {
  const stopped = [];
  for (const { file, record } of readRecords(dir)) {
    if (isLive(record)) {
      const groups = serverGroups(record.pgid, processTable());
      signalGroups(groups, "SIGTERM");
      if (!(await waitGone(groups, 5000))) {
        signalGroups(groups, "SIGKILL");
        if (!(await waitGone(groups, 2000))) {
          throw new Error(
            `${record.service} (process groups ${groups.join(", ")}) survived SIGKILL`,
          );
        }
      }
      stopped.push(record);
    }
    rmSync(file, { force: true });
  }
  return stopped;
}

function checkoutRoot() {
  return execFileSync("git", ["rev-parse", "--show-toplevel"], {
    encoding: "utf8",
  }).trim();
}

async function start(service, args) {
  const root = checkoutRoot();
  const file = path.join(root, RECORD_DIR, `${service}.json`);
  if (existsSync(file)) {
    const running = JSON.parse(readFileSync(file, "utf8"));
    if (isLive(running)) {
      console.error(
        `${service} already runs in this checkout (process group ${running.pgid}, port ${running.port}). Run pnpm dev:stop first.`,
      );
      process.exit(1);
    }
  }
  const { command, port } = SERVICES[service](args, root);
  // Its own process group: the anchor a stop walks down from to the groups
  // pnpm opens beneath it.
  const child = spawn(command[0], command.slice(1), {
    cwd: root,
    stdio: "inherit",
    detached: true,
  });
  const record = {
    service,
    pgid: child.pid,
    lstart: startTime(child.pid),
    port,
    command: command.join(" "),
  };
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`);
  console.log(`${service}: process group ${child.pid} on port ${port}`);

  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    process.on(signal, () => {
      signalGroups(serverGroups(child.pid, processTable()), signal);
    });
  }
  child.on("exit", (code, signal) => {
    if (
      existsSync(file) &&
      JSON.parse(readFileSync(file, "utf8")).pgid === child.pid
    ) {
      rmSync(file, { force: true });
    }
    process.exit(code ?? (signal ? 1 : 0));
  });
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (command === "stop") {
    const stopped = await stopRecorded(checkoutRoot());
    for (const { service, pgid, port } of stopped) {
      console.log(`stopped ${service} (process group ${pgid}, port ${port})`);
    }
    if (stopped.length === 0) console.log("nothing recorded runs here");
    return;
  }
  if (!(command in SERVICES)) {
    console.error("usage: node scripts/dev.mjs <api|metro> [args] | stop");
    process.exit(2);
  }
  await start(command, args);
}

// Not `import.meta.main`: matches scripts/deps-check/check-deps.mjs.
if (process.argv[1] && import.meta.filename === path.resolve(process.argv[1])) {
  await main();
}
