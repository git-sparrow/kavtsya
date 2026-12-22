import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { expect, test } from "vitest";

import {
  auditQuietTokenUses,
  contrastRatio,
  evaluate,
  hasFailures,
  KNOWN_FAILURES,
  PAIRS,
  readSources,
  renderTable,
} from "../scripts/check-contrast.mjs";
import { tokens } from "../src/theme/theme.generated";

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

  const baseline = new Map([["light:r", 4.47]]);
  const known = evaluate(themes, pair("text"), baseline);
  expect(known[0]?.status).toBe("KNOWN");
  expect(hasFailures(known)).toBe(false);

  const stale = evaluate(themes, pair("text", "ok"), baseline);
  expect(stale[0]?.status).toMatch(/^FAIL \(now passes/);
  expect(hasFailures(stale)).toBe(true);
});

test("a known pair below its floor fails even when the displayed ratio matches the floor", () => {
  const rows = evaluate(themes, pair("text"), new Map([["light:r", 4.48]]));
  expect(rows[0]?.status).toBe("FAIL (below known floor)");
  expect(hasFailures(rows)).toBe(true);
  expect(renderTable(rows)).toContain("| 4.48 | 4.5 | 4.48 | FAIL");
});

test("an unknown token name throws", () => {
  expect(() => evaluate(themes, pair("text", "nope"))).toThrow(/Unknown token/);
});

test("a translucent ground is composited before measuring contrast", () => {
  const [row] = evaluate(themes, [
    {
      ...pair("text", "ok")[0],
      bgOverlay: { color: "base.black", opacity: 0.5 },
    },
  ]);
  expect(row?.ratio).toBeCloseTo(5.28, 2);
  expect(row?.bg).toBe("bg + base.black at 50%");
  expect(row?.status).toBe("pass");
});

test("the audit rejects the old white toggle knob in both themes", () => {
  const knob = PAIRS.find((p) => p.role === "toggle on knob");
  if (!knob) throw new Error("Missing toggle on knob contrast pair");
  expect(knob).toMatchObject({
    fg: "primary-foreground",
    bg: "primary",
    kind: "non-text",
  });
  const rows = evaluate({ light: tokens.light, dark: tokens.dark }, [
    { ...knob, fg: "base.white" },
  ]);
  expect(rows.map((row) => row.status)).toEqual(["FAIL", "FAIL"]);
  expect(hasFailures(rows)).toBe(true);
});

test.each([
  ["Scanner Mode banner text", "light", "neutral.100", "secondary"],
  ["Scanner Mode banner text", "dark", "foreground", "surface"],
  ["Badge text", "light", "neutral.100", "secondary"],
  ["Badge text", "dark", "primary-foreground", "primary"],
  ["reveal ordinary progress increment", "dark", "primary", "surface"],
  ["reveal reward-ready label", "dark", "link", "primary-surface"],
])("audits %s in %s", (role, only, fg, bg) => {
  expect(PAIRS).toContainEqual(
    expect.objectContaining({ role, only, fg, bg, kind: "text" }),
  );
});

test.each([
  ["danger strip title", "danger", "danger-surface", "text"],
  ["danger strip detail", "text-secondary", "danger-surface", "text"],
  ["danger strip icon", "danger", "danger-surface", "non-text"],
  ["success strip title", "success", "success-surface", "text"],
  ["success strip detail", "text-secondary", "success-surface", "text"],
  ["success strip icon", "success", "success-surface", "non-text"],
  [
    "solid success strip checkmark",
    "success-foreground",
    "success",
    "non-text",
  ],
  [
    "foreground text on primary surface",
    "foreground",
    "primary-surface",
    "text",
  ],
  [
    "secondary text on primary surface",
    "card-text-secondary",
    "primary-surface",
    "text",
  ],
  [
    "muted text on primary surface",
    "card-text-muted",
    "primary-surface",
    "text",
  ],
  ["secondary text on card", "card-text-secondary", "surface", "text"],
  ["muted text on card", "card-text-muted", "surface", "text"],
  [
    "unselected radio ring while pressed",
    "text-muted",
    "primary-surface",
    "non-text",
  ],
  ["info strip icon on screen", "text-muted", "background", "non-text"],
  ["info strip icon on card", "card-text-muted", "surface", "non-text"],
  ["field label", "foreground", "background", "text"],
  ["field border on card", "border-strong", "surface", "non-text"],
  ["field border on screen", "border-strong", "background", "non-text"],
])("audits %s in both themes", (role, fg, bg, kind) => {
  const audited = PAIRS.find((entry) => entry.role === role);
  expect(audited).toMatchObject({ fg, bg, kind });
  expect(audited?.only).toBeUndefined();
});

test("the audit rejects the old quiet shades on dark cards, with no exceptions", () => {
  expect(KNOWN_FAILURES.size).toBe(0);
  const cards = PAIRS.filter((p) => p.fg.startsWith("card-text-")).filter(
    (p) => p.kind === "text",
  );
  expect(cards).toHaveLength(4);
  const old = cards.map((p) => ({ ...p, fg: p.fg.replace("card-", "") }));
  const rows = evaluate({ dark: tokens.dark }, old);
  expect(rows.map((row) => row.status)).toEqual(Array(4).fill("FAIL"));
});

test("a new use of a plain quiet token fails the audit, an icon colour does not", () => {
  const sources = readSources();
  expect(auditQuietTokenUses(sources)).toEqual([]);

  const file = "components/stat-card.tsx";
  const source = sources.get(file) ?? "";
  const misuse = source.replace('"card-text-muted"', '"text-muted"');
  expect(misuse).not.toBe(source);
  expect(auditQuietTokenUses(new Map(sources).set(file, misuse))).toEqual([
    expect.stringContaining(file),
  ]);

  const icon = `${source}<Icon color={t.c["text-muted"]} />`;
  expect(auditQuietTokenUses(new Map(sources).set(file, icon))).toEqual([]);
});

test("the CLI reports the audit for the shipped theme tokens", () => {
  const rows = evaluate({ light: tokens.light, dark: tokens.dark });
  expect(hasFailures(rows)).toBe(false);
  const script = fileURLToPath(
    new URL("../scripts/check-contrast.mjs", import.meta.url),
  );
  const output = execFileSync("node", [script], { encoding: "utf8" });
  expect(output.trimEnd()).toBe(renderTable(rows));
});

test.each([
  ["light", "link"],
  ["dark", "primary"],
])("audits the selected radio dot in %s", (only, fg) => {
  expect(PAIRS).toContainEqual(
    expect.objectContaining({
      role: "selected radio dot",
      only,
      fg,
      bg: "primary-surface",
      kind: "non-text",
    }),
  );
});
