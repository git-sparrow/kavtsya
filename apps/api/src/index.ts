import { serve } from "@hono/node-server";
import { Pool } from "pg";
import { createAppleClient } from "./apple";
import { createApp } from "./app";
import { assertProductionOrigins, createAuth } from "./auth";
import { systemClock } from "./clock";
import { createDb } from "./db";
import { loadDotEnv, loadEnv } from "./env";
import { createPlatformConfig } from "./platform-config";
import { createPushProvider } from "./push";
import { createResendSender } from "./resend-sender";

loadDotEnv();
const env = loadEnv();
const db = createDb(env.DATABASE_URL);
// Better Auth needs its own pg Pool against the same database (no postgres.js
// adapter); the rest of the app keeps using `db` (postgres.js).
const authPool = new Pool({ connectionString: env.DATABASE_URL });
const auth = createAuth({
  database: authPool,
  ...(env.APPLE_TEAM_ID &&
    env.APPLE_KEY_ID &&
    env.APPLE_PRIVATE_KEY && {
      apple: createAppleClient({
        teamId: env.APPLE_TEAM_ID,
        keyId: env.APPLE_KEY_ID,
        privateKey: env.APPLE_PRIVATE_KEY,
        fetch,
        clock: systemClock,
      }),
    }),
  ...(env.GOOGLE_WEB_CLIENT_ID &&
    env.GOOGLE_IOS_CLIENT_ID && {
      googleClientIds: [env.GOOGLE_WEB_CLIENT_ID, env.GOOGLE_IOS_CLIENT_ID],
    }),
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
if (env.NODE_ENV === "production") await assertProductionOrigins(auth);
const app = createApp({
  db,
  clock: systemClock,
  auth,
  qrTokenSecret: env.QR_TOKEN_SECRET,
  // Expo push (#24) — no required env: unauthenticated sends unless the
  // account enables enhanced security (then EXPO_ACCESS_TOKEN applies).
  pushProvider: createPushProvider(),
  // One config reader for the process — its cache lives as long as the app.
  platformConfig: createPlatformConfig(db, systemClock),
});

serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  console.log(`Kavtsya API listening on http://localhost:${info.port}`);
});
