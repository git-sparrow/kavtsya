import type { Hono } from "hono";
import { expect } from "vitest";
import { DEVICE_ID_HEADER, cafeSchema } from "@kavtsya/shared";
import { type AppEnv, createApp } from "../../src/app";
import type { Auth } from "../../src/auth";
import { type Clock, systemClock } from "../../src/clock";
import type { Database } from "../../src/db";
import { createPlatformConfig } from "../../src/platform-config";
import type { PushProvider } from "../../src/push";
import type { RecordDeletion } from "../../src/deletion-journal";
import { outbox } from "./testDb";

/**
 * Driving the app over HTTP from a test (the request seam), kept apart from
 * `testDb.ts` which *provisions* the db/auth. These three helpers were copied
 * verbatim across every suite (#45); a change to the signup body or a new
 * `createApp` dep now lives in one place.
 */

/**
 * The QR-token secret most suites don't care about — any 32+ char string works
 * for routes that merely sign a token. `qr-token-route.test.ts` overrides it
 * when it needs to validate the token back.
 */
const DEFAULT_QR_TOKEN_SECRET = "test-qr-token-secret-at-least-32-chars";

/**
 * The push transport most suites don't care about: swallows sends (minting
 * ticket ids so the send path completes) and reports no receipts.
 * `campaigns.test.ts` injects a recording fake when it needs to observe.
 */
const swallowingPushProvider: PushProvider = {
  send: async (messages) =>
    messages.map((_, i) => ({ ticketId: `default-fake-${i}` })),
  fetchReceipts: async () => ({}),
};

export interface MakeAppOptions {
  db: Database;
  auth: Auth;
  /** Defaults to the real {@link systemClock}; `health.test.ts` freezes it. */
  clock?: Clock;
  /** Defaults to {@link DEFAULT_QR_TOKEN_SECRET}. */
  qrTokenSecret?: string;
  /** Defaults to {@link swallowingPushProvider}. */
  pushProvider?: PushProvider;
  /** Defaults to recording nothing. */
  recordDeletion?: RecordDeletion;
}

/**
 * Build the app with test defaults; override only the dep a suite cares about.
 *
 * Each app gets its OWN Platform-config reader (#54), so its read cache dies
 * with it — that is what isolates suites from each other's config tuning, with
 * no reset call for anyone to forget. A test that overrides a `platform_config`
 * row (via `withPlatformConfig`) must therefore build its app after the write.
 */
export function makeApp({
  db,
  auth,
  clock = systemClock,
  qrTokenSecret = DEFAULT_QR_TOKEN_SECRET,
  pushProvider = swallowingPushProvider,
  recordDeletion = async () => {},
}: MakeAppOptions): Hono<AppEnv> {
  return createApp({
    db,
    clock,
    auth,
    qrTokenSecret,
    pushProvider,
    recordDeletion,
    platformConfig: createPlatformConfig(db, clock),
  });
}

/** Fold a response's Set-Cookie headers into a Cookie request header value. */
export function cookieFrom(res: Response): string {
  return res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
}

export async function requestCode(app: Hono<AppEnv>, email: string) {
  const key = email.toLowerCase();
  outbox.delete(key);
  const res = await app.request("/api/auth/email-otp/send-verification-otp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, type: "sign-in" }),
  });
  expect(res.status).toBe(200);
  const code = outbox.get(key);
  if (!code) throw new Error("Expected a sign-in code");
  return code;
}

export async function signIn(
  app: Hono<AppEnv>,
  email: string,
): Promise<string> {
  const otp = await requestCode(app, email);
  const res = await app.request("/api/auth/sign-in/email-otp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, otp, name: "Test" }),
  });
  expect(res.status).toBe(200);
  return cookieFrom(res);
}

export const signUp = signIn;

/**
 * Sign out the way the app does (#330): the request names this device, so the
 * sign-out also releases its push token. Returns the response.
 */
export async function signOutOnDevice(
  app: Hono<AppEnv>,
  cookie: string,
  deviceId?: string,
): Promise<Response> {
  return await app.request("/api/auth/sign-out", {
    method: "POST",
    headers: { cookie, ...(deviceId ? { [DEVICE_ID_HEADER]: deviceId } : {}) },
  });
}

/**
 * Register a Café for the signed-in account and return its id. For suites that
 * need a Café as a fixture — `cafes.test.ts` tests the endpoint itself and
 * keeps its own raw-response variant.
 */
export async function registerCafe(
  app: Hono<AppEnv>,
  name: string,
  cookie: string,
): Promise<string> {
  const res = await app.request("/api/cafes", {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ name }),
  });
  expect(res.status).toBe(201);
  return cafeSchema.parse(await res.json()).id;
}
