// Read-only check before an Expo realignment: are the versions Expo wants old
// enough for pnpm's minimumReleaseAge? `pnpm expo:ready` exits 0 when ready, 1
// when a target is too fresh, 2 when it cannot tell.
import { execFile, spawnSync } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

// Expo CLI warns and carries on with stale data, up to reporting "up to date",
// when it cannot read Expo's live version map.
const STALE = /local dependency map|unreliable/i;

const format = (date, timeZone) =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone,
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);

const unknown = (reason) => ({
  code: 2,
  lines: [`Cannot tell whether the update is ready: ${reason}`],
});

/**
 * `check` is the finished `expo install --check --json` run, `publishedAt(name,
 * version)` resolves to the registry's publication time.
 */
export async function assess({ check, publishedAt, minutes, now }) {
  if (!Number.isInteger(minutes) || minutes <= 0)
    return unknown("pnpm reports no minimumReleaseAge.");
  if (STALE.test(check.stderr))
    return unknown(
      `Expo's live version map was not read.\n${check.stderr.trim()}`,
    );
  let report;
  try {
    report = JSON.parse(check.stdout);
  } catch {
    return unknown(`Expo's check failed.\n${check.stderr.trim()}`);
  }
  const { dependencies, upToDate } = report;
  if (upToDate === true && check.status === 0)
    return { code: 0, lines: ["Expo packages are up to date."] };
  if (!Array.isArray(dependencies) || dependencies.length === 0)
    return unknown("Expo's check returned no target versions.");

  const targets = [];
  for (const { packageName, expectedVersionOrRange } of dependencies) {
    // The floor of `~x.y.z` or `^x.y.z` is the oldest version that satisfies it.
    const version = /^[~^]?(\d+\.\d+\.\d+(-[\w.-]+)?)$/.exec(
      expectedVersionOrRange,
    )?.[1];
    if (!version)
      return unknown(
        `unreadable target ${packageName}@${expectedVersionOrRange}.`,
      );
    let published;
    try {
      published = Date.parse(await publishedAt(packageName, version));
    } catch (error) {
      return unknown(
        `no publication time for ${packageName}@${version}: ${error.message}`,
      );
    }
    if (Number.isNaN(published))
      return unknown(`no publication time for ${packageName}@${version}.`);
    targets.push({
      spec: `${packageName}@${version}`,
      // Rounded up, so the printed minute is never too early.
      eligibleAt: Math.ceil((published + minutes * 60_000) / 60_000) * 60_000,
    });
  }

  const young = targets.filter((target) => target.eligibleAt > now);
  if (young.length === 0)
    return {
      code: 0,
      lines: [
        "Ready. Every direct target is old enough:",
        ...targets.map((target) => `  ${target.spec}`),
        "pnpm still checks their dependencies at install. Follow docs/agents/dependency-updates.md#expo-track.",
        "If react-native, react-native-* or a native expo-* package moves, rebuild the dev build and smoke the app.",
      ],
    };
  const last = Math.max(...young.map((target) => target.eligibleAt));
  const when = (time) =>
    `${format(time, "UTC")} UTC (${format(time, "Europe/Kyiv")} Europe/Kyiv)`;
  return {
    code: 1,
    lines: [
      "Not ready. Too fresh to install:",
      ...young.map(
        (target) => `  ${target.spec}  eligible ${when(target.eligibleAt)}`,
      ),
      `Run this again after ${when(last)}.`,
    ],
  };
}

async function main() {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
  const run = promisify(execFile);
  const pnpm = async (...args) =>
    (await run("pnpm", args, { cwd: root, maxBuffer: 64 * 1024 * 1024 }))
      .stdout;
  const result = await assess({
    check: spawnSync(
      "npx",
      ["--no-install", "expo", "install", "--check", "--json"],
      { cwd: path.join(root, "apps/mobile"), encoding: "utf8" },
    ),
    publishedAt: async (name, version) =>
      JSON.parse(await pnpm("view", name, "time", "--json"))[version],
    minutes: Number(await pnpm("config", "get", "minimumReleaseAge")),
    now: Date.now(),
  });
  console.log(result.lines.join("\n"));
  process.exitCode = result.code;
}

if (import.meta.main) {
  await main().catch((error) => {
    const { code, lines } = unknown(error.message);
    console.log(lines.join("\n"));
    process.exitCode = code;
  });
}
