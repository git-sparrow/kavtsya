import { useFocusEffect } from "expo-router";
import { useCallback } from "react";

import { useMe } from "@/features/account/me-context";
import { useScreenAction } from "@/lib/use-screen-action";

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

/** The home screen's single error line. */
export type HomeFailure = { title: string; detail?: string };

/**
 * What the Mode dispatcher can show, from its two reads: `/api/me` and the
 * shift check.
 */
export type HomeLoad =
  | { view: "loading" }
  /** `/api/me` failed, so no Mode can be derived. */
  | { view: "unavailable"; error: string; retry: () => void }
  | {
      view: "ready";
      failure: HomeFailure | null;
      busy: boolean;
      retry: () => void;
      dismiss: () => void;
    };

/** Re-reads both on every focus, so the visible Mode never lags server truth. */
export function useHomeLoad(): HomeLoad {
  const { me, error: profileError, reload } = useMe();
  const { loading, shift, shiftError, endedNotice, reloadShift } = useMode();

  useFocusEffect(
    useCallback(() => {
      void reload();
      void reloadShift();
    }, [reload, reloadShift]),
  );

  // With no answer the Mode was derived as off duty, which is what the banner
  // owes the barista. A refresh that fails over a shift already on screen keeps
  // showing real data (the hook holds the last answer), so it costs nothing.
  const shiftUnknown = shift == null ? shiftError : null;
  // Dismissible per message, so waving it away once doesn't hide the next
  // failure, and the focus refetch can't re-raise the one just dismissed.
  const action = useScreenAction({ error: shiftUnknown });

  if (profileError) {
    return {
      view: "unavailable",
      error: profileError,
      retry: () => void reload(),
    };
  }
  if (loading || !me) return { view: "loading" };

  // Both notices want the same slot, and the ended notice (#99) is the more
  // specific news; it clears itself in a few seconds.
  const title = endedNotice ? null : action.error;
  return {
    view: "ready",
    failure: title ? { title, detail: SHIFT_CHECK_FAILED_DETAIL } : null,
    busy: action.busy,
    retry: () => void action.run(reloadShift, "Не вдалося перевірити зміну"),
    dismiss: action.clear,
  };
}
