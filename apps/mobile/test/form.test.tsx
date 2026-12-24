import { useState } from "react";
import type { GestureResponderEvent, TextInput } from "react-native";
import { createRoot } from "test-renderer";
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "./support/render-hook";

const focusEvent = vi.fn();
const announce = vi.fn();
vi.mock("react-native", () => ({
  AccessibilityInfo: { sendAccessibilityEvent: focusEvent },
  Text: "text",
  View: "view",
  TextInput: "input",
  useWindowDimensions: () => ({ fontScale: 1 }),
}));
vi.mock("@/lib/announce", () => ({ announce }));
vi.mock("@/components/icon", () => ({ Icon: () => null }));
vi.mock("@/theme", async () => {
  const { tokens } = await import("@/theme/theme.generated");
  return {
    fontFamily: { body: {} },
    useTheme: () => ({ ...tokens, c: tokens.light }),
  };
});
const { TextField } = await import("@/components/text-field");
const { useForm } = await import("@/features/form/use-form");
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("replaces the hint and spoken label without losing the value", () => {
  const root = createRoot();
  const render = (error?: string) =>
    act(() =>
      root.render(
        <TextField
          testID="code"
          label="Код"
          hint="8 цифр."
          value="12345678"
          error={error}
        />,
      ),
    );
  const input = () =>
    root.container.queryAll((n) => n.type === "input")[0].props;
  const visible = (text: string) =>
    root.container.queryAll((n) => n.children.includes(text));
  render();
  expect(visible("8 цифр.")).toHaveLength(1);
  expect(input().accessibilityLabel).toBe("Код. 8 цифр.");
  render("Спробуй ще раз.");
  expect(visible("8 цифр.")).toHaveLength(0);
  expect(visible("Спробуй ще раз.")[0].props.testID).toBe("code.error");
  expect(input()).toMatchObject({
    value: "12345678",
    accessibilityLabel: "Код. Помилка: Спробуй ще раз.",
  });
  act(() => root.unmount());
});

function open(initial = "") {
  return renderHook(() => {
    const [first, setFirst] = useState(initial);
    const [second, setSecond] = useState(initial);
    const rule = (value: string) =>
      value.length < 3 ? "Закороткий." : undefined;
    const form = useForm({
      values: { first, second },
      labels: { first: "Код", second: "Інший" },
      rules: { first: rule, second: rule },
    });
    return {
      ...form,
      first: form.field("first", setFirst),
      second: form.field("second", setSecond),
    };
  }).result;
}

it("waits for an edited blur and keeps validating only until the first valid edit", () => {
  const form = open();
  act(() => form.current.first.onBlur());
  expect(form.current.first.error).toBeUndefined();
  const edit = (value: string) =>
    act(() => form.current.first.onChangeText(value));
  edit("a");
  expect(form.current.first.error).toBeUndefined();
  act(() => form.current.first.onBlur());
  expect(form.current.first.error).toBe("Закороткий.");
  expect(announce).toHaveBeenCalledExactlyOnceWith("Код. Помилка: Закороткий.");
  edit("ab");
  expect(form.current.first.error).toBe("Закороткий.");
  edit("abc");
  expect(form.current.first.error).toBeUndefined();
  edit("a");
  expect(form.current.first.error).toBeUndefined();
});

it("shows every error but announces only the first by focusing it", async () => {
  const form = open();
  const first = { focus: vi.fn(), isFocused: () => false };
  form.current.first.ref.current = first as unknown as TextInput;
  const run = vi.fn();
  await act(() => form.current.submit(run));
  expect(run).not.toHaveBeenCalled();
  expect(form.current.first.error).toBe("Закороткий.");
  expect(form.current.second.error).toBe("Закороткий.");
  expect(first.focus).toHaveBeenCalledOnce();
  expect(focusEvent).toHaveBeenCalledExactlyOnceWith(first, "focus");
  expect(announce).not.toHaveBeenCalled();
});

it("announces an already focused server refusal and clears it on the first edit", async () => {
  const form = open("abc");
  form.current.first.ref.current = { isFocused: () => true } as TextInput;
  await act(() =>
    form.current.submit(async () => ({ field: "first", error: "Повтори." })),
  );
  expect(form.current.first.error).toBe("Повтори.");
  expect(announce).toHaveBeenCalledExactlyOnceWith("Код. Помилка: Повтори.");
  expect(focusEvent).not.toHaveBeenCalled();
  act(() => form.current.first.onChangeText("a"));
  expect(form.current.first.error).toBeUndefined();
});

it("announces a form failure once and clears it as soon as retry starts", async () => {
  const form = open("abc");
  const failure = { title: "Збій", detail: "Повтори." };
  await act(() => form.current.submit(async () => ({ form: failure })));
  act(() => form.current.first.onChangeText("abcd"));
  expect(form.current.formError).toEqual(failure);
  expect(announce).toHaveBeenCalledExactlyOnceWith("Збій. Повтори.");
  const retry = Promise.withResolvers<{ ok: true }>();
  let pending!: Promise<void>;
  act(() => {
    pending = form.current.submit(() => retry.promise);
  });
  expect(form.current.formError).toBeUndefined();
  retry.resolve({ ok: true });
  await act(() => pending);
});

it("keeps a busy field focusable and drops what is typed meanwhile", () => {
  const root = createRoot();
  const onChangeText = vi.fn();
  act(() =>
    root.render(
      <TextField
        testID="code"
        label="Код"
        value="12345678"
        busy
        busyText="Перевіряємо код…"
        onChangeText={onChangeText}
      />,
    ),
  );
  const input = root.container.queryAll((n) => n.type === "input")[0].props;
  expect(input.editable).not.toBe(false);
  expect(input.onChangeText).toBeUndefined();
  expect(input.accessibilityLabel).toBe("Код. Перевіряємо код…");
  act(() => root.unmount());
});

it("speaks the slot's trailing counter with the label", () => {
  const root = createRoot();
  act(() =>
    root.render(
      <TextField
        testID="message"
        label="Повідомлення"
        hint="Наприклад, про новий напій"
        trailing="12 / 200"
        value="Новий напій!"
      />,
    ),
  );
  const input = root.container.queryAll((n) => n.type === "input")[0].props;
  expect(input.accessibilityLabel).toBe(
    "Повідомлення. Наприклад, про новий напій. 12 / 200",
  );
  act(() => root.unmount());
});

it("selects a refused value again on each focus and tap, not after a long press, even after a form failure, until it is edited", async () => {
  const form = open("abc");
  const at = (timestamp: number) =>
    ({ nativeEvent: { timestamp } }) as GestureResponderEvent;
  const press = (ms: number) =>
    act(() => {
      form.current.first.onPressIn(at(1000));
      form.current.first.onPress(at(1000 + ms));
    });
  const setSelection = vi.fn();
  form.current.first.ref.current = {
    isFocused: () => true,
    setSelection,
  } as unknown as TextInput;
  act(() => form.current.first.onFocus());
  expect(setSelection).not.toHaveBeenCalled();
  await act(() =>
    form.current.submit(async () => ({
      field: "first",
      error: "Повтори.",
      selectAll: true,
    })),
  );
  setSelection.mockClear();
  act(() => form.current.first.onBlur());
  act(() => form.current.first.onFocus());
  expect(setSelection).toHaveBeenCalledExactlyOnceWith(0, 3);
  await act(() =>
    form.current.submit(async () => ({ form: { title: "Збій" } })),
  );
  act(() => form.current.first.onFocus());
  expect(setSelection).toHaveBeenCalledTimes(2);
  press(300);
  expect(setSelection).toHaveBeenCalledTimes(3);
  press(600);
  expect(setSelection).toHaveBeenCalledTimes(3);
  act(() => form.current.first.onChangeText("d"));
  act(() => form.current.first.onFocus());
  press(300);
  expect(setSelection).toHaveBeenCalledTimes(3);
});
