import { useEffect, useState } from "react";
import * as SecureStore from "expo-secure-store";

import {
  accountKey,
  setAccountEntry,
} from "@/features/account/account-storage";
import { useSignedInAccountId } from "@/features/account/signed-in-account";
import { fetchMemberCode } from "@/lib/api";

/** The pre-#91 account-less entry — deleted on sight so nobody inherits it. */
const LEGACY_STORAGE_KEY = "kavtsya.member_code";

/**
 * The Customer's stable member code (#21, ADR 0006): the offline fallback the
 * CafeOwner types when the QR can't be scanned. The code never rotates, so the
 * device cache is authoritative once filled: cached → shown instantly with no
 * network at all (the whole point — a basement café with no signal); not yet
 * cached → fetched once and stored. A first launch that is offline retries on
 * the next mount; until then the code is simply absent (null).
 *
 * Keyed by the account the device session holds rather than by `/api/me`, so
 * an offline cold launch, which cannot load the profile, still finds it.
 */
export function useMemberCode(): string | null {
  return useStoredMemberCode(true);
}

/**
 * The member code only if this device already cached it; never asks the API.
 * For screens that cannot tell whether the account is a Customer: the server
 * creates a code on first request, so fetching there would mint one for every
 * CafeOwner and barista who lands on it.
 */
export function useCachedMemberCode(): string | null {
  return useStoredMemberCode(false);
}

function useStoredMemberCode(fetchIfMissing: boolean): string | null {
  const userId = useSignedInAccountId();
  // The code is stored WITH the account it belongs to, and an account switch
  // drops it during this very render (the sanctioned adjust-state-on-render
  // pattern) — the previous account's code never paints, not even for the
  // frame before an effect could run.
  const [entry, setEntry] = useState<{
    userId: string | null;
    code: string | null;
  }>({ userId, code: null });
  if (entry.userId !== userId) setEntry({ userId, code: null });

  useEffect(() => {
    if (!userId) return;
    let active = true;

    void SecureStore.deleteItemAsync(LEGACY_STORAGE_KEY);

    async function load(accountId: string) {
      const cached = await SecureStore.getItemAsync(
        accountKey("member_code", accountId),
      );
      if (cached) {
        if (active) setEntry({ userId: accountId, code: cached });
        return;
      }
      if (!fetchIfMissing) return;
      try {
        const fetched = await fetchMemberCode();
        // Signed out mid-fetch: don't write back what sign-out cleared (#402).
        if (!active) return;
        await setAccountEntry("member_code", accountId, fetched);
        setEntry({ userId: accountId, code: fetched });
      } catch {
        // Offline before the first fetch ever succeeded: nothing to show yet.
        // The QR path still works when back online; we retry on next mount.
      }
    }

    // One entry PER ACCOUNT (#91): the member code is an earning identity, so
    // on a shared or handed-over device account B never inherits A's code.
    void load(userId);
    return () => {
      active = false;
    };
  }, [userId, fetchIfMissing]);

  return entry.userId === userId ? entry.code : null;
}
