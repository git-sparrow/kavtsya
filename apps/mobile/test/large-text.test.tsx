import { createElement, type ReactElement } from "react";
import { createRoot, type Root, type TestInstance } from "test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

import { act } from "./support/render-hook";

const window = { fontScale: 1, width: 375 };
vi.mock("react-native", () => ({
  Pressable: ({
    children,
    style,
    ...props
  }: {
    children: unknown;
    style: unknown;
  }) =>
    createElement(
      "pressable",
      { ...props, style: typeof style === "function" ? style({}) : style },
      typeof children === "function" ? children({}) : children,
    ),
  StyleSheet: { flatten: (s: unknown) => Object.assign({}, ...[s].flat(9)) },
  Text: "text",
  View: "view",
  useWindowDimensions: () => window,
}));
vi.mock("expo-router", () => ({ router: {} }));
vi.mock("@/components/icon", () => ({ Icon: "icon" }));
vi.mock("@/components/toggle", () => ({ Toggle: "toggle" }));
vi.mock("@/theme", async () => {
  const { tokens } = await import("@/theme/theme.generated");
  return {
    fontFamily: { body: {}, display: {} },
    toShadowStyle: () => ({}),
    useTheme: () => ({ ...tokens, themeName: "light", c: tokens.light }),
  };
});
const { Text } = await import("@/components/text");
const { BackHeader } = await import("@/components/back-header");
const { ListRow } = await import("@/components/list-row");
const { RadioCard } = await import("@/components/radio-card");
const { Wordmark } = await import("@/components/wordmark");

const NORMAL = 1;
const LARGEST = 3.571;
let root: Root | undefined;
afterEach(() => act(() => root?.unmount()));

function render(fontScale: number, element: ReactElement) {
  window.fontScale = fontScale;
  root = createRoot();
  act(() => root!.render(element));
  return root.container;
}
const byType = (tree: TestInstance, type: string) =>
  tree.queryAll((n) => n.type === type);
/** The styles of the rows an element sits in, from the outside in. */
function rowsAround(node: TestInstance) {
  const rows: TestInstance[] = [];
  for (let up = node.parent; up; up = up.parent)
    if (up.props.style && JSON.stringify(up.props.style).includes('"row"'))
      rows.push(up);
  return rows;
}

describe("Text", () => {
  const sentence = (
    <Text style={{ fontSize: 16 }}>
      Після реєстрації <Text>Налаштування</Text>
    </Text>
  );

  it("renders the text untouched at normal sizes", () => {
    const [outer, nested] = byType(render(NORMAL, sentence), "text");
    expect(outer.children[0]).toBe("Після реєстрації ");
    expect(nested.children).toEqual(["Налаштування"]);
    expect(outer.props.accessibilityLabel).toBeUndefined();
  });

  it("hyphenates long words at the largest size and speaks the clean text", () => {
    const [outer, nested] = byType(render(LARGEST, sentence), "text");
    expect(outer.children[0]).toBe("Після ре\u00ADєст\u00ADра\u00ADції ");
    expect(nested.children).toEqual(["На\u00ADлаш\u00ADту\u00ADван\u00ADня"]);
    expect(outer.props.accessibilityLabel).toBe(
      "Після реєстрації Налаштування",
    );
  });

  it("keeps the caller's own label", () => {
    const tree = render(LARGEST, <Text accessibilityLabel="Код">Кавовар</Text>);
    expect(byType(tree, "text")[0].props.accessibilityLabel).toBe("Код");
  });
});

describe("reflow at the accessibility text sizes", () => {
  const header = <BackHeader title="Налаштування" testID="back" />;
  const row = <ListRow icon="user" title="Зміни" onPress={() => {}} />;

  const radio = (
    <RadioCard label="Фіксована знижка" selected={false} onPress={() => {}} />
  );

  it.each([
    ["the Back title", header],
    ["a list row's text", row],
    ["a radio card's label", radio],
  ])("gives %s the full width", (_name, element) => {
    const text = (scale: number) => byType(render(scale, element), "text")[0];
    expect(rowsAround(text(NORMAL))).toHaveLength(1);
    act(() => root!.unmount());
    expect(rowsAround(text(LARGEST))).toHaveLength(0);
  });

  it("drops the ornaments and keeps the brand name whole", () => {
    const words = (scale: number) =>
      byType(render(scale, <Wordmark />), "text").map((n) => n.children[0]);
    expect(words(NORMAL)).toEqual(["✦", "Кавця", "✦"]);
    act(() => root!.unmount());
    expect(words(LARGEST)).toEqual(["Кавця"]);
  });
});
