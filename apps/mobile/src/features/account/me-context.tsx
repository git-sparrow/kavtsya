import type { MeResponse } from "@kavtsya/shared";
import { createContext, type ReactNode, use, useCallback } from "react";

import { fetchMe } from "@/lib/api";
import { useApiResource } from "@/lib/use-api-resource";

type MeContextValue = {
  /**
   * The signed-in account, or null until the first load succeeds.
   * A failed refresh keeps it.
   */
  me: MeResponse | null;
  error: string | null;
  /** True while a read of /api/me is out. */
  inFlight: boolean;
  /** Refetch /api/me — call after anything that changes roles or Cafés (e.g. café registration). */
  reload: () => Promise<void>;
};

const MeContext = createContext<MeContextValue | null>(null);

/**
 * Loads /api/me once for the whole authenticated app and shares it, so screens
 * read the account from context instead of refetching or prop-drilling. The
 * profile drives both the Customer/CafeOwner split and the Café list.
 */
export function MeProvider({ children }: { children: ReactNode }) {
  const {
    data: me,
    error,
    inFlight,
    reload,
  } = useApiResource(
    useCallback(() => fetchMe(), []),
    "Помилка завантаження",
  );

  return (
    <MeContext value={{ me, error, inFlight, reload }}>{children}</MeContext>
  );
}

export function useMe(): MeContextValue {
  const value = use(MeContext);
  if (!value) throw new Error("useMe must be used within a MeProvider");
  return value;
}
