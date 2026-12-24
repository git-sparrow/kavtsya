import { createRoot } from "test-renderer";
import { expect, test, vi } from "vitest";

import { contrastRatio } from "../scripts/check-contrast.mjs";
import { tokens } from "@/theme/theme.generated";

import { act } from "./support/render-hook";

let theme: "light" | "dark" = "light";
vi.mock("react-native", () => ({ View: "view" }));
vi.mock("@/theme", () => ({
  useTheme: () => ({ themeName: theme, c: tokens[theme] }),
}));
const { ChartBar } = await import("@/features/analytics/chart-bar");

test.each([
  ["light", true],
  ["light", false],
  ["dark", true],
  ["dark", false],
] as const)(
  "in %s, with peak %s, a bar stands out from its card",
  (name, peak) => {
    theme = name;
    const root = createRoot();
    act(() => root.render(<ChartBar height={10} peak={peak} radius={4} />));
    const [column, bar] = root.container.queryAll(
      (node) => node.type === "view",
    );
    // A border on the flexed column would make it wider than an empty hour's.
    expect(column.props.style).toEqual({ flex: 1 });
    const { borderColor, borderWidth } = bar.props.style;
    expect(borderWidth).toBeGreaterThan(0);
    expect(contrastRatio(borderColor, tokens[name].surface)).toBeGreaterThan(3);
    act(() => root.unmount());
  },
);
