import { createElement, type ReactElement, type ReactNode } from "react";
import { createRoot, type Root } from "test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

import { contrastRatio, THRESHOLD } from "../scripts/check-contrast.mjs";
import { act } from "./support/render-hook";

vi.mock("react-native", () => ({
  ActivityIndicator: "spinner",
  Platform: { OS: "ios" },
  Pressable: ({
    children,
    ...props
  }: {
    children: (state: { pressed: boolean }) => ReactNode;
  }) => createElement("pressable", props, children({ pressed: false })),
  Text: "text",
  View: "view",
  useWindowDimensions: () => ({ fontScale: 1 }),
}));
vi.mock("@/components/svg", () => ({ SvgXml: "svg" }));
vi.mock("@/components/button", () => ({ useButtonMinHeight: () => 48 }));
vi.mock("@/components/form-error", () => ({
  FormErrorStrip: ({ error }: { error?: unknown }) =>
    error ? createElement("strip") : null,
}));
vi.mock("@/theme", async () => {
  const { tokens } = await import("@/theme/theme.generated");
  return {
    fontFamily: { body: {} },
    useTheme: () => ({ ...tokens, themeName: "light", c: tokens.light }),
  };
});
const { tokens } = await import("@/theme/theme.generated");
const { PRESSED_OPACITY, providerLook, SocialSignInButton, SocialSignInGroup } =
  await import("@/features/account/social-sign-in-buttons");

let root: Root | undefined;
afterEach(() => act(() => root?.unmount()));

function render(element: ReactElement) {
  root = createRoot();
  act(() => root!.render(element));
  return root.container;
}

it.each([
  ["apple", "Продовжити з\u00A0Apple"],
  ["google", "Продовжити з\u00A0Google"],
] as const)(
  "labels the %s button with exactly its visible title",
  (provider, title) => {
    const tree = render(
      <SocialSignInButton
        provider={provider}
        busy={false}
        inert={false}
        onPress={() => {}}
      />,
    );
    const button = tree.queryAll((n) => n.type === "pressable")[0];
    const text = tree.queryAll((n) => n.type === "text")[0];
    expect(text.children).toEqual([title]);
    expect(button.props).toMatchObject({
      accessibilityRole: "button",
      accessibilityLabel: title,
    });
  },
);

it("marks only the tapped button busy, never disabled, and shows its spinner", () => {
  const tree = render(
    <SocialSignInGroup
      providers={{ apple: true, google: true }}
      busy="apple"
      onStart={() => {}}
    />,
  );
  const [apple, google] = tree.queryAll((n) => n.type === "pressable");
  expect(apple.props.accessibilityState).toEqual({ busy: true });
  expect(google.props.accessibilityState).toEqual({ busy: false });
  expect(apple.queryAll((n) => n.type === "spinner")).toHaveLength(1);
  expect(google.queryAll((n) => n.type === "spinner")).toHaveLength(0);
});

it("puts a failed sign-in's strip above the pair, then the pair, then «або»", () => {
  const tree = render(
    <SocialSignInGroup
      providers={{ apple: true, google: true }}
      error={{ title: "Не вдалося увійти через Google" }}
      onStart={() => {}}
    />,
  );
  const order = tree
    .queryAll(
      (n) =>
        n.type === "strip" ||
        n.type === "pressable" ||
        (n.type === "text" && n.children[0] === "або"),
    )
    .map((n) => (n.type === "pressable" ? n.props.testID : n.type));
  expect(order).toEqual(["strip", "sign-in.apple", "sign-in.google", "text"]);
});

it("shows neither «або» nor a strip when no provider shows", () => {
  const tree = render(
    <SocialSignInGroup
      providers={{ apple: false, google: false }}
      error={{ title: "Не вдалося увійти через Google" }}
      onStart={() => {}}
    />,
  );
  expect(tree.children).toHaveLength(0);
});

describe("provider colours meet spec §8", () => {
  const composite = (layer: string, fill: string) => {
    const channel = (c: string, i: number) => parseInt(c.slice(i, i + 2), 16);
    return `#${[1, 3, 5]
      .map((i) =>
        Math.round(
          channel(layer, i) * PRESSED_OPACITY +
            channel(fill, i) * (1 - PRESSED_OPACITY),
        )
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")}`;
  };
  const ratio = (a: string, b: string) =>
    Math.round(contrastRatio(a, b) * 100) / 100;

  it.each([
    // Apple's layer tints its title too: 16.23, not the spec's 16.83 (the
    // maintainer's choice on 2026-12-21, so Apple's logo file shows no box).
    ["apple", "light", 21, 16.23, 4.53, 3.63],
    ["apple", "dark", 21, 16.48, 6.6, 5.18],
    ["google", "light", 16.48, 13.21, 4.53, 3.63],
    ["google", "dark", 14.47, 10.42, 5.83, 4.2],
  ] as const)(
    "%s %s: title %s (pressed %s), bezel on fill %s (pressed %s)",
    (provider, theme, title, titlePressed, bezel, bezelPressed) => {
      const look = providerLook[provider][theme];
      const pressed = composite(look.layer, look.fill);
      // A layer over the content tints the title too.
      const pressedTitle = look.layerOverContent
        ? composite(look.layer, look.title)
        : look.title;
      expect(ratio(look.title, look.fill)).toBe(title);
      expect(ratio(pressedTitle, pressed)).toBe(titlePressed);
      expect(ratio(look.bezel, look.fill)).toBe(bezel);
      expect(ratio(look.bezel, pressed)).toBe(bezelPressed);
      expect(titlePressed).toBeGreaterThanOrEqual(THRESHOLD.text);
      expect(bezelPressed).toBeGreaterThanOrEqual(THRESHOLD["non-text"]);
    },
  );

  it.each([
    ["light", 4.2],
    ["dark", 5.1],
  ] as const)("the bezel draws the edge on the %s screen", (theme, edge) => {
    const background = tokens[theme].background;
    for (const provider of ["apple", "google"] as const)
      expect(ratio(providerLook[provider][theme].bezel, background)).toBe(edge);
  });
});
