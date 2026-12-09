import { useFocusEffect } from "expo-router";
import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { useMe } from "@/features/account/me-context";

import { useMode } from "./mode-context";

/**
 * What a failed shift check actually costs, in the second line of its banner
 * (#187).
 *
 * Phrased as a condition because the app cannot scope the banner to the people
 * it is for: roster membership is not a role, so `/api/me` says «customer» for a
 * barista and a customer alike, and the failed read is exactly the answer that
 * would have told them apart. «Якщо ви на зміні» is how a Customer reads past a
 * Mode's vocabulary that was never theirs (ADR 0015), while the barista who
 * needs it still gets told what is missing.
 */
export const SHIFT_CHECK_FAILED_DETAIL =
  "Якщо ви на зміні, сканер поки недоступний.";

/** What a failed balances refresh costs: the list on screen is the last one that loaded. */
export const BALANCES_STALE_DETAIL = "Кількість зерняток могла змінитися.";

/**
 * Every read Home answers for, in the order their failures are named. `profile`
 * and `shift` are Home's own; the rest belong to a Mode's surface and join
 * through `useHomeRead` while it is on screen.
 */
const READS = ["profile", "shift", "balances"] as const;
type ReadKey = (typeof READS)[number];
type SurfaceReadKey = Exclude<ReadKey, "profile" | "shift">;

const DETAIL: Record<ReadKey, string | null> = {
  profile: null,
  shift: SHIFT_CHECK_FAILED_DETAIL,
  balances: BALANCES_STALE_DETAIL,
};

/**
 * One read as the error line sees it. `error` is set only when the failure
 * costs the user something on screen; a read that shows its own failure
 * reports null and is still retried.
 */
export type HomeRead = { error: string | null; reload: () => Promise<void> };

type SurfaceReads = Partial<Record<SurfaceReadKey, HomeRead>>;

type HomeReadsValue = {
  reads: SurfaceReads;
  register: (key: SurfaceReadKey, read: HomeRead) => () => void;
};

const HomeReadsContext = createContext<HomeReadsValue | null>(null);

/** Holds the reads a Mode's surface hands to Home's error line and retry. */
export function HomeReadsProvider({ children }: { children: ReactNode }) {
  const [reads, setReads] = useState<SurfaceReads>({});
  const register = useCallback((key: SurfaceReadKey, read: HomeRead) => {
    setReads((prev) => ({ ...prev, [key]: read }));
    return () =>
      setReads((prev) => {
        const { [key]: _gone, ...rest } = prev;
        return rest;
      });
  }, []);
  const value = useMemo(() => ({ reads, register }), [reads, register]);
  return <HomeReadsContext value={value}>{children}</HomeReadsContext>;
}

function useHomeReads(): HomeReadsValue {
  const value = use(HomeReadsContext);
  if (!value) {
    throw new Error("Home's reads must be used within a HomeReadsProvider");
  }
  return value;
}

/** Joins a surface's read to Home's single error line and its retry while mounted. */
export function useHomeRead(key: SurfaceReadKey, read: HomeRead): void {
  const { register } = useHomeReads();
  const { error, reload } = read;
  useEffect(
    () => register(key, { error, reload }),
    [register, key, error, reload],
  );
}

/**
 * The home screen's single error line. `id` names which reads failed and how:
 * a new id is a new failure even when the words are the same.
 */
export type HomeFailure = { id: string; title: string; detail?: string };

/**
 * What the Mode dispatcher can show, from its reads: `/api/me`, the shift
 * check, and whatever the visible surface registered.
 */
export type HomeLoad =
  | { view: "loading" }
  /** `/api/me` has never answered, so no Mode can be derived. */
  | { view: "unavailable"; error: string; busy: boolean; retry: () => void }
  | {
      view: "ready";
      failure: HomeFailure | null;
      busy: boolean;
      retry: () => void;
      dismiss: () => void;
    };

/**
 * Re-reads the profile and the shift on every focus, so the visible Mode never
 * lags server truth. One retry re-reads every read: it answers everything the
 * line reports.
 */
export function useHomeLoad(): HomeLoad {
  const { me, error: profileError, reload } = useMe();
  const { loading, shift, shiftError, endedNotice, reloadShift } = useMode();
  const { reads: surfaceReads } = useHomeReads();

  useFocusEffect(
    useCallback(() => {
      void reload();
      void reloadShift();
    }, [reload, reloadShift]),
  );

  const reads: Partial<Record<ReadKey, HomeRead>> = {
    // A failed profile refresh keeps the last profile on screen.
    profile: { error: profileError, reload },
    // With no answer the Mode was derived as off duty, which is what the line
    // owes the barista. A refresh that fails over a shift already on screen
    // keeps showing real data (the hook holds the last answer), so it costs
    // nothing.
    shift: { error: shift == null ? shiftError : null, reload: reloadShift },
    ...surfaceReads,
  };
  const failed = READS.flatMap((key) => {
    const error = reads[key]?.error;
    return error ? [{ key, error }] : [];
  });
  // Dismissal is scoped to which reads failed and how, not to the words on
  // screen: the next failure is news even when it reads the same, and the focus
  // refetch can't re-raise the one just dismissed.
  const identity = failed.map(({ key, error }) => `${key}:${error}`).join("\n");
  const [dismissed, setDismissed] = useState<string | null>(null);
  if (dismissed !== null && dismissed !== identity) setDismissed(null);

  // Busy with the reads this retry started, until each lands or is dropped (by
  // a later read, or by its surface leaving Home): polls and focus refreshes
  // never block it. A ref, not the `busy` state: presses in one frame all see
  // the state from before the first, and each would start another round.
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const retry = () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    const all = READS.flatMap((key) => reads[key] ?? []);
    void Promise.all(all.map((read) => read.reload())).finally(() => {
      inFlight.current = false;
      setBusy(false);
    });
  };

  if (!me && profileError) {
    return { view: "unavailable", error: profileError, busy, retry };
  }
  if (loading || !me) return { view: "loading" };

  const details = failed.flatMap(({ key }) => DETAIL[key] ?? []);
  // Both notices want the same slot, and the ended notice (#99) is the more
  // specific news; it clears itself in a few seconds.
  const showing = failed.length > 0 && dismissed !== identity && !endedNotice;
  return {
    view: "ready",
    failure: showing
      ? {
          id: identity,
          title: failed[0].error,
          detail: details.length > 0 ? details.join(" ") : undefined,
        }
      : null,
    busy,
    retry,
    dismiss: () => setDismissed(identity),
  };
}
