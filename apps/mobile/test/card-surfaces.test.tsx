import { createElement, type ReactNode } from "react";
import { createRoot } from "test-renderer";
import { expect, test, vi } from "vitest";

import { act } from "./support/render-hook";

vi.mock("react-native", () => ({
  Modal: "modal",
  Pressable: "pressable",
  StyleSheet: { create: (styles: unknown) => styles },
  View: "view",
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ bottom: 0 }),
}));

vi.mock("@/theme", async () => ({
  ...(await import("@/theme/theme")),
  toShadowStyle: () => ({}),
}));

const { BottomSheet } = await import("@/components/bottom-sheet");
const { Surface } = await import("@/components/surface");
const { ThemeProvider, useTheme } = await import("@/theme/theme");
const { tokens } = await import("@/theme/theme.generated");

function QuietText() {
  return createElement("quiet", { color: useTheme().c["text-muted"] });
}

test.each<[string, (children: ReactNode) => ReactNode]>([
  ["Surface", (children) => <Surface>{children}</Surface>],
  [
    "BottomSheet",
    (children) => (
      <BottomSheet visible onClose={() => {}}>
        {children}
      </BottomSheet>
    ),
  ],
])("%s gives its content the card's quiet text", (_name, card) => {
  const root = createRoot();
  act(() =>
    root.render(
      <ThemeProvider theme="dark">{card(<QuietText />)}</ThemeProvider>,
    ),
  );
  const [quiet] = root.container.queryAll((node) => node.type === "quiet");
  expect(quiet.props.color).toBe(tokens.dark["card-text-muted"]);
  act(() => root.unmount());
});
