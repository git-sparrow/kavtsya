import { act, cleanup, renderHook } from "./support/render-hook";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useScreenAction } from "@/lib/use-screen-action";

/** Stands in for whatever `useApiResource` last returned. */
function read(error: string | null) {
  return { error };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("useScreenAction: the one error line", () => {
  it("shows the read's error when the user has done nothing", () => {
    const { result } = renderHook(() => useScreenAction(read("Немає мережі")));

    expect(result.current.error).toBe("Немає мережі");
  });

  it("lets the user's own failure speak over the read's", async () => {
    const { result } = renderHook(() => useScreenAction(read("Немає мережі")));

    await act(() =>
      result.current.run(
        () => Promise.reject(new Error("Не вдалося завершити зміну")),
        "fallback",
      ),
    );

    expect(result.current.error).toBe("Не вдалося завершити зміну");
  });

  it("falls back when the failure carries no message of its own", async () => {
    const { result } = renderHook(() => useScreenAction(read(null)));

    await act(() =>
      result.current.run(
        () => Promise.reject("a bare string"),
        "Не вдалося видалити бариста",
      ),
    );

    expect(result.current.error).toBe("Не вдалося видалити бариста");
  });

  it("clears the previous refusal when the next action starts", async () => {
    const { result } = renderHook(() => useScreenAction(read(null)));
    await act(() =>
      result.current.run(() => Promise.reject(new Error("Збій")), "fallback"),
    );

    await act(() => result.current.run(() => Promise.resolve(), "fallback"));

    expect(result.current.error).toBeNull();
  });

  it("still surfaces a read error after a successful action", async () => {
    // The Barista Roster re-reads after every action. If approving works but
    // the refresh behind it fails, the owner is looking at a stale board and
    // must be told — so acting cannot be what silences the read.
    const { result, rerender } = renderHook<
      ReturnType<typeof useScreenAction>,
      { error: string | null }
    >(({ error }) => useScreenAction(read(error)), {
      initialProps: { error: null },
    });

    await act(() => result.current.run(() => Promise.resolve(), "fallback"));
    rerender({ error: "Не вдалося завантажити ростер" });

    expect(result.current.error).toBe("Не вдалося завантажити ростер");
  });
});

describe("useScreenAction: busy", () => {
  it("is true only while the action is in flight", async () => {
    const { result } = renderHook(() => useScreenAction(read(null)));
    expect(result.current.busy).toBe(false);

    let finish!: () => void;
    const work = new Promise<void>((resolve) => {
      finish = resolve;
    });
    let running!: Promise<void>;
    act(() => {
      running = result.current.run(() => work, "fallback");
    });
    expect(result.current.busy).toBe(true);

    await act(async () => {
      finish();
      await running;
    });

    expect(result.current.busy).toBe(false);
  });

  it("comes back down when the action fails", async () => {
    const { result } = renderHook(() => useScreenAction(read(null)));

    await act(() =>
      result.current.run(() => Promise.reject(new Error("Ні")), "fallback"),
    );

    expect(result.current.busy).toBe(false);
  });

  it("never rejects, so a fire-and-forget action cannot leak", async () => {
    const { result } = renderHook(() => useScreenAction(read(null)));

    await act(async () => {
      await expect(
        result.current.run(() => Promise.reject(new Error("Ні")), "fallback"),
      ).resolves.toBeUndefined();
    });
  });
});
