// WCAG 2.x contrast audit for the semantic theme tokens (#576). Each pair is a
// foreground/background combination the app uses in the specified theme(s). Text
// pairs are also read from the code (contrast-pairs.mjs), and one missing here
// fails the check. Borders, icons and chart bars are listed by hand.
// Run: `pnpm --filter @kavtsya/mobile contrast:check` (part of `pnpm verify`).
import fs from "node:fs";
import { fileURLToPath } from "node:url";

import { tokens } from "../src/theme/theme.generated.ts";
import { findTextPairs, readSources } from "./contrast-pairs.mjs";

/**
 * WCAG 2.x minimum contrast ratio per kind: 1.4.3 text, 1.4.11 non-text. 1.4.3
 * sets no minimum for a logo.
 */
export const THRESHOLD = { text: 4.5, "non-text": 3, logo: 1 };

/**
 * `only` limits a pair to one theme, and dotted names resolve against the palette,
 * and `#rrggbb` is itself. `file` limits a pair found in the code to one file.
 * @type {{role: string, fg: string, bg: string, bgOverlay?: {color: string, opacity: number}, kind: keyof typeof THRESHOLD, only?: "light" | "dark", file?: string, where: string}[]}
 */
export const PAIRS = [
  {
    role: "body text",
    fg: "foreground",
    bg: "background",
    kind: "text",
    where:
      "text.tsx Body/Title/Heading on screens, status-strip.tsx info, VorozhkaReveal Café name and fortune body outside the glow (forced dark)",
  },
  {
    role: "body text on card",
    fg: "foreground",
    bg: "surface",
    kind: "text",
    where:
      "text.tsx on cards, text-field.tsx value, notice-banner.tsx info, ClosedCafeRow name/closure/balance in cafe-balances.tsx",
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
    fg: "card-text-secondary",
    bg: "surface",
    kind: "text",
    where: [
      "CafeCardHeader Reward name (collecting and redemption success)",
      "RewardReadyCard balance",
      "VorozhkaReveal ordinary progress remainder (forced dark)",
      "ConfirmDialog consequences (account deletion, remove barista, end shift)",
      "ScanWorkstation issued balance and reward-ready spend summary",
      "RedemptionSheet Reward/Café and instructions before redemption",
      "SegmentedControl unselected Analytics period",
      "Program editor unselected Reward type (RadioCard) and saved-program explanation",
      "Campaigns Free offer detail",
      "CafeOwner home returning-Customer stat",
      "NoticeBanner info detail (shift ended)",
    ].join(", "),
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
    fg: "card-text-muted",
    bg: "surface",
    kind: "text",
    where: [
      "CafeRow collecting balance",
      "RedemptionSuccess remaining balance and QRPlate cues in the open RedemptionSheet",
      "Analytics default StatCard labels and peak-hours heading/hour ticks",
      "Settings identity email and ListGroup row captions at rest",
      "Roster poster help, pending request and barista details",
      "Shifts active and ended row details",
      "Program editor unselected discount unit (RadioCard)",
    ].join(", "),
  },
  {
    role: "field label",
    fg: "foreground",
    bg: "background",
    kind: "text",
    where: "text-field.tsx",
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
    fg: "card-text-secondary",
    bg: "primary-surface",
    kind: "text",
    where: [
      "ScanWorkstation redeemed Reward and Customer",
      "ConsentCard push permission explanation",
      "ConsentCard quiet button",
      "MemberCodeCard hint",
    ].join(", "),
  },
  {
    role: "muted text on primary surface",
    fg: "card-text-muted",
    bg: "primary-surface",
    kind: "text",
    where:
      "ScanWorkstation redeemed balance, Analytics repeat-Customer StatCard label, Program editor selected discount unit (RadioCard), Settings ListGroup captions while pressed",
  },
  {
    role: "link text on card",
    fg: "link",
    bg: "surface",
    kind: "text",
    where: "ScanWorkstation reward-ready label on its confirm card",
  },
  {
    role: "reveal gold over screen",
    fg: "primary",
    bg: "background",
    kind: "text",
    only: "dark",
    where: "VorozhkaReveal heading and fortune lead outside the glow",
  },
  {
    role: "reveal gold over peak glow",
    fg: "primary",
    bg: "background",
    bgOverlay: { color: "primary.400", opacity: 0.26 },
    kind: "text",
    only: "dark",
    where: "VorozhkaReveal heading and fortune lead over the radial glow",
  },
  {
    role: "reveal body text over peak glow",
    fg: "foreground",
    bg: "background",
    bgOverlay: { color: "primary.400", opacity: 0.26 },
    kind: "text",
    only: "dark",
    where: "VorozhkaReveal Café name and fortune body over the radial glow",
  },
  {
    role: "reveal ordinary progress increment",
    fg: "primary",
    bg: "surface",
    kind: "text",
    only: "dark",
    where: "VorozhkaReveal ordinary progress '+1 Зернятко'",
  },
  {
    role: "reveal reward-ready label",
    fg: "link",
    bg: "primary-surface",
    kind: "text",
    only: "dark",
    where: "VorozhkaReveal reward-ready progress label",
  },
  {
    role: "Scanner Mode banner text",
    fg: "neutral.100",
    bg: "secondary",
    kind: "text",
    only: "light",
    where: "ShiftBanner Café and barista name",
  },
  {
    role: "Scanner Mode banner text",
    fg: "foreground",
    bg: "surface",
    kind: "text",
    only: "dark",
    where: "ShiftBanner Café and barista name",
  },
  {
    role: "Badge text",
    fg: "neutral.100",
    bg: "secondary",
    kind: "text",
    only: "light",
    where: "Badge in Settings identity and CafeOwner home PRO rows",
  },
  {
    role: "Badge text",
    fg: "primary-foreground",
    bg: "primary",
    kind: "text",
    only: "dark",
    where: "Badge in Settings identity and CafeOwner home PRO rows",
  },
  {
    role: "camera caption",
    fg: "neutral.100",
    bg: "secondary.900",
    kind: "text",
    where:
      "ScanWorkstation live Customer QR caption, shift/request.tsx live/submitting and permission captions",
  },
  {
    role: "toggle on knob",
    fg: "primary-foreground",
    bg: "primary",
    kind: "non-text",
    where: "Settings push consent switch on",
  },
  {
    role: "toggle off knob and outline",
    fg: "text-muted",
    bg: "surface",
    kind: "non-text",
    where: "Settings push consent switch off at rest",
  },
  {
    role: "toggle off knob and outline while pressed",
    fg: "text-muted",
    bg: "primary-surface",
    kind: "non-text",
    where: "Settings push consent switch off while pressed",
  },
  {
    role: "error text",
    fg: "danger",
    bg: "background",
    kind: "text",
    where: "text-field.tsx",
  },
  {
    role: "error text on card",
    fg: "danger",
    bg: "surface",
    kind: "text",
    where: "text-field.tsx",
  },
  {
    role: "primary button label",
    fg: "primary-foreground",
    bg: "primary",
    kind: "text",
    where: "button.tsx primary",
  },
  {
    role: "primary button edge on screen",
    fg: "primary-border",
    bg: "background",
    kind: "non-text",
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
    where:
      "button.tsx quiet, VorozhkaReveal reward-ready 'Пізніше' (forced dark)",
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
    fg: "card-text-muted",
    bg: "surface",
    kind: "non-text",
    where: "notice-banner.tsx",
  },
  {
    role: "info notice dismiss icon",
    fg: "card-text-secondary",
    bg: "surface",
    kind: "non-text",
    where: "NoticeBanner shift-ended dismiss",
  },
  {
    role: "field border on card",
    fg: "border-strong",
    bg: "surface",
    kind: "non-text",
    where: "text-field.tsx",
  },
  {
    role: "field border on screen",
    fg: "border-strong",
    bg: "background",
    kind: "non-text",
    where: "text-field.tsx on background",
  },
  {
    role: "strong border on card",
    fg: "border-strong",
    bg: "surface",
    kind: "non-text",
    where: "button.tsx secondary, notice-banner.tsx",
  },
  {
    role: "strong border on screen",
    fg: "border-strong",
    bg: "background",
    kind: "non-text",
    where: "button.tsx secondary",
  },
  {
    role: "error border on card",
    fg: "danger",
    bg: "surface",
    kind: "non-text",
    where: "text-field.tsx error border",
  },
  {
    role: "error border on screen",
    fg: "danger",
    bg: "background",
    kind: "non-text",
    where: "text-field.tsx error border",
  },
  {
    role: "selected radio dot",
    only: "light",
    fg: "link",
    bg: "primary-surface",
    kind: "non-text",
    where: "radio-card.tsx",
  },
  {
    role: "selected radio dot",
    only: "dark",
    fg: "primary",
    bg: "primary-surface",
    kind: "non-text",
    where: "radio-card.tsx",
  },
  {
    role: "unselected radio ring while pressed",
    fg: "text-muted",
    bg: "primary-surface",
    kind: "non-text",
    where: "Settings appearance RadioRow",
  },
  {
    role: "focus ring on card",
    fg: "focus",
    bg: "surface",
    kind: "non-text",
    where: "text-field.tsx focus ring",
  },
  {
    role: "focus ring on screen",
    fg: "focus",
    bg: "background",
    kind: "non-text",
    where: "text-field.tsx focus ring",
  },
  {
    role: "danger row while pressed",
    fg: "danger",
    bg: "primary-surface",
    kind: "text",
    where: "list-row.tsx RowText, danger tone",
  },
  {
    role: "on-shift text on card",
    fg: "success",
    bg: "surface",
    kind: "text",
    where: "roster.tsx and shifts.tsx on-shift line",
  },
  {
    role: "success count pill",
    fg: "success-foreground",
    bg: "success",
    kind: "text",
    where: "staff-list.tsx CountPill",
  },
  {
    role: "success strip detail on card",
    fg: "card-text-secondary",
    bg: "success-surface",
    kind: "text",
    where: "status-strip.tsx detail inside a sheet",
  },
  {
    role: "avatar initial",
    fg: "link",
    bg: "primary-surface",
    kind: "text",
    only: "light",
    where: "avatar.tsx",
  },
  {
    role: "avatar initial",
    fg: "primary",
    bg: "primary-surface",
    kind: "text",
    only: "dark",
    where: "avatar.tsx",
  },
  {
    role: "Apple button title",
    fg: "#000000",
    bg: "#ffffff",
    kind: "text",
    only: "light",
    where: "social-sign-in-buttons.tsx",
  },
  {
    role: "Apple button title",
    fg: "#ffffff",
    bg: "#000000",
    kind: "text",
    only: "dark",
    where: "social-sign-in-buttons.tsx",
  },
  {
    role: "Google button title",
    fg: "#1f1f1f",
    bg: "#ffffff",
    kind: "text",
    only: "light",
    where: "social-sign-in-buttons.tsx",
  },
  {
    role: "Google button title",
    fg: "#e3e3e3",
    bg: "#131314",
    kind: "text",
    only: "dark",
    where: "social-sign-in-buttons.tsx",
  },
  {
    role: "wordmark ornament",
    fg: "accent",
    bg: "background",
    kind: "logo",
    file: "components/wordmark.tsx",
    where: "wordmark.tsx ✦",
  },
  {
    role: "peak chart bar edge",
    fg: "primary-border",
    bg: "surface",
    kind: "non-text",
    where: "chart-bar.tsx",
  },
  {
    role: "quiet chart bar edge",
    fg: "border-strong",
    bg: "surface",
    kind: "non-text",
    where: "chart-bar.tsx",
  },
];

/**
 * Exact baseline ratios for failing pairs, keyed `theme:role`.
 * Remove an entry once its pair meets the threshold.
 */
export const KNOWN_FAILURES = new Map();

/**
 * Opacities that dim text only while a control is disabled, busy or pressed, or
 * while a notice fades. Opacity is not measured.
 */
export const DIMMED_TEXT = new Set([
  "components/button.tsx: isDisabled && { opacity: 0.6 }",
  "components/list-row.tsx: disabled && { opacity: 0.5 }",
  "components/notice-banner.tsx: opacity: anim",
  "features/account/social-sign-in-buttons.tsx: opacity: busy ? 0 : 1",
  "features/mode/owner-mode.tsx: opacity: pressed ? 0.85 : 1",
]);

/** One line per text colour the app draws on a background that `pairs` omits. */
export function unlistedTextPairs(found, pairs = PAIRS) {
  const listed = pairs.filter((p) => p.kind === "text" || p.kind === "logo");
  const missing = new Map();
  for (const { theme, fg, bg, at, dimmedBy } of found) {
    for (const dimmer of dimmedBy ?? [])
      if (!DIMMED_TEXT.has(dimmer))
        missing.set(`${fg} dimmed by ${dimmer}`, [at]);
    const known = listed.some(
      (p) =>
        p.fg === fg &&
        p.bg === bg &&
        (!p.only || p.only === theme) &&
        (!p.file || at.startsWith(`${p.file}:`)),
    );
    if (known) continue;
    const pair = `${fg} on ${bg} in ${theme}`;
    missing.set(pair, [...(missing.get(pair) ?? []), at]);
  }
  return [...missing].map(
    ([pair, places]) => `${pair} is not listed: ${places.join(", ")}`,
  );
}

const hex = (c) => {
  const m = /^#([0-9a-f]{6})$/i.exec(c);
  if (!m) throw new Error(`Not an opaque #rrggbb colour: ${c}`);
  return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255);
};

function rgbLuminance(rgb) {
  const [r, g, b] = rgb.map((v) =>
    v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.x relative luminance of an opaque `#rrggbb` colour. */
export function luminance(color) {
  return rgbLuminance(hex(color));
}

/** WCAG 2.x contrast, with an optional source-over layer behind the foreground. */
export function contrastRatio(fg, bg, overlay) {
  let ground = hex(bg);
  if (overlay) {
    const { color, opacity } = overlay;
    if (!(opacity >= 0 && opacity <= 1))
      throw new Error(`Overlay opacity must be between 0 and 1: ${opacity}`);
    const layer = hex(color);
    ground = ground.map(
      (channel, i) => channel * (1 - opacity) + layer[i] * opacity,
    );
  }
  const [hi, lo] = [luminance(fg), rgbLuminance(ground)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function resolveColor(ref, colors) {
  if (ref.startsWith("#")) return ref;
  const [scale, shade] = ref.split(".");
  const color =
    shade === undefined ? colors[ref] : tokens.color[scale]?.[shade];
  if (color === undefined) throw new Error(`Unknown token: ${ref}`);
  return color;
}

/** Evaluate every pair in each theme against its threshold and baseline. */
export function evaluate(themes, pairs = PAIRS, known = KNOWN_FAILURES) {
  const rows = [];
  for (const [theme, colors] of Object.entries(themes)) {
    for (const p of pairs) {
      if (p.only && p.only !== theme) continue;
      const { bgOverlay } = p;
      const ratio = contrastRatio(
        resolveColor(p.fg, colors),
        resolveColor(p.bg, colors),
        bgOverlay && {
          ...bgOverlay,
          color: resolveColor(bgOverlay.color, colors),
        },
      );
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
        bg: bgOverlay
          ? `${p.bg} + ${bgOverlay.color} at ${bgOverlay.opacity * 100}%`
          : p.bg,
        where: p.where,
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
    "| theme | role | fg | bg | ratio | threshold | floor | result | where |\n|---|---|---|---|---|---|---|---|---|";
  const body = rows.map(
    (r) =>
      `| ${r.theme} | ${r.role} | ${r.fg} | ${r.bg} | ${r.ratio.toFixed(2)} | ${r.threshold} | ${r.floor?.toFixed(2) ?? "—"} | ${r.status} | ${r.where} |`,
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
  const { pairs, problems } = findTextPairs(readSources());
  const errors = [...problems, ...unlistedTextPairs(pairs)];
  if (errors.length > 0) {
    console.error(`\ncontrast:check failed:\n${errors.join("\n")}`);
    process.exitCode = 1;
  }
}

const invokedDirectly =
  process.argv[1] &&
  fs.realpathSync(process.argv[1]) ===
    fs.realpathSync(fileURLToPath(import.meta.url));
if (invokedDirectly) main();
