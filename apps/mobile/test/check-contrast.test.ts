import { expect, test } from "vitest";

import {
  contrastRatio,
  evaluate,
  hasFailures,
  PAIRS,
  renderTable,
} from "../scripts/check-contrast.mjs";

test("contrast ratio matches WCAG reference values", () => {
  expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
  expect(contrastRatio("#ffffff", "#000000")).toBeCloseTo(21, 5);
  expect(contrastRatio("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
  expect(contrastRatio("#123456", "#123456")).toBe(1);
});

const themes = {
  light: { fg: "#777777", bg: "#ffffff", ok: "#000000" },
};
const pair = (kind: "text" | "non-text", fg = "fg") => [
  { role: "r", fg, bg: "bg", kind, where: "test" },
];

test("threshold derives from kind", () => {
  expect(evaluate(themes, pair("text"))[0]?.status).toBe("FAIL");
  expect(evaluate(themes, pair("non-text"))[0]?.status).toBe("pass");
});

test("failures are reported, known failures do not fail, stale known ones do", () => {
  const failing = evaluate(themes, pair("text"));
  expect(hasFailures(failing)).toBe(true);

  const known = evaluate(themes, pair("text"), new Set(["light:r"]));
  expect(known[0]?.status).toBe("KNOWN");
  expect(hasFailures(known)).toBe(false);

  const stale = evaluate(themes, pair("text", "ok"), new Set(["light:r"]));
  expect(hasFailures(stale)).toBe(true);
});

test("an unknown token name throws", () => {
  expect(() => evaluate(themes, pair("text", "nope"))).toThrow(/Unknown token/);
});

test("the real theme has no unlisted failures and no stale known ones", async () => {
  const { tokens } = await import("../src/theme/theme.generated");
  const rows = evaluate({ light: tokens.light, dark: tokens.dark });
  expect(rows.length).toBeGreaterThan(PAIRS.length);
  expect(hasFailures(rows)).toBe(false);
  expect(renderTable(rows)).toContain("| theme | role |");
});
