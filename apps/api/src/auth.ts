import { randomInt } from "node:crypto";
import { expo } from "@better-auth/expo";
import {
  APPLE_AUTHORIZATION_CODE_HEADER,
  CONFIRM_NEW_ACCOUNT_HEADER,
  HIDDEN_EMAIL_NEW_ACCOUNT,
} from "@kavtsya/shared";
import { betterAuth, type AuthContext } from "better-auth";
import { APIError, createAuthMiddleware, isAPIError } from "better-auth/api";
import { decryptOAuthToken, setTokenUtil } from "better-auth/oauth2";
import { emailOTP } from "better-auth/plugins";
import { decodeJwt } from "jose";
import type { Pool } from "pg";
import { z } from "zod";
import { APPLE_BUNDLE_ID, type createAppleClient } from "./apple";
import { defaultSendLimits, reserveAttempt } from "./sign-in-limits";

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
  apple?: ReturnType<typeof createAppleClient>;
  googleClientIds?: [string, string];
  sendSignInCode: SignInCodeSender | undefined;
  review?: { email: string; code: string };
  devCode?: string;
  sendLimits?: typeof defaultSendLimits;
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
  sendLimits,
  apple,
  googleClientIds,
}: AuthOptions) {
  if (production && devCode !== undefined)
    throw new Error("DEV_SIGN_IN_CODE is forbidden in production");
  if (!sendSignInCode)
    throw new Error(
      "Configure a sign-in code sender with RESEND_API_KEY and SIGN_IN_EMAIL_FROM",
    );
  const send = "/email-otp/send-verification-otp";
  const verify = "/sign-in/email-otp";
  const reviewEmail = review?.email.toLowerCase();
  const social = "/sign-in/social";
  const auth = betterAuth({
    socialProviders: {
      ...(apple && {
        apple: {
          clientId: APPLE_BUNDLE_ID,
          // Expo Go's audience is unverified. Never accept it in production.
          audience: production
            ? [APPLE_BUNDLE_ID]
            : [APPLE_BUNDLE_ID, "host.exp.Exponent"],
        },
      }),
      ...(googleClientIds && {
        google: {
          clientId: googleClientIds,
          mapProfileToUser(profile) {
            return {
              emailVerified:
                profile.email_verified === true &&
                (/@(gmail|googlemail)[.]com$/i.test(profile.email) ||
                  !!profile.hd),
            };
          },
        },
      }),
    },
    account: { encryptOAuthTokens: true },
    databaseHooks: {
      session: {
        create: {
          async after(session, ctx) {
            if (ctx?.path !== social) return;
            // Better Auth 1.7.29 removes identities before sessions on OTP
            // promotion. Recheck after insertion in case we missed that sweep.
            const { sub } = decodeJwt(ctx.body.idToken.token);
            const removed = await database.query(
              `delete from "session" where id = $1 and not exists (
                 select 1 from "account"
                 where "userId" = $2 and "providerId" = $3 and "accountId" = $4
               )`,
              [session.id, session.userId, ctx.body.provider, sub],
            );
            if (removed.rowCount)
              throw new APIError("UNAUTHORIZED", { code: "OAUTH_LINK_ERROR" });
          },
        },
      },
      user: {
        create: {
          async before(user, ctx) {
            if (
              ctx?.path === social &&
              ctx.body?.provider === "apple" &&
              user.email.toLowerCase().endsWith("@privaterelay.appleid.com") &&
              ctx.headers?.get(CONFIRM_NEW_ACCOUNT_HEADER) !== "true"
            ) {
              throw new APIError("CONFLICT", {
                code: HIDDEN_EMAIL_NEW_ACCOUNT,
                message: "Confirm a new account with a hidden email",
              });
            }
          },
        },
      },
    },
    database,
    secret,
    baseURL,
    basePath: "/api/auth",
    rateLimit: {
      enabled: production,
      customRules: {
        [social]: { window: 60, max: 20 },
        [send]: { window: 60, max: 20 },
        [verify]: { window: 60, max: 20 },
      },
    },
    hooks: {
      before: createAuthMiddleware(async ({ path, body }) => {
        if (
          path === social &&
          (!body?.idToken ||
            body.idToken.accessToken !== undefined ||
            body.idToken.refreshToken !== undefined)
        )
          throw new APIError("BAD_REQUEST");
        if (path !== send && path !== verify) return;
        if (path === send && body?.type !== "sign-in")
          throw new APIError("BAD_REQUEST");
        const email = z.email().max(254).safeParse(body?.email);
        if (!email.success) throw new APIError("BAD_REQUEST");
        const attemptId = await reserveAttempt(
          database,
          email.data.toLowerCase(),
          path === send ? "send" : "guess",
          sendLimits,
        );
        return { context: { attemptId } };
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (
          ctx.path === social &&
          apple &&
          ctx.body?.provider === "apple" &&
          ctx.context.newSession
        ) {
          const code = ctx.headers?.get(APPLE_AUTHORIZATION_CODE_HEADER);
          if (!code) return;
          try {
            const { sub } = decodeJwt(ctx.body.idToken.token);
            if (!sub) throw new Error("Missing Apple subject");
            const token = await apple.exchange(code, sub);
            const stored = await database.query(
              `update "account" set "refreshToken" = $1
               where "providerId" = 'apple' and "accountId" = $2 and "userId" = $3`,
              [
                await setTokenUtil(token, ctx.context),
                sub,
                ctx.context.newSession.user.id,
              ],
            );
            // Deletion may have committed while Apple was exchanging the code.
            if (stored.rowCount === 0) await apple.revoke(token);
          } catch {
            console.error(
              "Apple sign-in token exchange, storage or revocation failed",
            );
          }
          return;
        }
        if (!("attemptId" in ctx)) return;
        const deliveryFailed =
          ctx.path === send && "signInDeliveryFailed" in ctx.context;
        if (!deliveryFailed && ctx.path !== verify) return;
        const result = ctx.context.returned;
        if (
          isAPIError(result) &&
          (result.body?.code === "INVALID_OTP" ||
            result.body?.code === "TOO_MANY_ATTEMPTS")
        )
          return;
        await database.query("delete from sign_in_attempts where id = $1", [
          ctx.attemptId,
        ]);
        if (deliveryFailed) throw new APIError("BAD_GATEWAY");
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
        async sendVerificationOTP({ email, otp, type }, ctx) {
          if (type !== "sign-in" || email === reviewEmail) return;
          try {
            await sendSignInCode({ email, code: otp });
          } catch (error) {
            // Better Auth 1.7.29 logs and swallows sender rejections. Pass the
            // failure to the after hook on this request's context.
            if (ctx) Object.assign(ctx.context, { signInDeliveryFailed: true });
            throw error;
          }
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
  return Object.assign(auth, {
    async revokeAppleToken(encrypted: string) {
      if (!apple) throw new Error("Apple sign-in disabled");
      await apple.revoke(
        await decryptOAuthToken(
          encrypted,
          (await auth.$context) as unknown as AuthContext,
        ),
      );
    },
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
