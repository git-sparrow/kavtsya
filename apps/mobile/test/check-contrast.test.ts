import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { describe, expect, it, test } from "vitest";

import {
  contrastRatio,
  evaluate,
  hasFailures,
  KNOWN_FAILURES,
  PAIRS,
  renderTable,
  unlistedTextPairs,
} from "../scripts/check-contrast.mjs";
import { findTextPairs, readSources } from "../scripts/contrast-pairs.mjs";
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
  const cards = PAIRS.filter(
    (p) =>
      p.kind === "text" &&
      p.fg.startsWith("card-text-") &&
      ["surface", "primary-surface"].includes(p.bg),
  );
  expect(cards).toHaveLength(4);
  const old = cards.map((p) => ({ ...p, fg: p.fg.replace("card-", "") }));
  const rows = evaluate({ dark: tokens.dark }, old);
  expect(rows.map((row) => row.status)).toEqual(Array(4).fill("FAIL"));
});

type Edit = [from: string, to: string];

/** What the gate reports when one file of the app changes. */
function gateAfter(file: string, ...edits: Edit[]) {
  return report(undefined, file, edits);
}

function report(routes: RegExp | undefined, file: string, edits: Edit[]) {
  const sources = readSources();
  let changed = sources.get(file) ?? "";
  for (const [from, to] of edits) {
    expect(changed).toContain(from);
    changed = changed.replace(from, () => to);
  }
  const { pairs, problems } = findTextPairs(sources.set(file, changed), routes);
  return [...problems, ...unlistedTextPairs(pairs)];
}

// Each case follows the whole app, which is slow on a busy machine.
describe("text pairs found in the code", { timeout: 30_000 }, () => {
  it("finds every pair the app draws, and all are listed", () => {
    const { pairs, problems } = findTextPairs(readSources());
    expect(problems).toEqual([]);
    expect(unlistedTextPairs(pairs)).toEqual([]);
    expect(pairs).toContainEqual(
      expect.objectContaining({ fg: "card-text-muted", bg: "surface" }),
    );
  });

  it.each(["Muted", "SectionLabel"])(
    "rejects quiet %s on a hand-built card without CardGround",
    (component) => {
      const report = gateAfter(
        "features/loyalty/cafe-balances.tsx",
        ["import { Heading, ", `import { ${component}, Heading, `],
        ["<CafeCardHeader cafe={cafe} />", `<${component}>тихо</${component}>`],
      );
      const errors = report.filter((line) => line.startsWith("text-muted"));
      expect(errors).toEqual([
        expect.stringContaining("text-muted on surface in light"),
        expect.stringContaining("text-muted on surface in dark"),
      ]);
    },
  );

  it("rejects a pair nobody listed", () => {
    const report = gateAfter("components/stat-card.tsx", [
      'color: t.c["card-text-muted"]',
      "color: t.c.warning",
    ]);
    expect(report).toContainEqual(
      expect.stringMatching(
        /^warning on surface in light .*components\/stat-card\.tsx/,
      ),
    );
  });

  it.each([
    ["a colour it cannot tell", "color: pickColor(label)", /cannot tell/],
    ["text without a colour", "opacity: 1", /without a colour/],
  ])("rejects %s", (_name, style, message) => {
    expect(
      gateAfter("components/stat-card.tsx", [
        'color: t.c["card-text-muted"]',
        style,
      ]),
    ).toContainEqual(expect.stringMatching(message));
  });

  it("rejects JSX it cannot reach from a route", () => {
    expect(
      gateAfter("components/card.tsx", [
        "export function Card",
        "export function Lost() { return <View />; }\nexport function Card",
      ]),
    ).toContainEqual(expect.stringMatching(/<View> is not reached/));
  });

  const card = "components/stat-card.tsx";
  const reveal = "features/loyalty/vorozhka-reveal.tsx";
  const label = 'color: t.c["card-text-muted"]';
  const hooks = "const large = useLargeText();";
  const routeOf: Record<string, string> = {
    [card]: "app/(app)/owner/analytics.tsx",
    [reveal]: "app/(app)/index.tsx",
    "components/button.tsx": "app/(app)/owner/analytics.tsx",
    "components/text.tsx": "app/(app)/owner/analytics.tsx",
    "components/text-field.tsx": "app/(app)/cafe/register.tsx",
  };
  const component = "export function StatCard";
  const value = "{loading ? (";

  it.each<[string, string, Edit[], RegExp]>([
    [
      "two hook calls with the same text as two states",
      card,
      [
        [hooks, `${hooks} const [a] = useState(0); const [b] = useState(0);`],
        [label, "color: a && !b ? t.c.background : t.c.foreground"],
      ],
      /^background on surface/,
    ],
    [
      "variables with one name in two blocks",
      card,
      [
        [
          component,
          `function pick(t, x) {
             if (x) { const ink = t.c.background; return ink; }
             const ink = t.c.foreground;
             return ink;
           }
           ${component}`,
        ],
        [label, "color: pick(t, label)"],
      ],
      /^background on surface/,
    ],
    [
      "the index of a mapped item",
      card,
      [
        [
          component,
          `const dot = (t) => (x, i = 0) => (
             <Text style={{ color: i === 0 ? t.c.foreground : t.c.background }} />
           );
           ${component}`,
        ],
        [value, `{[1, 2].map(dot(t))}${value}`],
      ],
      /^background on surface/,
    ],
    [
      "a render prop on another background",
      card,
      [
        [
          component,
          `const row = (t) => () => <Text style={{ color: t.c.foreground }} />;
           ${component}`,
        ],
        [
          value,
          `{row(t)()}
           <View style={{ backgroundColor: t.c.primary }}>
             <Animated.FlatList renderItem={row(t)} />
           </View>
           ${value}`,
        ],
        ["import { View }", "import { Animated, View }"],
      ],
      /^foreground on primary /,
    ],
    [
      "a scroll view's content background",
      reveal,
      [
        [
          "contentContainerStyle={{",
          "contentContainerStyle={{ backgroundColor: t.c.foreground,",
        ],
      ],
      /^primary on foreground/,
    ],
    [
      "every theme a nested provider can take",
      reveal,
      [['theme="dark"', 'theme={fortune.cafeName ? "light" : "dark"}']],
      /^primary on background in light/,
    ],
    [
      "a placeholder",
      "components/text-field.tsx",
      [["{...input}", "{...input} placeholderTextColor={t.c.border}"]],
      /^border on surface/,
    ],
    [
      "the logo's colour on other text",
      "app/(app)/owner/shifts.tsx",
      [
        [
          '<Muted style={{ textAlign: "left"',
          '<Muted style={{ color: t.c.accent, textAlign: "left"',
        ],
      ],
      /^accent on background/,
    ],
    [
      "text dimmed by opacity",
      card,
      [[label, `${label}, opacity: 0.1`]],
      /^card-text-muted dimmed/,
    ],
    [
      "opacity on the label of a button that may dim when disabled",
      "components/button.tsx",
      [["color: label,", "color: label, opacity: 0.1,"]],
      /dimmed by components\/button\.tsx: opacity: 0\.1/,
    ],
    [
      "the theme inside a custom hook",
      card,
      [
        [
          component,
          `function useInk() {
             const t = useTheme();
             return t.themeName === "dark" ? t.c.surface : t.c.foreground;
           }
           ${component}`,
        ],
        [hooks, `${hooks} const ink = useInk();`],
        [label, "color: ink"],
      ],
      /^surface on surface in dark/,
    ],
    [
      "a default for an argument passed as undefined",
      card,
      [
        [
          component,
          `const ink = (t, tone = "plain") =>
             tone === "plain" ? t.c.background : t.c.foreground;
           ${component}`,
        ],
        [label, 'color: ink(t, accent ? "accent" : undefined)'],
      ],
      /^background on surface/,
    ],
    [
      "spread header options",
      "app/(app)/_layout.tsx",
      [
        [
          "headerShown: false",
          'headerShown: true, ...{ headerStyle: { backgroundColor: "#ffffff" } }',
        ],
      ],
      /cannot measure `headerStyle`/,
    ],
    [
      "header options it cannot read",
      "app/(app)/_layout.tsx",
      [["headerShown: false", "...useHeader()"]],
      /cannot tell all of `screenOptions`/,
    ],
    [
      "the fallback after a bare return",
      card,
      [
        [
          hooks,
          `${hooks} function ink() { if (!accent) return; return t.c.foreground; }`,
        ],
        [label, "color: ink() ?? t.c.background"],
      ],
      /^background on surface/,
    ],
    [
      "options in a spread prop",
      "app/(app)/_layout.tsx",
      [
        [
          "<Stack screenOptions={{ headerShown: false }}",
          '<Stack {...{ screenOptions: { headerTintColor: "#ffffff" } }}',
        ],
      ],
      /cannot measure `headerTintColor`/,
    ],
    [
      "options a wrapper forwards",
      "app/(app)/_layout.tsx",
      [
        ["<Stack ", "<AppStack "],
        [
          "export default function",
          `function AppStack(props) { return <Stack {...props} />; }
           export default function`,
        ],
        ["headerShown: false", 'headerTintColor: "#ffffff"'],
      ],
      /cannot measure `headerTintColor`/,
    ],
    [
      "a colour assigned in a case before the last",
      card,
      [
        [
          hooks,
          `${hooks}
           let ink;
           switch (value) {
             case 1: ink = t.c.background; break;
             case 2: ink = t.c.foreground; break;
             default: ink = t.c.foreground;
           }`,
        ],
        [label, "color: ink"],
      ],
      /^background on surface/,
    ],
    [
      "a colour assigned in a try that a catch replaces",
      card,
      [
        [
          hooks,
          `${hooks}
           let ink;
           try { ink = t.c.background; } catch { ink = t.c.foreground; }`,
        ],
        [label, "color: ink"],
      ],
      /^background on surface/,
    ],
    [
      "a return in a finally",
      card,
      [
        [
          hooks,
          `${hooks}
           function ink() {
             try { return t.c.foreground; } finally { return t.c.background; }
           }`,
        ],
        [label, "color: ink()"],
      ],
      /^background on surface/,
    ],
    [
      "a write to a style",
      card,
      [
        [
          hooks,
          `${hooks} const ink = { color: t.c.foreground }; ink.color = t.c.border;`,
        ],
        [label, "...ink"],
      ],
      /cannot follow a write/,
    ],
    [
      "a native header's colour",
      "app/(app)/_layout.tsx",
      [["headerShown: false", 'headerTintColor: "#eeeeee"']],
      /cannot measure `headerTintColor`/,
    ],
    [
      "a Text that changes the colour it gets",
      "components/text.tsx",
      [["{...large}", '{...large} style={[rest.style, { color: "#eeeeee" }]}']],
      /Text changes the `color`/,
    ],
    [
      "a Text that changes colour in dark only",
      "components/text.tsx",
      [
        [
          "const { fontScale, width } = useWindowDimensions();",
          "const { fontScale, width } = useWindowDimensions(); const t = useTheme();",
        ],
        [
          "{...large}",
          '{...large} style={[rest.style, t.themeName === "dark" && { color: t.c.background }]}',
        ],
      ],
      /Text changes the `color`/,
    ],
  ])("sees %s", (_name, file, edits, message) => {
    // One route that draws the file is enough to find the fault, and much faster.
    const route = file.startsWith("app/") ? file : routeOf[file];
    const only = new RegExp(`^${route.replace(/[()[\]]/g, "\\$&")}$`);
    expect(report(only, file, edits)).toContainEqual(
      expect.stringMatching(message),
    );
  });

  const pick = {
    "early returns": `
      if (isPrimary) return t.c["primary-foreground"];
      if (isDanger) return dangerLabel;
      if (isQuiet) return t.c["text-secondary"];
      return t.c.foreground;`,
    "a switch": `
      switch (variant) {
        case "primary": return t.c["primary-foreground"];
        case "danger": return dangerLabel;
        case "quiet": return t.c["text-secondary"];
        default: return t.c.foreground;
      }`,
    "assignments in a switch": `
      let ink;
      switch (variant) {
        case "primary": ink = t.c["primary-foreground"]; break;
        case "danger": ink = dangerLabel; break;
        case "quiet": ink = t.c["text-secondary"]; break;
        default: ink = t.c.foreground;
      }
      return ink;`,
    "a try and its catch": `
      let ink;
      try { ink = label; } catch { ink = label; }
      return ink;`,
    "a finally that replaces a return": `
      try { return t.c.border; } finally { return label; }`,
    "a reassigned variable": `
      let ink = t.c.foreground;
      if (isPrimary) ink = t.c["primary-foreground"];
      else if (isDanger) ink = dangerLabel;
      else if (isQuiet) ink = t.c["text-secondary"];
      return ink;`,
  };
  describe("press feedback on the period switch", () => {
    const file = "components/segmented-control.tsx";
    const fill: Edit[] = [
      [
        "style={{\n              flex: large",
        "style={({ pressed }) => ({\n              flex: large",
      ],
      [
        'backgroundColor: selected ? t.c.primary : "transparent",\n            }}',
        'backgroundColor: selected || pressed ? t.c.primary : "transparent",\n            })}',
      ],
    ];
    const ink: Edit[] = [
      [
        "          >\n            <Text",
        "          >\n            {({ pressed }) => (<Text",
      ],
      ["color: selected\n", "color: selected || pressed\n"],
      ["</Text>", "</Text>)}"],
    ];

    it("accepts a label that follows the same press as its background", () => {
      expect(gateAfter(file, ...fill, ...ink)).toEqual([]);
    });

    it("rejects a background that follows the press alone", () => {
      expect(gateAfter(file, ...fill)).toContainEqual(
        expect.stringMatching(/^card-text-secondary on primary /),
      );
    });
  });

  it("finds the same pairs when Surface picks its look with a switch", () => {
    const file = "components/surface.tsx";
    const sources = readSources();
    const source = sources.get(file) ?? "";
    const { pairs } = findTextPairs(sources);
    const switched = source
      .replace(
        'if (emphasis === "reward") {',
        'switch (emphasis) { case "reward":',
      )
      .replace('} else if (emphasis === "promise") {', 'break; case "promise":')
      .replace(/\} else \{(\s+treatment)/, "break; default:$1");
    expect(switched).toContain("default:");
    const after = findTextPairs(sources.set(file, switched));
    expect(after.problems).toEqual([]);
    const names = (found: typeof pairs) =>
      new Set(found.map((p) => `${p.theme} ${p.fg} ${p.bg} ${p.at}`));
    expect(names(after.pairs)).toEqual(names(pairs));
  });

  it.each(Object.entries(pick))(
    "accepts a button label chosen by %s",
    (_name, body) => {
      const report = gateAfter(
        "components/button.tsx",
        [
          "  return (\n    <Pressable",
          `  function ink() {${body}}\n  return (\n    <Pressable`,
        ],
        ["color: label,", "color: ink(),"],
      );
      expect(report).toEqual([]);
    },
  );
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
