import { decodeJwt, importPKCS8, SignJWT } from "jose";
import { z } from "zod";
import type { Clock } from "./clock";

export const APPLE_BUNDLE_ID = "com.kavtsya.app";
const issuer = "https://appleid.apple.com";
const tokenResponse = z.object({
  refresh_token: z.string().min(1),
  id_token: z.string(),
});

export type AppleClient = Awaited<ReturnType<typeof createAppleClient>>;

export class AppleError extends Error {}

export async function createAppleClient({
  teamId,
  keyId,
  privateKey,
  fetch,
  clock,
}: {
  teamId: string;
  keyId: string;
  privateKey: string;
  fetch: typeof globalThis.fetch;
  clock: Clock;
}) {
  const key = await importPKCS8(privateKey, "ES256");

  async function post(
    endpoint: "token" | "revoke",
    fields: Record<string, string>,
  ) {
    const now = Math.floor(clock.now().getTime() / 1000);
    const secret = await new SignJWT({})
      .setProtectedHeader({ alg: "ES256", kid: keyId })
      .setIssuer(teamId)
      .setSubject(APPLE_BUNDLE_ID)
      .setAudience(issuer)
      .setIssuedAt(now)
      .setExpirationTime(now + 300)
      .sign(key);
    const response = await fetch(`${issuer}/auth/${endpoint}`, {
      method: "POST",
      body: new URLSearchParams({
        client_id: APPLE_BUNDLE_ID,
        client_secret: secret,
        ...fields,
      }),
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok)
      throw new AppleError(`Apple ${endpoint} HTTP ${response.status}`);
    return response;
  }

  return {
    async exchange(code: string, subject: string) {
      const response = await post("token", {
        grant_type: "authorization_code",
        code,
      });
      const tokens = tokenResponse.parse(await response.json());
      // The code travels separately. Bind Apple's direct response to the verified sign-in.
      if (decodeJwt(tokens.id_token).sub !== subject)
        throw new AppleError("Apple subject mismatch");
      return tokens.refresh_token;
    },
    async revoke(token: string) {
      await post("revoke", { token, token_type_hint: "refresh_token" });
    },
  };
}
