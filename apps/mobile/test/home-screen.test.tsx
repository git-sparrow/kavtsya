import { act, cleanup, renderHook, waitFor } from "./support/render-hook";
import type { CafeBalancesResponse, MeResponse, Shift } from "@kavtsya/shared";
import type { ReactNode } from "react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Home's error banner as the Mode dispatcher mounts it (#516). React Native
 * stays out of the runner, so the screen's components are stubbed; the banner
 * stub keeps the real notice lifetime, which is what decides whether an exit
 * still running may dismiss what the banner shows by then.
 */
vi.mock("expo-router", () => ({
  useFocusEffect: (callback: () => void | (() => void)) => {
    useEffect(callback, [callback]);
  },
}));

const fetchMe = vi.fn<() => Promise<MeResponse>>();
const fetchMyShift = vi.fn<() => Promise<Shift | null>>();
const fetchBalances = vi.fn<() => Promise<CafeBalancesResponse>>();
vi.mock("@/lib/api", () => ({
  fetchMe: () => fetchMe(),
  fetchMyShift: () => fetchMyShift(),
  fetchBalances: () => fetchBalances(),
}));

const Nothing = () => null;
vi.mock("react-native", () => ({ ActivityIndicator: Nothing, View: Nothing }));
vi.mock("@/components/button", () => ({ Button: Nothing }));
vi.mock("@/components/screen", () => ({ Screen: Nothing }));
vi.mock("@/components/status-strip", () => ({ StatusStrip: Nothing }));
vi.mock("@/components/render-error-fallback", () => ({
  LandingErrorBoundary: Nothing,
}));
vi.mock("@/features/account/sign-out", () => ({ signOut: vi.fn() }));
vi.mock("@/features/loyalty/member-code-card", () => ({
  MemberCodeCard: Nothing,
}));
vi.mock("@/features/loyalty/use-member-code", () => ({
  useCachedMemberCode: () => null,
}));
vi.mock("@/features/mode/owner-mode", () => ({ OwnerMode: Nothing }));
vi.mock("@/features/mode/scanner-mode", () => ({ ScannerMode: Nothing }));
vi.mock("@/features/push/use-push-token-upkeep", () => ({
  usePushTokenUpkeep: () => {},
}));
vi.mock("@/theme", () => ({ useTheme: () => ({ c: {}, space: {} }) }));

/** The banner on screen, and the ✕ exits it started that are still running. */
const screen: { banner: { title: string } | null; exits: (() => void)[] } = {
  banner: null,
  exits: [],
};
let pressDismiss: () => void = () => {};
vi.mock("@/components/notice-banner", async () => {
  const { useNoticeLifetime } = await import("@/lib/use-notice-lifetime");
  return {
    NoticeBanner: ({
      title,
      onDismiss,
    }: {
      title: string;
      onDismiss: () => void;
    }) => {
      pressDismiss = useNoticeLifetime({
        lifetime: "persistent",
        onDismiss,
        exit: (done) => screen.exits.push(done),
      });
      useEffect(() => {
        screen.banner = { title };
        return () => {
          screen.banner = null;
        };
      }, [title]);
      return null;
    },
  };
});

let reloadBalances: () => Promise<void> = async () => {};
vi.mock("@/features/mode/customer-mode", async () => {
  const { useHomeBalances } = await import("@/features/loyalty/use-balances");
  return {
    CustomerMode: () => {
      reloadBalances = useHomeBalances().reload;
      return null;
    },
  };
});

const { MeProvider, useMe } = await import("@/features/account/me-context");
const { ModeProvider } = await import("@/features/mode/mode-context");
const { default: Home } = await import("@/app/(app)/index");

const CUSTOMER: MeResponse = {
  id: "u1",
  email: "customer@kavtsya.test",
  name: "Оля",
  roles: ["customer"],
  cafes: [],
  pushConsent: false,
};

const BALANCES: CafeBalancesResponse = [
  {
    cafeId: "cafe-1",
    cafeName: "Кавярня «Демо»",
    balance: 2,
    threshold: 5,
    reward: { type: "free_drink" },
    archived: false,
  },
];

const OFFLINE = "Немає зв'язку з Кавцею — перевір інтернет і спробуй ще раз";

beforeEach(() => {
  fetchMe.mockResolvedValue(CUSTOMER);
  fetchMyShift.mockResolvedValue(null);
  fetchBalances.mockResolvedValue(BALANCES);
  screen.banner = null;
  screen.exits = [];
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Home's error banner", () => {
  it("does not let an old banner's exit dismiss a new failure that reads the same", async () => {
    const { result } = renderHook(() => useMe().reload, {
      wrapper: ({ children }: { children: ReactNode }) => (
        <MeProvider>
          <ModeProvider>
            <Home />
            {children}
          </ModeProvider>
        </MeProvider>
      ),
    });
    await waitFor(() => expect(fetchBalances).toHaveBeenCalled());
    await act(() => reloadBalances());
    fetchBalances.mockRejectedValue(new Error(OFFLINE));
    await act(() => reloadBalances());
    expect(screen.banner).toEqual({ title: OFFLINE });

    act(() => pressDismiss());
    fetchMe.mockRejectedValue(new Error(OFFLINE));
    await act(() => result.current());
    act(() => screen.exits.forEach((finish) => finish()));

    expect(screen.banner).toEqual({ title: OFFLINE });
  });
});
