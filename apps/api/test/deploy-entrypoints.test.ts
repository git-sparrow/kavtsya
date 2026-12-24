import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { bundleNames } from "../scripts/build";

const repoRoot = join(import.meta.dirname, "../../..");
const read = (path: string) => readFileSync(join(repoRoot, path), "utf8");

/** Every bundle a deploy runs: `node dist/<name>.mjs` commands, cron names, CMD. */
function bundlesRunByDeploy(): Set<string> {
  const railway = read(".railway/railway.ts");
  const dockerfile = read("apps/api/Dockerfile");
  const names = [
    ...railway.matchAll(/node dist\/([\w-]+)\.mjs/g),
    ...railway.matchAll(/cron\(\s*"([\w-]+)"/g),
    ...dockerfile.matchAll(/^CMD \["node", "dist\/([\w-]+)\.mjs"\]/gm),
  ].map((m) => m[1] as string);
  return new Set(names);
}

const RUN_BY_HAND = ["delete-account", "repeat-deletions"];

test("the deploy runs every built entrypoint except the ones run by hand", () => {
  const deployed = bundlesRunByDeploy();
  expect(RUN_BY_HAND.filter((name) => deployed.has(name))).toEqual([]);
  expect([...deployed, ...RUN_BY_HAND].sort()).toEqual([...bundleNames].sort());
});
