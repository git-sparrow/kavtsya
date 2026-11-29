import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { cleanup, renderHook, waitFor } from "./support/render-hook";

/**
 * The cached member code is the Customer's offline identity (#21, ADR 0006).
 * It is keyed by the account the device session holds, not by `/api/me`, so a
 * cold launch with the API unreachable still shows it (#462).
 */

const store = new Map<string, string>();
vi.mock("expo-secure-store", () => ({
  getItemAsync: async (key: string) => store.get(key) ?? null,
  setItemAsync: async (key: string, value: string) =>
    void store.set(key, value),
  deleteItemAsync: async (key: string) => void store.delete(key),
}));
const fetchMemberCode = vi.fn<() => Promise<string>>();
vi.mock("@/lib/api", () => ({ fetchMemberCode }));

const { SignedInAccountProvider } =
  await import("../src/features/account/signed-in-account");
const { useCachedMemberCode, useMemberCode } =
  await import("../src/features/loyalty/use-member-code");

function signedInAs(userId: string | null) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <SignedInAccountProvider userId={userId}>
        {children}
      </SignedInAccountProvider>
    );
  };
}

beforeEach(() => {
  store.clear();
  fetchMemberCode.mockReset();
  fetchMemberCode.mockRejectedValue(new TypeError("Network request failed"));
});

afterEach(cleanup);

it("shows the cached code with the API unreachable", async () => {
  store.set("kavtsya.member_code.u1", "K7Q4M2ZX");

  const { result } = renderHook(() => useMemberCode(), {
    wrapper: signedInAs("u1"),
  });

  await waitFor(() => expect(result.current).toBe("K7Q4M2ZX"));
});

it("never shows another account's cached code", async () => {
  store.set("kavtsya.member_code.u1", "K7Q4M2ZX");

  const { result } = renderHook(() => useMemberCode(), {
    wrapper: signedInAs("u2"),
  });

  await waitFor(() => expect(fetchMemberCode).toHaveBeenCalled());
  expect(result.current).toBeNull();
});

it("fetches and caches the code once when nothing is cached", async () => {
  fetchMemberCode.mockResolvedValue("ABCD1234");

  const { result } = renderHook(() => useMemberCode(), {
    wrapper: signedInAs("u1"),
  });

  await waitFor(() => expect(result.current).toBe("ABCD1234"));
  expect(store.get("kavtsya.member_code.u1")).toBe("ABCD1234");
});

it("shows nothing while no account is signed in", () => {
  store.set("kavtsya.member_code.u1", "K7Q4M2ZX");

  const { result } = renderHook(() => useMemberCode(), {
    wrapper: signedInAs(null),
  });

  expect(result.current).toBeNull();
  expect(fetchMemberCode).not.toHaveBeenCalled();
});

it("the cache-only read shows a cached code and never asks the API", async () => {
  store.set("kavtsya.member_code.u1", "K7Q4M2ZX");

  const { result } = renderHook(() => useCachedMemberCode(), {
    wrapper: signedInAs("u1"),
  });

  await waitFor(() => expect(result.current).toBe("K7Q4M2ZX"));
  expect(fetchMemberCode).not.toHaveBeenCalled();
});

it("the cache-only read never creates a code for an account without one", async () => {
  fetchMemberCode.mockResolvedValue("ABCD1234");

  const { result } = renderHook(() => useCachedMemberCode(), {
    wrapper: signedInAs("owner"),
  });

  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(result.current).toBeNull();
  expect(fetchMemberCode).not.toHaveBeenCalled();
  expect(store.size).toBe(0);
});
