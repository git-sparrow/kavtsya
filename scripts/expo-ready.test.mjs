import assert from "node:assert/strict";
import { test } from "node:test";
import { assess } from "./expo-ready.mjs";

const outdated = {
  status: 1,
  stderr: "",
  stdout: JSON.stringify({
    upToDate: false,
    dependencies: [
      { packageName: "expo", expectedVersionOrRange: "~57.0.34" },
      { packageName: "react-native", expectedVersionOrRange: "0.86.3" },
    ],
  }),
};
const times = {
  "expo@57.0.34": "2026-12-22T21:30:20.000Z",
  "react-native@0.86.3": "2026-12-01T00:00:00.000Z",
};
const run = (overrides) =>
  assess({
    check: outdated,
    publishedAt: async (name, version) => times[`${name}@${version}`],
    minutes: 1440,
    now: Date.parse("2026-12-23T12:00:00Z"),
    ...overrides,
  });

test("lists only the targets that are too fresh, with both times", async () => {
  const { code, lines } = await run();
  const report = lines.join("\n");
  assert.equal(code, 1);
  assert.match(
    report,
    /expo@57\.0\.34 {2}eligible 2026-12-23 21:31 UTC \(2026-12-23 23:31 Europe\/Kyiv\)/,
  );
  assert.doesNotMatch(report, /react-native@/);
});

test("is ready once the youngest target has aged", async () => {
  const { code } = await run({ now: Date.parse("2026-12-23T21:31:00Z") });
  assert.equal(code, 0);
});

test("never claims readiness without complete information", async () => {
  const later = Date.parse("2027-01-01T00:00:00Z");
  const upToDate = JSON.stringify({ dependencies: [], upToDate: true });
  const cases = {
    "offline Expo says up to date": {
      check: {
        status: 0,
        stdout: upToDate,
        stderr: "Dependency validation is unreliable in offline-mode",
      },
    },
    "Expo fell back to its bundled map": {
      check: {
        ...outdated,
        stderr: "Using local dependency map expo/bundledNativeModules.json",
      },
    },
    "Expo's check crashed": {
      check: { status: 1, stdout: "", stderr: "ECONNREFUSED" },
    },
    "a version has no publication time": {
      publishedAt: async () => undefined,
    },
    "the registry lookup fails": {
      publishedAt: async () => {
        throw new Error("E503");
      },
    },
    "no release age is configured": { minutes: Number("undefined") },
  };
  for (const [name, overrides] of Object.entries(cases)) {
    const { code } = await run({ now: later, ...overrides });
    assert.equal(code, 2, name);
  }
});
