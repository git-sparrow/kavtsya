import { act, cleanup, renderHook, waitFor } from "./support/render-hook";
import type { MeResponse, Shift } from "@kavtsya/shared";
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
vi.mock("@/lib/api", () => ({
  fetchMe: () => fetchMe(),
  fetchMyShift: () => fetchMyShift(),
}));

const { MeProvider, useMe } = await import("@/features/account/me-context");
const { ModeProvider, useMode } = await import("@/features/mode/mode-context");
const { useHomeLoad } = await import("@/features/mode/use-home-load");

const CUSTOMER: MeResponse = {
  id: "u1",
  email: "customer@kavtsya.test",
  name: "Оля",
  roles: ["customer"],
  cafes: [],
  pushConsent: false,
};

const OFFLINE = "Немає зв'язку з Кавцею — перевір інтернет і спробуй ще раз";

function Providers({ children }: { children: ReactNode }) {
  return (
    <MeProvider>
      <ModeProvider>{children}</ModeProvider>
    </MeProvider>
  );
}

/** Home, plus the two reloads its focus refresh fires. */
function renderHome() {
  return renderHook(
    () => ({
      load: useHomeLoad(),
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

async function retry(result: Rendered) {
  const { load } = result.current;
  if (load.view === "loading") throw new Error("nothing to retry yet");
  await act(async () => load.retry());
}

beforeEach(() => {
  fetchMe.mockResolvedValue(CUSTOMER);
  fetchMyShift.mockResolvedValue(null);
});

afterEach(() => {
  cleanup();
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
});
