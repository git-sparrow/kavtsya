import type { ScrollView, View } from "react-native";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, renderHook } from "./support/render-hook";

const events = new Map<string, () => void>();
const dismiss = vi.fn();
vi.mock("react-native", () => ({
  Keyboard: {
    isVisible: () => true,
    dismiss,
    addListener: (key: string, fn: () => void) => {
      events.set(key, fn);
      return { remove: () => events.delete(key) };
    },
  },
}));
const { useScreenScroll } = await import("@/components/screen-context");
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function open() {
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) => fn());
  const { result } = renderHook(() => useScreenScroll(16));
  const scrollTo = vi.fn();
  result.current.scroll.current = { scrollTo } as unknown as ScrollView;
  result.current.content.current = {} as View;
  result.current.resize(400);
  return { ...result.current, scrollTo };
}
function group(top: number, height: number) {
  return {
    current: {
      measureLayout: (
        _view: View,
        measure: (x: number, y: number, w: number, h: number) => void,
      ) => measure(0, top, 300, height),
    } as View,
  };
}

it("scrolls only the clipped edge and remeasures when the keyboard changes", () => {
  const { screen, scrollTo, recordOffset, resize } = open();
  screen.reveal(group(220, 160));
  expect(scrollTo).not.toHaveBeenCalled();
  resize(300);
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 96, animated: true });
  recordOffset(96);
  screen.reveal(group(80, 100));
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 64, animated: true });
});
it("aligns an oversized group at its label and dismisses only after a failed submit", () => {
  const { screen, scrollTo, resize } = open();
  const field = group(90, 500);
  screen.reveal(field);
  expect(scrollTo).toHaveBeenCalledWith({ y: 74, animated: true });
  expect(dismiss).not.toHaveBeenCalled();
  screen.revealAfterFailedSubmit(field);
  expect(dismiss).toHaveBeenCalledOnce();
  screen.forget(field);
  resize(580);
  events.get("keyboardDidHide")?.();
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 26, animated: true });
});
