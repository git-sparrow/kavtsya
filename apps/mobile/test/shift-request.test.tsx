import type { PosterScanResult } from "@kavtsya/shared";
import { createElement, type ComponentProps } from "react";
import { createRoot, type Root } from "test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { TextField } from "@/components/text-field";
import { act } from "./support/render-hook";

const scanPoster =
  vi.fn<(code: string, confirmSwitch: boolean) => Promise<PosterScanResult>>();
const replace = vi.fn();
const reloadShift = vi.fn<() => Promise<void>>();
const announce = vi.fn();
class UnknownPosterError extends Error {}

vi.mock("@/lib/api", () => ({
  scanPoster: (...args: Parameters<typeof scanPoster>) => scanPoster(...args),
  get UnknownPosterError() {
    return UnknownPosterError;
  },
}));
vi.mock("expo-router", () => ({
  router: { replace: (path: string) => replace(path) },
}));
vi.mock("expo-camera", () => ({
  CameraView: "camera",
  useCameraPermissions: () => [{ granted: true }],
}));
vi.mock("@/features/mode/mode-context", () => ({
  useMode: () => ({ reloadShift }),
}));
vi.mock("react-native", () => ({
  AccessibilityInfo: {
    announceForAccessibilityWithOptions: (message: string) => announce(message),
  },
  ActivityIndicator: "spinner",
  Platform: { OS: "ios" },
  StyleSheet: { create: (styles: unknown) => styles },
  useWindowDimensions: () => ({ fontScale: 1 }),
  View: "view",
}));
vi.mock("@/components/back-header", () => ({ BackHeader: "header" }));
vi.mock("@/components/button", () => ({ Button: "button" }));
vi.mock("@/components/form-error", () => ({ FormErrorStrip: "form-error" }));
vi.mock("@/components/render-error-fallback", () => ({
  ScreenErrorBoundary: "boundary",
}));
vi.mock("@/components/screen", () => ({ Screen: "screen" }));
vi.mock("@/components/status-strip", () => ({ StatusStrip: "status-strip" }));
vi.mock("@/components/surface", () => ({ Surface: "surface" }));
vi.mock("@/components/text", () => ({ Muted: "text", Text: "text" }));
vi.mock("@/components/text-field", () => ({
  TextField: ({
    testID,
    value,
    error,
    busy,
    onChangeText,
  }: ComponentProps<typeof TextField>) =>
    createElement("text-field", { testID, value, error, busy, onChangeText }),
}));
vi.mock("@/components/waiting-state", () => ({
  WaitingState: "waiting-state",
}));
vi.mock("@/theme", async () => {
  const { tokens } = await import("@/theme/theme.generated");
  return {
    fontFamily: { body: {} },
    useTheme: () => ({ ...tokens, c: tokens.light }),
  };
});

const { default: ScanPosterScreen } = await import("@/app/(app)/shift/request");

const code = "K7Q4M2ZX";
const unknown = "Такого коду немає";
const shiftStarted: PosterScanResult = {
  status: "shift_started",
  shift: {
    cafeId: "11111111-1111-1111-1111-111111111111",
    cafeName: "Кавця",
    expiresAt: "2026-12-22T18:00:00.000Z",
  },
};

let root: Root;
beforeEach(() => {
  scanPoster.mockReset();
  reloadShift.mockReset().mockResolvedValue(undefined);
  replace.mockClear();
  announce.mockClear();
  root = createRoot();
  act(() => root.render(<ScanPosterScreen />));
});
afterEach(() => act(() => root.unmount()));

function control(testID: string) {
  return root.container.queryAll((node) => node.props.testID === testID)[0];
}

function camera() {
  return root.container.queryAll((node) => node.type === "camera")[0];
}

function startScan() {
  const response = Promise.withResolvers<PosterScanResult>();
  scanPoster.mockReturnValueOnce(response.promise);
  act(() => camera().props.onBarcodeScanned({ data: code }));
  expect(scanPoster).toHaveBeenLastCalledWith(code, false);
  return response;
}

function openManual() {
  act(() => control("request.manual").props.onPress());
}

it("keeps a late unknown poster off the manual form", async () => {
  const response = startScan();
  openManual();
  act(() => control("request.code").props.onChangeText("K7Q4"));
  await act(async () => response.reject(new UnknownPosterError(unknown)));

  expect(control("request.code").props.value).toBe("K7Q4");
  expect(control("request.error").props.error).toBeUndefined();
  expect(control("request.code").props.busy).toBe(false);
  expect(control("request.code-submit").props.busy).toBe(false);
  expect(announce).not.toHaveBeenCalled();
  expect(replace).not.toHaveBeenCalled();
});

it.each<PosterScanResult>([
  { status: "pending", cafeName: "Кавця" },
  { status: "owner_cafe", cafeName: "Кавця" },
  { status: "switch_required", cafeName: "Кавця", currentCafeName: "Інша" },
  shiftStarted,
])("keeps the manual form open after a late $status", async (result) => {
  const response = startScan();
  openManual();
  await act(async () => response.resolve(result));

  expect(replace).not.toHaveBeenCalled();
  expect(control("request.code")).toBeDefined();
  expect(control("request.error").props.error).toBeUndefined();
  if (result.status === "shift_started")
    expect(reloadShift).toHaveBeenCalledOnce();
});

it("stays on manual when the shift refresh finishes after the switch", async () => {
  const refresh = Promise.withResolvers<void>();
  reloadShift.mockReturnValueOnce(refresh.promise);
  const response = startScan();
  await act(async () => response.resolve(shiftStarted));
  expect(reloadShift).toHaveBeenCalledOnce();

  openManual();
  await act(async () => refresh.resolve());

  expect(replace).not.toHaveBeenCalled();
  expect(control("request.code")).toBeDefined();
});

it("lets manual entry submit while a discarded scan settles, then shows the typed error", async () => {
  const response = startScan();
  openManual();
  expect(control("request.code-submit").props.busy).toBe(false);
  expect(camera()).toBeUndefined();
  act(() => control("request.code").props.onChangeText("k7q4-m2zx"));
  const typed = Promise.withResolvers<PosterScanResult>();
  scanPoster.mockReturnValueOnce(typed.promise);
  act(() => {
    void control("request.code-submit").props.onPress();
  });
  expect(control("request.code-submit").props.busy).toBe(true);
  expect(scanPoster).toHaveBeenCalledTimes(1);

  await act(async () => response.reject(new Error("Помилка камери")));
  expect(scanPoster).toHaveBeenCalledTimes(2);
  expect(scanPoster).toHaveBeenLastCalledWith(code, false);
  expect(control("request.code-submit").props.busy).toBe(true);
  expect(control("request.error").props.error).toBeUndefined();

  await act(async () => typed.reject(new UnknownPosterError(unknown)));
  expect(control("request.code").props.error).toBe(unknown);
  expect(control("request.code-submit").props.busy).toBe(false);
});

it("drops a queued code and stays put once the person leaves the screen", async () => {
  const response = startScan();
  openManual();
  act(() => control("request.code").props.onChangeText("k7q4-m2zx"));
  act(() => {
    void control("request.code-submit").props.onPress();
  });
  act(() => root.unmount());
  await act(async () => response.resolve(shiftStarted));

  expect(scanPoster).toHaveBeenCalledTimes(1);
  expect(replace).not.toHaveBeenCalled();
});

it("does not navigate when a scan starts a Shift after the person leaves", async () => {
  const response = startScan();
  act(() => root.unmount());
  await act(async () => response.resolve(shiftStarted));

  expect(reloadShift).toHaveBeenCalledOnce();
  expect(replace).not.toHaveBeenCalled();
});

it("accepts a new scan on return to the camera and opens Scanner Mode", async () => {
  const first = startScan();
  openManual();
  expect(control("request.camera")).toBeDefined();
  act(() => control("request.camera").props.onPress());
  await act(async () => first.resolve({ status: "pending", cafeName: "Інша" }));
  expect(control("request.sent")).toBeUndefined();

  const next = startScan();
  await act(async () => next.resolve(shiftStarted));
  expect(scanPoster).toHaveBeenCalledTimes(2);
  expect(reloadShift).toHaveBeenCalledOnce();
  expect(replace).toHaveBeenCalledWith("/");
});

it("shows an ordinary camera failure and allows retrying", async () => {
  const response = startScan();
  await act(async () => response.reject(new UnknownPosterError(unknown)));
  expect(control("request.error").props.error).toMatchObject({
    title: unknown,
  });
  expect(camera()).toBeDefined();
});
