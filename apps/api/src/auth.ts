import { randomInt } from "node:crypto";
import { expo } from "@better-auth/expo";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware, isAPIError } from "better-auth/api";
import { emailOTP } from "better-auth/plugins";
import type { Pool } from "pg";
import {
  EMAIL_MAX_LENGTH,
  personNameSchema,
  SIGN_IN_CODE_LENGTH,
  signInCodeSchema,
} from "@kavtsya/shared";
import { z } from "zod";
import { APPLE_BUNDLE_ID, type AppleClient } from "./apple";
import { socialSignIn, socialPath } from "./social-sign-in";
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
  apple?: AppleClient;
  google?: { webClientId: string; iosClientId: string };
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
  google,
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
  return betterAuth({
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
      ...(google && {
        google: {
          clientId: [google.webClientId, google.iosClientId],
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
      user: {
        // A provider's name that breaks the rule is dropped, and the app asks for one.
        create: {
          async before(user) {
            const name = personNameSchema.safeParse(user.name);
            return { data: { ...user, name: name.success ? name.data : "" } };
          },
        },
        update: {
          async before(user) {
            if (user.name === undefined) return;
            const name = personNameSchema.safeParse(user.name);
            if (!name.success) throw new APIError("BAD_REQUEST");
            return { data: { ...user, name: name.data } };
          },
        },
      },
      verification: {
        delete: {
          // Better Auth 1.7.29 answers INVALID_OTP to a wrong guess, a missing
          // code and a lost race alike. Only the request that takes a live code
          // out to compare it gets here before its expiry.
          async after({ expiresAt }, ctx) {
            if (ctx?.path === verify && expiresAt >= new Date())
              Object.assign(ctx.context, { guessedLiveCode: true });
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
        [socialPath]: { window: 60, max: 20 },
        [send]: { window: 60, max: 20 },
        [verify]: { window: 60, max: 20 },
      },
    },
    hooks: {
      before: createAuthMiddleware(async ({ path, body }) => {
        if (path !== send && path !== verify) return;
        if (path === send && body?.type !== "sign-in")
          throw new APIError("BAD_REQUEST");
        const email = z.email().max(EMAIL_MAX_LENGTH).safeParse(body?.email);
        if (!email.success) throw new APIError("BAD_REQUEST");
        if (path === verify && !signInCodeSchema.safeParse(body?.otp).success)
          throw new APIError("BAD_REQUEST", { code: "INVALID_OTP" });
        const attemptId = await reserveAttempt(
          database,
          email.data.toLowerCase(),
          path === send ? "send" : "guess",
          sendLimits,
        );
        return { context: { attemptId } };
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (!("attemptId" in ctx)) return;
        const deliveryFailed =
          ctx.path === send && "signInDeliveryFailed" in ctx.context;
        if (!deliveryFailed && ctx.path !== verify) return;
        const result = ctx.context.returned;
        if (
          "guessedLiveCode" in ctx.context &&
          isAPIError(result) &&
          result.body?.code === "INVALID_OTP"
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
        otpLength: SIGN_IN_CODE_LENGTH,
        expiresIn: 300,
        allowedAttempts: 3,
        generateOTP({ email }) {
          if (devCode || !review) return devCode;
          if (email === reviewEmail) return review.code;
          // Reserve the review code even when a random draw would coincide.
          let code: string;
          do {
            code = String(randomInt(10 ** SIGN_IN_CODE_LENGTH)).padStart(
              SIGN_IN_CODE_LENGTH,
              "0",
            );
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
      socialSignIn(database, apple),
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
