import { randomInt } from "node:crypto";
import { expo } from "@better-auth/expo";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { emailOTP } from "better-auth/plugins";
import type { Pool } from "pg";
import { SIGN_IN_RESEND_SECONDS } from "@kavtsya/shared";

/**
 * Better Auth instance type. Derived from `createAuth` (not `betterAuth`
 * directly) so it carries our exact plugin/option set — the generic default
 * `betterAuth` return type is too loose to assign our instance to. Built
 * per-process (and per-test) so the connection and secret are injected, not
 * imported as a singleton — mirroring how the app takes `db` and `clock`.
 */
export type Auth = ReturnType<typeof createAuth>;

/** The session payload Better Auth resolves from a request's cookies. */
type Resolved = NonNullable<Awaited<ReturnType<Auth["api"]["getSession"]>>>;
export type AuthUser = Resolved["user"];
export type AuthSession = Resolved["session"];

export type SignInCodeSender = (message: {
  email: string;
  code: string;
}) => Promise<void>;

export interface AuthOptions {
  sendSignInCode: SignInCodeSender | undefined;
  review?: { email: string; code: string };
  devCode?: string;
  /**
   * A node-postgres Pool. Better Auth owns its auth tables (user, session,
   * account, verification) through this connection; the rest of the app keeps
   * using postgres.js (ADR 0005). Better Auth has no postgres.js adapter, so a
   * pg Pool against the same database is the supported integration.
   */
  database: Pool;
  secret: string;
  baseURL: string;
  /**
   * Production trusts only the app's own scheme. Elsewhere Expo Go's `exp://`
   * is trusted too, so the app can sign in from a dev build.
   */
  production: boolean;
}

/** The mobile app's own scheme (`app.json` → `scheme`). */
const APP_ORIGIN = "kavtsya://";

export function createAuth({
  database,
  secret,
  baseURL,
  production,
  sendSignInCode,
  review,
  devCode,
}: AuthOptions) {
  if (production && devCode !== undefined)
    throw new Error("DEV_SIGN_IN_CODE is forbidden in production");
  if (!sendSignInCode)
    throw new Error("Configure a sign-in code sender before starting the API");
  const coolingDown = new Set<string>();
  const reviewEmail = review?.email.toLowerCase();
  return betterAuth({
    database,
    secret,
    baseURL,
    basePath: "/api/auth",
    rateLimit: { enabled: production },
    hooks: {
      before: createAuthMiddleware(async ({ path, body }) => {
        if (path !== "/email-otp/send-verification-otp") return;
        if (body?.type !== "sign-in" || typeof body.email !== "string")
          throw new APIError("BAD_REQUEST");
        // Limit before issuance so a throttled resend leaves the previous code usable.
        if (!production) return;
        const email = body.email.toLowerCase();
        if (coolingDown.has(email)) throw new APIError("TOO_MANY_REQUESTS");
        coolingDown.add(email);
        setTimeout(
          () => coolingDown.delete(email),
          SIGN_IN_RESEND_SECONDS * 1000,
        ).unref();
      }),
    },
    plugins: [
      expo(),
      emailOTP({
        storeOTP: "hashed",
        expiresIn: 300,
        allowedAttempts: 3,
        generateOTP({ email }) {
          if (devCode || !review) return devCode;
          if (email === reviewEmail) return review.code;
          // Reserve the review code even when a random draw would coincide.
          let code: string;
          do {
            code = String(randomInt(1_000_000)).padStart(6, "0");
          } while (code === review.code);
          return code;
        },
        async sendVerificationOTP({ email, otp, type }) {
          if (type === "sign-in" && email !== reviewEmail)
            await sendSignInCode({ email, code: otp });
        },
      }),
    ],
    trustedOrigins: production ? [APP_ORIGIN] : [APP_ORIGIN, "exp://"],
    // IP tracking stays on (no `advanced.ipAddress.disableIpTracking`): the
    // auth rate limiter keys on it (checked against 1.7.5, see ADR 0018).
    // Expired sessions carrying the IP are deleted after
    // `SESSION_RETENTION_DAYS` by `session-retention.ts`.
    // Railway's edge sets the client IP in `X-Real-IP`; the default
    // `x-forwarded-for` would leave every client in one rate-limit bucket.
    advanced: { ipAddress: { ipAddressHeaders: ["x-real-ip"] } },
  });
}

/**
 * A trusted non-web origin receives the session cookie from the Expo plugin,
 * and Better Auth matches origins case-insensitively and expands wildcards —
 * so `exp://`, `EXP://`, `exp:` or `*` would each trust any Expo Go URL. A
 * production process therefore trusts exactly its own origin and the app
 * scheme, and refuses to start if any route (`BETTER_AUTH_TRUSTED_ORIGINS`, a
 * plugin) adds more.
 */
export async function assertProductionOrigins(auth: Auth): Promise<void> {
  const { trustedOrigins, options } = await auth.$context;
  const allowed = new Set([APP_ORIGIN]);
  if (typeof options.baseURL === "string") {
    allowed.add(new URL(options.baseURL).origin);
  }
  const unexpected = trustedOrigins.filter((o) => !allowed.has(o));
  if (unexpected.length > 0) {
    throw new Error(
      `Production trusts unexpected origins: ${unexpected.join(", ")}`,
    );
  }
}
