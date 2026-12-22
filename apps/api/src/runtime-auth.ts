import type { Pool } from "pg";
import { createAppleClient } from "./apple";
import { createAuth } from "./auth";
import { systemClock } from "./clock";
import type { Env } from "./env";
import { createResendSender } from "./resend-sender";

export async function createRuntimeAuth(env: Env, authPool: Pool) {
  return createAuth({
    database: authPool,
    apple: env.apple
      ? await createAppleClient({ ...env.apple, fetch, clock: systemClock })
      : undefined,
    google: env.google,
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    sendSignInCode:
      env.RESEND_API_KEY && env.SIGN_IN_EMAIL_FROM
        ? createResendSender({
            apiKey: env.RESEND_API_KEY,
            from: env.SIGN_IN_EMAIL_FROM,
            fetch,
          })
        : env.NODE_ENV === "production"
          ? undefined
          : async ({ email, code }) => {
              console.log(`Sign-in code for ${email}: ${code}`);
            },
    ...(env.DEV_SIGN_IN_CODE && { devCode: env.DEV_SIGN_IN_CODE }),
    ...(env.REVIEW_SIGN_IN_EMAIL &&
      env.REVIEW_SIGN_IN_CODE && {
        review: {
          email: env.REVIEW_SIGN_IN_EMAIL,
          code: env.REVIEW_SIGN_IN_CODE,
        },
      }),
    production: env.NODE_ENV === "production",
  });
}
