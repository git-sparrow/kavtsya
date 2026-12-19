import { useCallback, useState } from "react";

import type { ApiResource } from "./use-api-resource";

/**
 * A screen's own doing, next to what it read. A screen that both reads
 * something and lets the user act on it can fail two ways (the read never
 * landed, or the user's tap was refused) and has one place to say so.
 */
export type ScreenAction = {
  /**
   * The single line the screen shows. The user's own action speaks first: they
   * just tapped something, so its refusal is the news, and a background read
   * that also failed can wait its turn.
   */
  error: string | null;
  /** True while `run` is in flight — what disables the controls that start it. */
  busy: boolean;
  /**
   * Perform one of the user's actions. Never rejects: a failure lands in
   * `error` behind the fallback message, so callers can `void` it.
   */
  run: (work: () => Promise<void>, fallback: string) => Promise<void>;
};

/**
 * Folds a resource's read error together with the user's own action into the
 * one error line a screen shows.
 */
export function useScreenAction(
  resource: Pick<ApiResource<unknown>, "error">,
): ScreenAction {
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async (work: () => Promise<void>, fallback: string) => {
      setBusy(true);
      setActionError(null);
      try {
        await work();
      } catch (e) {
        setActionError(e instanceof Error ? e.message : fallback);
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  return {
    error: actionError ?? resource.error,
    busy,
    run,
  };
}
