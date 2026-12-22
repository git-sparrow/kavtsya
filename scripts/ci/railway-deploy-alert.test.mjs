import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(
  new URL("railway-deploy-alert.sh", import.meta.url),
);
const openIssue = [{ number: 7, title: "Railway did not deploy: api" }];

let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "deploy-alert-"));
});
afterEach(() => rmSync(dir, { recursive: true }));

/** Runs the script against a fake `gh`; returns the issue commands it issued. */
function alert({ state, description, issues = [] }) {
  const log = join(dir, "log");
  writeFileSync(log, "");
  writeFileSync(
    join(dir, "gh"),
    `#!/usr/bin/env bash
[ "$2" = list ] && { echo '${JSON.stringify(issues)}'; exit; }
echo "$2 $3" >>"$LOG"
while [ $# -gt 0 ]; do [ "$1" = --body-file ] && cat "$2" >>"$LOG"; shift; done
`,
  );
  chmodSync(join(dir, "gh"), 0o755);
  execFileSync("bash", [script], {
    env: {
      PATH: `${dir}:${process.env.PATH}`,
      LOG: log,
      REPO: "o/r",
      CONTEXT: "kavtsya - api",
      SHA: "474092d0000",
      MESSAGE: "fix: something",
      TARGET_URL: "https://railway.example",
      STATE: state,
      DESCRIPTION: description,
    },
  });
  return readFileSync(log, "utf8");
}

describe("railway-deploy-alert", () => {
  it("says a deploy was skipped, why, and what to do", () => {
    const log = alert({
      state: "failure",
      description: "Skipped - CI check suite failed",
    });
    assert.match(log, /^create /);
    assert.match(log, /\*\*Skipped - CI check suite failed\*\*/);
    assert.match(log, /#a-skipped-deploy/);
    assert.doesNotMatch(log, /build logs/);
  });

  it("points a failed deploy at its build logs", () => {
    const log = alert({ state: "failure", description: "Deployment failed" });
    assert.match(log, /\*\*Deployment failed\*\*/);
    assert.match(log, /build logs/);
    assert.doesNotMatch(log, /#a-skipped-deploy/);
  });

  it("comments on the open issue when a deploy fails again", () => {
    const log = alert({
      state: "failure",
      description: "Deployment failed",
      issues: openIssue,
    });
    assert.match(log, /^comment 7/);
  });

  it("keeps the issue open when a later commit needs no deploy", () => {
    const log = alert({
      state: "success",
      description: "No deployment needed - watched paths not modified",
      issues: openIssue,
    });
    assert.equal(log, "");
  });

  it("closes the issue after a real deploy", () => {
    const log = alert({
      state: "success",
      description: "Success - api.kavtsya.com",
      issues: openIssue,
    });
    assert.match(log, /close 7/);
  });
});
