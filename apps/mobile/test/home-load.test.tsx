import { act, cleanup, renderHook, waitFor } from "./support/render-hook";
import type { CafeBalancesResponse, MeResponse, Shift } from "@kavtsya/shared";
import type { ReactNode } from "react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * What Home shows when its reads fail offline (#516). `expo-router` and the API
 * are stubbed as in `mode-context.test.tsx`.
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

const { MeProvider, useMe } = await import("@/features/account/me-context");
const { ModeProvider, useMode } = await import("@/features/mode/mode-context");
const {
  BALANCES_STALE_DETAIL,
  HomeReadsProvider,
  SHIFT_CHECK_FAILED_DETAIL,
  useHomeLoad,
} = await import("@/features/mode/use-home-load");
const { useHomeBalances } = await import("@/features/loyalty/use-balances");

const CUSTOMER: MeResponse = {
  id: "u1",
  email: "customer@kavtsya.test",
  name: "Оля",
  roles: ["customer"],
  cafes: [],
  pushConsent: false,
};

const OFFLINE = "Немає зв'язку з Кавцею — перевір інтернет і спробуй ще раз";

const SHIFT_A: Shift = {
  cafeId: "11111111-1111-1111-1111-111111111111",
  cafeName: "Кавця на Січових",
  expiresAt: "2026-08-21T18:00:00.000Z",
};
const SHIFT_B: Shift = { ...SHIFT_A, cafeName: "Кавця на Подолі" };

function Providers({ children }: { children: ReactNode }) {
  return (
    <MeProvider>
      <ModeProvider>
        <HomeReadsProvider>{children}</HomeReadsProvider>
      </ModeProvider>
    </MeProvider>
  );
}

/** Customer Home with its balances list, plus the reloads a focus refresh fires. */
function renderHome() {
  return renderHook(
    () => ({
      load: useHomeLoad(),
      balances: useHomeBalances(),
      reload: useMe().reload,
      reloadShift: useMode().reloadShift,
    }),
    { wrapper: Providers },
  );
}

type Rendered = ReturnType<typeof renderHome>["result"];

async function refreshInBackground(result: Rendered) {
  await act(() =>
    Promise.all([result.current.reload(), result.current.reloadShift()]),
  );
}

function readyLoad(result: {
  current: { load: ReturnType<typeof useHomeLoad> };
}) {
  const { load } = result.current;
  if (load.view !== "ready") throw new Error(`Home is ${load.view}, not ready`);
  return load;
}

async function retry(result: Rendered) {
  const { load } = result.current;
  if (load.view === "loading") throw new Error("nothing to retry yet");
  await act(async () => load.retry());
}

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

beforeEach(() => {
  fetchMe.mockResolvedValue(CUSTOMER);
  fetchMyShift.mockResolvedValue(null);
  fetchBalances.mockResolvedValue(BALANCES);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useHomeLoad", () => {
  it("keeps a loaded Home on screen when a refresh fails, and says so", async () => {
    const { result } = renderHome();
    await waitFor(() => expect(result.current.load.view).toBe("ready"));

    fetchMe.mockRejectedValue(new Error(OFFLINE));
    fetchMyShift.mockRejectedValue(new Error(OFFLINE));
    await refreshInBackground(result);

    expect(result.current.load).toMatchObject({
      view: "ready",
      failure: { title: OFFLINE },
    });
  });

  it("clears that error line once one retry gets both answers", async () => {
    const { result } = renderHome();
    await waitFor(() => expect(result.current.load.view).toBe("ready"));
    fetchMe.mockRejectedValue(new Error(OFFLINE));
    fetchMyShift.mockRejectedValue(new Error(OFFLINE));
    await refreshInBackground(result);

    fetchMe.mockResolvedValue(CUSTOMER);
    fetchMyShift.mockResolvedValue(null);
    await retry(result);

    expect(result.current.load).toMatchObject({ view: "ready", failure: null });
  });

  it("retries both reads from the profile error screen", async () => {
    fetchMe.mockRejectedValue(new Error(OFFLINE));
    fetchMyShift.mockRejectedValue(new Error(OFFLINE));
    const { result } = renderHome();
    await waitFor(() => expect(result.current.load.view).toBe("unavailable"));

    fetchMe.mockResolvedValue(CUSTOMER);
    fetchMyShift.mockResolvedValue(null);
    await retry(result);

    await waitFor(() =>
      expect(result.current.load).toMatchObject({
        view: "ready",
        failure: null,
      }),
    );
  });

  it("shows a new failure after one with the same words was dismissed", async () => {
    const { result } = renderHome();
    await waitFor(() => expect(result.current.load.view).toBe("ready"));
    fetchMe.mockRejectedValue(new Error(OFFLINE));
    await refreshInBackground(result);
    const { load } = result.current;
    if (load.view !== "ready") throw new Error("Home left the ready view");
    act(() => load.dismiss());
    expect(result.current.load).toMatchObject({ failure: null });

    fetchMe.mockResolvedValue(CUSTOMER);
    fetchMyShift.mockRejectedValue(new Error(OFFLINE));
    await refreshInBackground(result);

    expect(result.current.load).toMatchObject({
      view: "ready",
      failure: { title: OFFLINE, detail: SHIFT_CHECK_FAILED_DETAIL },
    });
  });

  it("does not let an earlier shift's ended notice hide a failure on the next shift", async () => {
    fetchMyShift.mockResolvedValue(SHIFT_A);
    const { result } = renderHome();
    await waitFor(() => expect(result.current.load.view).toBe("ready"));
    fetchMyShift.mockResolvedValue(null);
    await refreshInBackground(result);
    fetchMyShift.mockResolvedValue(SHIFT_B);
    await refreshInBackground(result);

    fetchMe.mockRejectedValue(new Error(OFFLINE));
    await refreshInBackground(result);

    expect(result.current.load).toMatchObject({
      view: "ready",
      failure: { title: OFFLINE },
    });
  });

  it("starts one round of reads for presses in one batch, and ignores presses while it loads", async () => {
    fetchMe.mockRejectedValue(new Error(OFFLINE));
    const { result } = renderHome();
    await waitFor(() => expect(result.current.load.view).toBe("unavailable"));
    fetchMe.mockClear();
    fetchMyShift.mockClear();
    fetchMe.mockReturnValue(new Promise(() => {}));
    fetchMyShift.mockReturnValue(new Promise(() => {}));

    const { load } = result.current;
    if (load.view !== "unavailable") throw new Error("left the error screen");
    act(() => {
      load.retry();
      load.retry();
      load.retry();
    });
    await retry(result);

    expect(fetchMe).toHaveBeenCalledTimes(1);
    expect(fetchMyShift).toHaveBeenCalledTimes(1);
    expect(result.current.load).toMatchObject({ busy: true });
  });

  it("does not let a pending initial shift check block retry after a cold profile failure", async () => {
    fetchMe.mockRejectedValue(new Error(OFFLINE));
    fetchMyShift.mockReturnValue(new Promise(() => {}));
    const { result } = renderHome();
    await waitFor(() => expect(result.current.load.view).toBe("unavailable"));
    expect(result.current.load).toMatchObject({ busy: false });

    fetchMe.mockResolvedValue(CUSTOMER);
    fetchMyShift.mockResolvedValue(null);
    await retry(result);

    await waitFor(() =>
      expect(result.current.load).toMatchObject({
        view: "ready",
        failure: null,
      }),
    );
  });

  it("reports a failed balances refresh on the error line, and one retry re-reads them", async () => {
    const { result } = renderHome();
    await waitFor(() =>
      expect(result.current.balances.balances).toEqual(BALANCES),
    );
    fetchMe.mockRejectedValue(new Error(OFFLINE));
    fetchMyShift.mockRejectedValue(new Error(OFFLINE));
    fetchBalances.mockRejectedValue(new Error(OFFLINE));
    await refreshInBackground(result);
    await act(() => result.current.balances.reload());

    expect(result.current.load).toMatchObject({
      view: "ready",
      failure: {
        title: OFFLINE,
        detail: `${SHIFT_CHECK_FAILED_DETAIL} ${BALANCES_STALE_DETAIL}`,
      },
    });

    const EARNED = [{ ...BALANCES[0], balance: 3 }];
    fetchMe.mockResolvedValue(CUSTOMER);
    fetchMyShift.mockResolvedValue(null);
    fetchBalances.mockResolvedValue(EARNED);
    await retry(result);

    await waitFor(() =>
      expect(result.current.load).toMatchObject({
        view: "ready",
        failure: null,
      }),
    );
    expect(result.current.balances.balances).toEqual(EARNED);
  });

  it("names a failure that joins with the same words as a new one, so its banner remounts", async () => {
    const { result } = renderHome();
    await waitFor(() =>
      expect(result.current.balances.balances).toEqual(BALANCES),
    );
    fetchBalances.mockRejectedValue(new Error(OFFLINE));
    await act(() => result.current.balances.reload());
    const balancesOnly = readyLoad(result).failure;

    fetchMe.mockRejectedValue(new Error(OFFLINE));
    await act(() => result.current.reload());
    const withProfile = readyLoad(result).failure;

    expect(withProfile).toMatchObject({
      title: balancesOnly?.title,
      detail: balancesOnly?.detail,
    });
    expect(withProfile?.id).not.toBe(balancesOnly?.id);
  });

  it("stops being busy when a Mode switch takes a pending read off Home", async () => {
    function CustomerSurface() {
      useHomeBalances();
      return null;
    }
    function ModeSurface() {
      return useMode().mode === "customer" ? <CustomerSurface /> : null;
    }
    const { result } = renderHook(
      () => ({
        load: useHomeLoad(),
        reload: useMe().reload,
        mode: useMode().mode,
      }),
      {
        wrapper: ({ children }) => (
          <Providers>
            <ModeSurface />
            {children}
          </Providers>
        ),
      },
    );
    await waitFor(() => expect(result.current.load.view).toBe("ready"));
    fetchMe.mockRejectedValue(new Error(OFFLINE));
    await act(() => result.current.reload());

    fetchBalances.mockReturnValue(new Promise(() => {}));
    fetchMyShift.mockResolvedValue(SHIFT_A);
    const { retry } = readyLoad(result);
    await act(async () => retry());

    await waitFor(() => expect(result.current.mode).toBe("scanner"));
    expect(result.current.load).toMatchObject({
      view: "ready",
      failure: { title: OFFLINE },
      busy: false,
    });
  });

  it("frees retry once a claimable-balance poll supersedes its read, however fast the polls come", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const CLAIMABLE = [{ ...BALANCES[0], balance: 5 }];
    fetchBalances.mockResolvedValue(CLAIMABLE);
    const { result } = renderHome();
    await waitFor(() =>
      expect(result.current.balances.balances).toEqual(CLAIMABLE),
    );
    fetchBalances.mockRejectedValue(new Error(OFFLINE));
    await act(() => result.current.balances.reload());

    // Every request outlasts the poll's cadence, so some read is always out.
    fetchBalances.mockReturnValue(new Promise(() => {}));
    await retry(result);
    expect(result.current.load).toMatchObject({ busy: true });
    // The poll's cadence, CLAIMABLE_POLL_MS in use-balances.ts.
    await act(async () => vi.advanceTimersByTime(2500));

    expect(result.current.load).toMatchObject({ busy: false });
    fetchMe.mockClear();
    await retry(result);
    expect(fetchMe).toHaveBeenCalledTimes(1);
  });
});
