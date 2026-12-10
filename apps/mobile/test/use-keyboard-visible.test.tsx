import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { act, cleanup, renderHook } from "./support/render-hook";

/**
 * `Screen` drops its bottom safe-area padding and EdgeFade while the keyboard
 * is open (#382). A Screen that mounts while the keyboard is still animating
 * away (Return on the sign-in password field lands on Customer home) must start
 * in the hidden layout: the hide event it would wait for has already fired.
 */

type Listener = () => void;
const listeners = new Map<string, Set<Listener>>();
const platform = { OS: "ios" };
let didVisible = false;

function emit(event: string) {
  if (event === "keyboardDidShow") didVisible = true;
  if (event === "keyboardDidHide") didVisible = false;
  act(() => {
    for (const listener of listeners.get(event) ?? []) listener();
  });
}

vi.mock("react-native", () => ({
  Platform: platform,
  Keyboard: {
    isVisible: () => didVisible,
    addListener: (event: string, listener: Listener) => {
      const set = listeners.get(event) ?? new Set();
      set.add(listener);
      listeners.set(event, set);
      return { remove: () => set.delete(listener) };
    },
  },
}));

async function load(os: "ios" | "android") {
  platform.OS = os;
  vi.resetModules();
  const { useKeyboardVisible } =
    await import("../src/lib/use-keyboard-visible");
  return useKeyboardVisible;
}

beforeEach(() => {
  listeners.clear();
  didVisible = false;
});

afterEach(cleanup);

describe("useKeyboardVisible on iOS", () => {
  it("follows the keyboard as it shows and hides", async () => {
    const useKeyboardVisible = await load("ios");
    const { result } = renderHook(useKeyboardVisible);
    expect(result.current).toBe(false);

    emit("keyboardWillShow");
    expect(result.current).toBe(true);

    emit("keyboardDidShow");
    emit("keyboardWillHide");
    expect(result.current).toBe(false);
  });

  it("starts hidden when it mounts while the keyboard is animating away", async () => {
    const useKeyboardVisible = await load("ios");
    emit("keyboardWillShow");
    emit("keyboardDidShow");
    emit("keyboardWillHide");

    const { result } = renderHook(useKeyboardVisible);
    expect(result.current).toBe(false);

    emit("keyboardDidHide");
    expect(result.current).toBe(false);
  });

  it("becomes hidden when the store loads after keyboardWillHide", async () => {
    emit("keyboardDidShow");
    emit("keyboardWillHide");

    const useKeyboardVisible = await load("ios");
    const { result } = renderHook(useKeyboardVisible);
    expect(result.current).toBe(true);

    emit("keyboardDidHide");
    expect(result.current).toBe(false);
  });

  it("starts visible when it mounts while the keyboard is animating in", async () => {
    const useKeyboardVisible = await load("ios");
    emit("keyboardWillShow");

    const { result } = renderHook(useKeyboardVisible);
    expect(result.current).toBe(true);
  });
});

describe("useKeyboardVisible on Android", () => {
  it("follows the did events, the only ones Android emits", async () => {
    const useKeyboardVisible = await load("android");
    const { result } = renderHook(useKeyboardVisible);

    emit("keyboardDidShow");
    expect(result.current).toBe(true);

    emit("keyboardDidHide");
    expect(result.current).toBe(false);
  });
});
