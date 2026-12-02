import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { RECORD_DIR, isLive, stopRecorded } from "./dev.mjs";

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const lstart = (pid) =>
  execFileSync("ps", ["-o", "lstart=", "-p", String(pid)], {
    encoding: "utf8",
    env: { ...process.env, LC_ALL: "C", TZ: "UTC" },
  }).trim();

/**
 * A checkout running a recorded server. Like pnpm 11, which runs each script's
 * shell in a process group of its own, the leader starts its `sleep` (standing
 * in for tsx or expo) in a new group: `set -m` gives every background job one.
 */
function checkoutWithServer(service) {
  const dir = mkdtempSync(path.join(tmpdir(), "dev-"));
  const leader = spawn("sh", ["-c", "set -m; sleep 300 & echo $!; wait"], {
    detached: true,
    stdio: ["ignore", "pipe", "ignore"],
  });
  const child = new Promise((resolve) =>
    leader.stdout.once("data", (data) => resolve(Number(String(data).trim()))),
  );
  mkdirSync(path.join(dir, RECORD_DIR));
  const file = path.join(dir, RECORD_DIR, `${service}.json`);
  writeFileSync(
    file,
    JSON.stringify({
      service,
      pgid: leader.pid,
      lstart: lstart(leader.pid),
      port: 3000,
    }),
  );
  return { dir, file, leader, child };
}

describe("stopRecorded", () => {
  const cleanup = [];
  after(() => {
    for (const { dir, leader, childPid } of cleanup) {
      for (const group of [leader.pid, childPid]) {
        try {
          process.kill(-group, "SIGKILL");
        } catch {}
      }
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("stops every process group its own checkout's server spans and leaves another checkout's running", async () => {
    const mine = checkoutWithServer("api");
    const theirs = checkoutWithServer("api");
    const myChild = await mine.child;
    const theirChild = await theirs.child;
    cleanup.push(
      { ...mine, childPid: myChild },
      { ...theirs, childPid: theirChild },
    );

    const stopped = await stopRecorded(mine.dir);

    assert.deepEqual(
      stopped.map((record) => record.pgid),
      [mine.leader.pid],
    );
    assert.equal(alive(myChild), false, "the server in its own group went too");
    assert.equal(existsSync(mine.file), false);
    assert.equal(alive(theirChild), true);
    assert.equal(existsSync(theirs.file), true);
  });

  it("drops a record whose group has exited, signalling nothing", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "dev-"));
    mkdirSync(path.join(dir, RECORD_DIR));
    const file = path.join(dir, RECORD_DIR, "metro.json");
    const done = spawn("true", { detached: true });
    await new Promise((resolve) => done.on("exit", resolve));
    writeFileSync(
      file,
      JSON.stringify({ service: "metro", pgid: done.pid, lstart: "x" }),
    );

    assert.deepEqual(await stopRecorded(dir), []);
    assert.equal(existsSync(file), false);
    rmSync(dir, { recursive: true });
  });
});

describe("isLive", () => {
  const record = { pgid: 42, lstart: "Wed Dec  2 10:00:00 2026" };

  it("accepts the leader it recorded", () => {
    assert.equal(
      isLive(record, () => record.lstart),
      true,
    );
  });

  it("refuses a leader PID that now belongs to a later process", () => {
    assert.equal(
      isLive(record, () => "Wed Dec  2 11:30:00 2026"),
      false,
    );
  });

  it("refuses a record whose leader is gone, even if a group of that ID exists", () => {
    assert.equal(
      isLive(record, () => null),
      false,
    );
  });
});
