// WCAG 2.x contrast audit for the semantic theme tokens (#576). Each pair is a
// foreground/background combination the app (or the coming form-error pattern)
// uses; the ratio must meet the threshold for its `kind` in BOTH themes.
// Run: `pnpm --filter @kavtsya/mobile contrast:check` (part of `pnpm verify`).
import fs from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { buildTheme } from "./build-theme.mjs";

/** WCAG 2.x minimum contrast ratio per kind: 1.4.3 text, 1.4.11 non-text. */
export const THRESHOLD = { text: 4.5, "non-text": 3 };

/** `only` limits a pair to one theme when the code picks the token per theme. `where` names the file that uses the pair, or "planned" for the coming error pattern. */
export const PAIRS = [
  {
    role: "body text",
    fg: "foreground",
    bg: "background",
    kind: "text",
    where: "text.tsx Body/Title/Heading on screens",
  },
  {
    role: "body text on card",
    fg: "foreground",
    bg: "surface",
    kind: "text",
    where: "text.tsx on cards; text-field.tsx value",
  },
  {
    role: "body text on raised",
    fg: "foreground",
    bg: "raised",
    kind: "text",
    where: "text.tsx on raised cards/sheets",
  },
  {
    role: "secondary text",
    fg: "text-secondary",
    bg: "background",
    kind: "text",
    where: "text.tsx, owner/campaigns.tsx, owner/[cafeId].tsx",
  },
  {
    role: "secondary text on card",
    fg: "text-secondary",
    bg: "surface",
    kind: "text",
    where: "cafe-balances.tsx, notice-banner.tsx icon",
  },
  {
    role: "muted text / hint",
    fg: "text-muted",
    bg: "background",
    kind: "text",
    where: "text.tsx Muted/SectionLabel, settings.tsx",
  },
  {
    role: "muted text on card",
    fg: "text-muted",
    bg: "surface",
    kind: "text",
    where: "cafe-balances.tsx, scan-workstation.tsx",
  },
  {
    role: "placeholder",
    fg: "text-muted",
    bg: "surface",
    kind: "text",
    where: "text-field.tsx, register-cafe-form.tsx",
  },
  {
    role: "link text",
    fg: "link",
    bg: "background",
    kind: "text",
    where: "scan-workstation.tsx, vorozhka-reveal.tsx",
  },
  {
    role: "link text on card",
    fg: "link",
    bg: "surface",
    kind: "text",
    where: "scan-workstation.tsx, vorozhka-reveal.tsx",
  },
  {
    role: "error text",
    fg: "danger",
    bg: "background",
    kind: "text",
    where: "text.tsx ErrorText; planned field error",
  },
  {
    role: "error text on card",
    fg: "danger",
    bg: "surface",
    kind: "text",
    where: "text.tsx ErrorText; planned field error",
  },
  {
    role: "primary button label",
    fg: "primary-foreground",
    bg: "primary",
    kind: "text",
    where: "button.tsx primary",
  },
  {
    role: "danger button label",
    fg: "danger-foreground",
    bg: "danger",
    kind: "text",
    where: "button.tsx danger label in light",
    only: "light",
  },
  {
    role: "danger button label dark",
    fg: "background",
    bg: "danger",
    kind: "text",
    where: "button.tsx danger label in dark",
    only: "dark",
  },
  {
    role: "quiet button label",
    fg: "text-secondary",
    bg: "background",
    kind: "text",
    where: "button.tsx quiet",
  },
  {
    role: "danger strip text",
    fg: "foreground",
    bg: "danger-surface",
    kind: "text",
    where: "notice-banner.tsx danger",
  },
  {
    role: "success strip text",
    fg: "foreground",
    bg: "success-surface",
    kind: "text",
    where: "notice-banner.tsx success",
  },
  {
    role: "warning strip text",
    fg: "foreground",
    bg: "warning-surface",
    kind: "text",
    where: "notice-banner.tsx warning",
  },
  {
    role: "info strip text",
    fg: "foreground",
    bg: "info-surface",
    kind: "text",
    where: "notice-banner.tsx info",
  },
  {
    role: "field border on card",
    fg: "border",
    bg: "surface",
    kind: "non-text",
    where: "text-field.tsx",
  },
  {
    role: "field border on screen",
    fg: "border",
    bg: "background",
    kind: "non-text",
    where: "text-field.tsx on background; planned",
  },
  {
    role: "strong border on card",
    fg: "border-strong",
    bg: "surface",
    kind: "non-text",
    where: "button.tsx secondary, notice-banner.tsx; planned",
  },
  {
    role: "strong border on screen",
    fg: "border-strong",
    bg: "background",
    kind: "non-text",
    where: "button.tsx secondary; planned",
  },
  {
    role: "error border on card",
    fg: "danger",
    bg: "surface",
    kind: "non-text",
    where: "planned field error border",
  },
  {
    role: "error border on screen",
    fg: "danger",
    bg: "background",
    kind: "non-text",
    where: "planned field error border",
  },
  {
    role: "focus ring on card",
    fg: "focus",
    bg: "surface",
    kind: "non-text",
    where: "planned field focus ring",
  },
  {
    role: "focus ring on screen",
    fg: "focus",
    bg: "background",
    kind: "non-text",
    where: "planned field focus ring",
  },
];

/**
 * Pairs that fail today, keyed `theme:role`, kept so `verify` stays green while
 * the tokens are fixed separately. A listed pair that starts passing fails the
 * check: delete its entry then, so the list cannot rot.
 */
export const KNOWN_FAILURES = new Set([
  // Field and strong borders are decorative-weight today; the form pattern
  // (#576) must pick border tokens that reach 3:1 or rely on another cue.
  "light:field border on card",
  "light:field border on screen",
  "light:strong border on card",
  "light:strong border on screen",
  "dark:field border on card",
  "dark:field border on screen",
  "dark:strong border on card",
  // Dark card surface is lighter than the screen, so muted text and
  // placeholders lose contrast on it.
  "dark:secondary text on card",
  "dark:muted text on card",
  "dark:placeholder",
]);

const hex = (c) => {
  const m = /^#([0-9a-f]{6})$/i.exec(c);
  if (!m) throw new Error(`Not an opaque #rrggbb colour: ${c}`);
  return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255);
};

/** WCAG 2.x relative luminance of an opaque `#rrggbb` colour. */
export function luminance(color) {
  const [r, g, b] = hex(color).map((v) =>
    v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.x contrast ratio, 1 to 21, order-independent. */
export function contrastRatio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Evaluate every pair in each theme. `status` is "pass", "FAIL", "KNOWN"
 * (listed failure still failing) or "FAIL (now passes: remove from KNOWN_FAILURES)".
 */
export function evaluate(themes, pairs = PAIRS, known = KNOWN_FAILURES) {
  const rows = [];
  for (const [theme, colors] of Object.entries(themes)) {
    for (const p of pairs) {
      if (p.only && p.only !== theme) continue;
      const fg = colors[p.fg];
      const bg = colors[p.bg];
      if (fg === undefined || bg === undefined)
        throw new Error(`Unknown token in "${p.role}": ${p.fg} / ${p.bg}`);
      const ratio = contrastRatio(fg, bg);
      const threshold = THRESHOLD[p.kind];
      const passes = ratio >= threshold;
      const isKnown = known.has(`${theme}:${p.role}`);
      const status = passes
        ? isKnown
          ? "FAIL (now passes: remove from KNOWN_FAILURES)"
          : "pass"
        : isKnown
          ? "KNOWN"
          : "FAIL";
      rows.push({
        theme,
        role: p.role,
        fg: p.fg,
        bg: p.bg,
        ratio,
        threshold,
        status,
      });
    }
  }
  return rows;
}

export function renderTable(rows) {
  const head =
    "| theme | role | fg | bg | ratio | threshold | result |\n|---|---|---|---|---|---|---|";
  const body = rows.map(
    (r) =>
      `| ${r.theme} | ${r.role} | ${r.fg} | ${r.bg} | ${r.ratio.toFixed(2)} | ${r.threshold} | ${r.status} |`,
  );
  return [head, ...body].join("\n");
}

/** True when the audit should fail the build. */
export const hasFailures = (rows) =>
  rows.some((r) => r.status !== "pass" && r.status !== "KNOWN");

function main() {
  const src = createRequire(import.meta.url).resolve(
    "@kavtsya/shared/design-tokens.json",
  );
  const { light, dark } = buildTheme(JSON.parse(fs.readFileSync(src, "utf8")));
  const rows = evaluate({ light, dark });
  console.log(renderTable(rows));
  if (hasFailures(rows)) {
    console.error("\ncontrast:check failed: see FAIL rows above.");
    process.exitCode = 1;
  }
}

const invokedDirectly =
  process.argv[1] &&
  fs.realpathSync(process.argv[1]) ===
    fs.realpathSync(fileURLToPath(import.meta.url));
if (invokedDirectly) main();
