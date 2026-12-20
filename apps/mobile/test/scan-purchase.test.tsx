import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { act, cleanup, renderHook } from "./support/render-hook";

vi.mock("react-native", () => ({
  AccessibilityInfo: { sendAccessibilityEvent: vi.fn() },
}));
vi.mock("@/lib/announce", () => ({ announce: vi.fn() }));
const apiFetch = vi.fn();
vi.mock("@/lib/auth-client", () => ({ apiFetch }));
const { useScanPurchase } =
  await import("../src/features/scan/use-scan-purchase");
const purchase = {
  customerId: "customer",
  customerName: "Олена",
  balance: 2,
  threshold: 1,
  reward: { type: "free_drink" },
  fortune: "Добрий день",
};
beforeEach(() => apiFetch.mockReset());
afterEach(cleanup);

test.each(["idempotency_conflict", "transport"] as const)(
  "confirmation retry handles %s without losing safe replay",
  async (failure) => {
    apiFetch.mockResolvedValueOnce({ data: purchase, error: null });
    const { result } = renderHook(() => useScanPurchase("cafe"));
    await act(async () => {
      await result.current.onScanned("qr");
    });
    expect(result.current.state.phase).toBe("issued");
    apiFetch.mockResolvedValueOnce({
      data: null,
      error:
        failure === "transport" ? { message: "Offline" } : { error: failure },
    });
    await act(async () => {
      await result.current.confirmRedemption();
    });
    expect(result.current.state.phase).toBe("issued");
    expect(result.current.formError?.title).toBeTruthy();
    const firstKey = (
      apiFetch.mock.calls[1]![1] as { body: { idempotencyKey: string } }
    ).body.idempotencyKey;
    apiFetch.mockResolvedValueOnce({
      data: { balance: 1, beansSpent: 1, reward: { type: "free_drink" } },
      error: null,
    });
    await act(async () => {
      await result.current.confirmRedemption();
    });
    const retryKey = (
      apiFetch.mock.calls[2]![1] as { body: { idempotencyKey: string } }
    ).body.idempotencyKey;
    if (failure === "idempotency_conflict") expect(retryKey).not.toBe(firstKey);
    else expect(retryKey).toBe(firstKey);
    expect(result.current.state.phase).toBe("redeemed");
  },
);

test.each(["unknown_member_code", "self_scan", "manual_limit_reached"])(
  "keeps the camera and typed code on %s and permits retry",
  async (error) => {
    const { result } = renderHook(() => useScanPurchase("cafe"));
    act(() => result.current.code.onChangeText("K7Q4-M2ZX"));
    apiFetch.mockResolvedValueOnce({ error: { error } });
    await act(async () => {
      await result.current.submitTypedCode();
    });
    expect(result.current.state.phase).toBe("scanning");
    expect(result.current.code.value).toBe("K7Q4-M2ZX");
    if (error === "manual_limit_reached") {
      expect(result.current.formError?.title).toBe(
        "Ліміт на сьогодні вичерпано",
      );
      expect(result.current.code.error).toBeUndefined();
    } else {
      expect(result.current.code.error).toBeTruthy();
      expect(result.current.formError).toBeUndefined();
    }
    apiFetch.mockResolvedValueOnce({ data: purchase, error: null });
    await act(async () => {
      await result.current.submitTypedCode();
    });
    expect(result.current.state.phase).toBe("issued");
    expect(result.current.formError).toBeUndefined();
  },
);
