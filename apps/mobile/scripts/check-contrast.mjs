// WCAG 2.x contrast audit for the semantic theme tokens (#576). Each pair is a
// foreground/background combination the app (or the coming form-error pattern)
// uses; the ratio must meet the threshold for its `kind` in BOTH themes.
// Run: `pnpm --filter @kavtsya/mobile contrast:check` (part of `pnpm verify`).
import fs from "node:fs";
import { fileURLToPath } from "node:url";

import { tokens } from "../src/theme/theme.generated.ts";

/** WCAG 2.x minimum contrast ratio per kind: 1.4.3 text, 1.4.11 non-text. */
export const THRESHOLD = { text: 4.5, "non-text": 3 };

/** `only` limits a pair to one theme when the code picks the token per theme. `where` names the file that uses the pair, or "planned" for the coming error pattern. */
export const PAIRS = [
  {
    role: "body text",
    fg: "foreground",
    bg: "background",
    kind: "text",
    where: "text.tsx Body/Title/Heading on screens, status-strip.tsx info",
  },
  {
    role: "body text on card",
    fg: "foreground",
    bg: "surface",
    kind: "text",
    where: "text.tsx on cards, text-field.tsx value, notice-banner.tsx info",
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
    where:
      "text.tsx, owner/campaigns.tsx, owner/[cafeId].tsx, status-strip.tsx info",
  },
  {
    role: "secondary text on card",
    fg: "text-secondary",
    bg: "surface",
    kind: "text",
    where: "cafe-balances.tsx, notice-banner.tsx info dismiss",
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
    role: "foreground text on primary surface",
    fg: "foreground",
    bg: "primary-surface",
    kind: "text",
    where:
      "register-cafe-form.tsx promise card, scan-workstation.tsx redeemed heading",
  },
  {
    role: "secondary text on primary surface",
    fg: "text-secondary",
    bg: "primary-surface",
    kind: "text",
    where: "scan-workstation.tsx redeemed reward and customer",
  },
  {
    role: "muted text on primary surface",
    fg: "text-muted",
    bg: "primary-surface",
    kind: "text",
    where: "scan-workstation.tsx redeemed balance",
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
    where: "status-strip.tsx solid danger title",
  },
  {
    role: "danger strip title",
    fg: "danger",
    bg: "danger-surface",
    kind: "text",
    where: "status-strip.tsx, notice-banner.tsx",
  },
  {
    role: "danger strip detail",
    fg: "text-secondary",
    bg: "danger-surface",
    kind: "text",
    where: "status-strip.tsx detail, notice-banner.tsx detail and dismiss",
  },
  {
    role: "danger strip icon",
    fg: "danger",
    bg: "danger-surface",
    kind: "non-text",
    where: "status-strip.tsx, notice-banner.tsx",
  },
  {
    role: "success strip text",
    fg: "foreground",
    bg: "success-surface",
    kind: "text",
    where: "status-strip.tsx solid success title",
  },
  {
    role: "success strip title",
    fg: "success",
    bg: "success-surface",
    kind: "text",
    where: "status-strip.tsx, notice-banner.tsx",
  },
  {
    role: "success strip detail",
    fg: "text-secondary",
    bg: "success-surface",
    kind: "text",
    where: "status-strip.tsx detail, notice-banner.tsx detail and dismiss",
  },
  {
    role: "success strip icon",
    fg: "success",
    bg: "success-surface",
    kind: "non-text",
    where: "status-strip.tsx, notice-banner.tsx",
  },
  {
    role: "solid success strip checkmark",
    fg: "success-foreground",
    bg: "success",
    kind: "non-text",
    where:
      "status-strip.tsx solid success badge in owner/[cafeId].tsx and owner/campaigns.tsx",
  },
  {
    role: "info strip icon on screen",
    fg: "text-muted",
    bg: "background",
    kind: "non-text",
    where: "status-strip.tsx in shift/request.tsx",
  },
  {
    role: "info strip icon on card",
    fg: "text-muted",
    bg: "surface",
    kind: "non-text",
    where: "notice-banner.tsx",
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
    role: "focus border on card",
    fg: "primary",
    bg: "surface",
    kind: "non-text",
    where: "register-cafe-form.tsx",
  },
  {
    role: "focus border on screen",
    fg: "primary",
    bg: "background",
    kind: "non-text",
    where: "register-cafe-form.tsx",
  },
  {
    role: "selected option border",
    fg: "primary",
    bg: "primary-surface",
    kind: "non-text",
    where: "radio-card.tsx selected, owner/[cafeId].tsx Reward choice",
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
 * Exact baseline ratios for failing pairs, keyed `theme:role`.
 * Remove an entry once its pair meets the threshold.
 */
export const KNOWN_FAILURES = new Map([
  // Field and strong borders are decorative-weight today; the form pattern
  // (#576) must pick border tokens that reach 3:1 or rely on another cue.
  ["light:field border on card", 1.6919458859148646],
  ["light:field border on screen", 1.5707202651371408],
  ["light:strong border on card", 2.491188050276647],
  ["light:strong border on screen", 2.312697815817677],
  ["dark:field border on card", 1.4204180913214535],
  ["dark:field border on screen", 2.2910725152531093],
  ["dark:strong border on card", 2.069088263014281],
  ["light:focus border on card", 1.8989836974167753],
  ["light:focus border on screen", 1.7629240991266977],
  ["light:selected option border", 1.581399290756923],
  // Dark card and primary surfaces are lighter than the screen, so
  // secondary text, muted text and placeholders lose contrast there.
  ["dark:secondary text on card", 4.042317573903476],
  ["dark:muted text on card", 3.0416513395777454],
  ["dark:placeholder", 3.0416513395777454],
  ["dark:secondary text on primary surface", 4.042317573903476],
  ["dark:muted text on primary surface", 3.0416513395777454],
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

/** Evaluate every pair in each theme against its threshold and baseline. */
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
      const floor = known.get(`${theme}:${p.role}`);
      const passes = ratio >= threshold;
      let status = passes ? "pass" : "FAIL";
      if (floor !== undefined) {
        status = "KNOWN";
        if (passes) status = "FAIL (now passes: remove from KNOWN_FAILURES)";
        else if (ratio < floor) status = "FAIL (below known floor)";
      }
      rows.push({
        theme,
        role: p.role,
        fg: p.fg,
        bg: p.bg,
        ratio,
        threshold,
        floor,
        status,
      });
    }
  }
  return rows;
}

export function renderTable(rows) {
  const head =
    "| theme | role | fg | bg | ratio | threshold | floor | result |\n|---|---|---|---|---|---|---|---|";
  const body = rows.map(
    (r) =>
      `| ${r.theme} | ${r.role} | ${r.fg} | ${r.bg} | ${r.ratio.toFixed(2)} | ${r.threshold} | ${r.floor?.toFixed(2) ?? "—"} | ${r.status} |`,
  );
  return [head, ...body].join("\n");
}

/** True when the audit should fail the build. */
export const hasFailures = (rows) =>
  rows.some((r) => r.status !== "pass" && r.status !== "KNOWN");

function main() {
  const { light, dark } = tokens;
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
