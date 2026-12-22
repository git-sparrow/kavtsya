import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { act, cleanup, renderHook } from "./support/render-hook";

const native = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  isAvailableAsync: vi.fn(),
  signInAsync: vi.fn(),
  getNativeModule: vi.fn(),
  platform: { OS: "ios" },
  googleSignIn: { configure: vi.fn(), signIn: vi.fn() },
}));

vi.mock("@react-native-google-signin/google-signin", () => ({
  GoogleSignin: native.googleSignIn,
}));
vi.mock("@/lib/auth-client", () => ({ apiFetch: native.apiFetch }));
vi.mock("expo-router", () => ({}));
vi.mock("expo-apple-authentication", () => ({
  isAvailableAsync: native.isAvailableAsync,
  signInAsync: native.signInAsync,
  AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
}));
vi.mock("expo-crypto", () => ({
  getRandomBytesAsync: async () => new Uint8Array(32),
  digestStringAsync: async () => "digest",
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  CryptoEncoding: { HEX: "hex" },
}));
vi.mock("react-native", () => ({
  Platform: native.platform,
  TurboModuleRegistry: { get: native.getNativeModule },
}));

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  native.platform.OS = "ios";
  native.apiFetch.mockResolvedValue({ data: { apple: true, google: true } });
  native.isAvailableAsync.mockResolvedValue(true);
  native.getNativeModule.mockReturnValue({});
  vi.stubEnv("EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID", "web");
  vi.stubEnv("EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID", "ios");
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

async function load() {
  const { useSignInProviders } =
    await import("@/features/account/social-sign-in-native");
  const { result } = renderHook(useSignInProviders);
  await act(async () => {});
  return result.current;
}

it("keeps providers hidden when API support is unknown", async () => {
  native.apiFetch.mockResolvedValue({ error: {} });
  expect(await load()).toBeNull();
  expect(native.isAvailableAsync).not.toHaveBeenCalled();
});

it("skips Apple availability when both providers are disabled by the API", async () => {
  native.apiFetch.mockResolvedValue({ data: { apple: false, google: false } });
  expect(await load()).toEqual({ apple: false, google: false });
  expect(native.isAvailableAsync).not.toHaveBeenCalled();
});

it("shows both supported providers on iOS", async () => {
  expect(await load()).toEqual({ apple: true, google: true });
});

it("keeps Google visible when Apple is unavailable", async () => {
  native.isAvailableAsync.mockRejectedValue(new Error());
  expect(await load()).toEqual({ apple: false, google: true });
});

it.each([
  "EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID",
  "EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID",
])("hides Google on iOS without %s", async (key) => {
  vi.stubEnv(key, undefined);
  expect(await load()).toEqual({ apple: true, google: false });
});

it("hides Google without its native module", async () => {
  native.getNativeModule.mockReturnValue(null);
  expect(await load()).toEqual({ apple: true, google: false });
});

it.each([
  ["android", true],
  ["web", false],
])("gates provider visibility on %s", async (platform, google) => {
  native.platform.OS = platform;
  vi.stubEnv("EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID", undefined);
  expect(await load()).toEqual({ apple: false, google });
  expect(native.isAvailableAsync).not.toHaveBeenCalled();
});

it("treats ERR_REQUEST_CANCELED as silent cancellation and preserves ERR_REQUEST_UNKNOWN", async () => {
  const { authorizeSocialSignIn } =
    await import("@/features/account/social-sign-in-native");
  const unknown = Object.assign(new Error(), { code: "ERR_REQUEST_UNKNOWN" });
  native.signInAsync
    .mockRejectedValueOnce(
      Object.assign(new Error(), { code: "ERR_REQUEST_CANCELED" }),
    )
    .mockRejectedValueOnce(unknown);
  await expect(authorizeSocialSignIn("apple")).resolves.toBeNull();
  await expect(authorizeSocialSignIn("apple")).rejects.toBe(unknown);
});

it("treats Google's cancelled response as silent cancellation", async () => {
  const { authorizeSocialSignIn } =
    await import("@/features/account/social-sign-in-native");
  native.googleSignIn.signIn.mockResolvedValue({
    type: "cancelled",
    data: null,
  });
  await expect(authorizeSocialSignIn("google")).resolves.toBeNull();
});
