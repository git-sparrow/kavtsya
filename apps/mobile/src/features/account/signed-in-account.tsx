import { createContext, type ReactNode, use } from "react";

const SignedInAccountContext = createContext<string | null>(null);

/**
 * The account the device session holds, from the root's session gate. Unlike
 * `/api/me` it needs no network, so per-account device data (the member code)
 * stays reachable on an offline cold launch (#462, ADR 0006).
 */
export function SignedInAccountProvider({
  userId,
  children,
}: {
  userId: string | null;
  children: ReactNode;
}) {
  return (
    <SignedInAccountContext value={userId}>{children}</SignedInAccountContext>
  );
}

/** The signed-in account's id, or null while no session is held. */
export function useSignedInAccountId(): string | null {
  return use(SignedInAccountContext);
}
