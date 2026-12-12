import type { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { createAuth, type Auth } from "../src/auth";
import type { Database } from "../src/db";
import { loadEnv } from "../src/env";
import { cookieFrom, makeApp, requestCode } from "./helpers/app";
import { setupTestAuth, setupTestDb } from "./helpers/testDb";

let db: Database;
let auth: Auth;
let pool: Pool;
const email = "customer@example.com";
const sendPath = "/api/auth/email-otp/send-verification-otp";
const loginPath = "/api/auth/sign-in/email-otp";

beforeAll(async () => {
  db = await setupTestDb();
  ({ auth, pool } = setupTestAuth());
});
afterAll(async () => {
  await pool?.end();
  await db?.end();
});
beforeEach(async () => {
  await db`truncate "user", "session", "account", "verification" cascade`;
});

function post(
  path: string,
  body: unknown,
  instance = auth,
  ip = "203.0.113.7",
  cookie = "",
) {
  return makeApp({ db, auth: instance }).request(path, {
    method: "POST",
    headers: { "content-type": "application/json", "x-real-ip": ip, cookie },
    body: JSON.stringify(body),
  });
}
function login(otp: string) {
  return post(loginPath, { email, otp });
}
function code() {
  return requestCode(makeApp({ db, auth }), email);
}

test("first sign-in creates a verified account, update-user names it, and a fresh code returns to it", async () => {
  const otp = await code();
  expect(otp).toMatch(/^\d{6}$/);
  expect(await db`select id from "user"`).toHaveLength(0);
  const [stored] = await db`select value from verification`;
  expect(stored!.value.split(":")[0]).not.toBe(otp);
  const first = await login(otp);
  expect(first.status).toBe(200);
  const { user } = (await first.json()) as { user: { id: string } };
  expect(user).toMatchObject({ email, name: "", emailVerified: true });
  expect(await db`select "ipAddress" from "session"`).toEqual([
    { ipAddress: "203.0.113.7" },
  ]);
  expect((await login(otp)).status).toBe(400);
  expect(
    (
      await post(
        "/api/auth/update-user",
        { name: "Олена" },
        auth,
        undefined,
        cookieFrom(first),
      )
    ).status,
  ).toBe(200);
  const second = await login(await code());
  expect(second.status).toBe(200);
  expect(await second.json()).toMatchObject({
    user: { id: user.id, name: "Олена" },
  });
  const me = await makeApp({ db, auth }).request("/api/me", {
    headers: { cookie: cookieFrom(second) },
  });
  expect(await me.json()).toMatchObject({ email, name: "Олена" });
  expect(await db`select id from "user"`).toHaveLength(1);
});

test("three wrong guesses exhaust the code", async () => {
  const otp = await code();
  for (let i = 0; i < 3; i++) {
    const res = await login(otp === "000000" ? "111111" : "000000");
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: "INVALID_OTP" });
  }
  const res = await login(otp);
  expect(res.status).toBe(403);
  expect(await res.json()).toMatchObject({ code: "TOO_MANY_ATTEMPTS" });
  expect(await db`select id from "session"`).toHaveLength(0);
});

test("a code expires after five minutes", async () => {
  const otp = await code();
  const [row] =
    await db`select extract(epoch from "expiresAt" - "createdAt")::int as seconds from verification`;
  expect(row!.seconds).toBe(300);
  await db`update verification set "expiresAt"=now()-interval '1 second'`;
  expect((await login(otp)).status).toBe(400);
  expect(await db`select id from "session"`).toHaveLength(0);
});

function options() {
  return {
    database: pool,
    secret: "test-secret-at-least-32-characters-long",
    baseURL: "http://localhost:3000",
    production: true,
  };
}

test("only the review address gets the fixed code and skips delivery", async () => {
  const messages: { email: string; code: string }[] = [];
  const review = { email: "Review@example.com", code: "012345" };
  const instance = createAuth({
    ...options(),
    production: false,
    review,
    sendSignInCode: async (message) => {
      messages.push(message);
    },
  });
  for (const address of [review.email, email]) {
    expect(
      (await post(sendPath, { email: address, type: "sign-in" }, instance))
        .status,
    ).toBe(200);
  }
  expect(messages).toEqual([{ email, code: expect.stringMatching(/^\d{6}$/) }]);
  expect(
    (await post(loginPath, { email, otp: review.code }, instance)).status,
  ).toBe(400);
  expect(
    (await post(loginPath, { email: review.email, otp: review.code }, instance))
      .status,
  ).toBe(200);
});

test("production throttles by normalized address across IPs and by IP across addresses", async () => {
  const instance = createAuth({ ...options(), sendSignInCode: async () => {} });
  const send = (address: string, ip?: string) =>
    post(sendPath, { email: address, type: "sign-in" }, instance, ip);
  expect((await send(email)).status).toBe(200);
  expect((await send(email.toUpperCase(), "203.0.113.8")).status).toBe(429);
  expect((await send("two@example.com")).status).toBe(200);
  expect((await send("three@example.com")).status).toBe(200);
  expect((await send("four@example.com")).status).toBe(429);
});

test("production needs a sender and rejects the development override", () => {
  expect(() => createAuth({ ...options(), sendSignInCode: undefined })).toThrow(
    /sender/,
  );
  expect(() =>
    createAuth({
      ...options(),
      devCode: "123456",
      sendSignInCode: async () => {},
    }),
  ).toThrow(/DEV_SIGN_IN_CODE/);
});

const env = {
  DATABASE_URL: "postgres://localhost/test",
  BETTER_AUTH_SECRET: "a".repeat(32),
  QR_TOKEN_SECRET: "b".repeat(32),
};
test.each([
  { REVIEW_SIGN_IN_EMAIL: email },
  { REVIEW_SIGN_IN_CODE: "123456" },
  { REVIEW_SIGN_IN_EMAIL: email, REVIEW_SIGN_IN_CODE: "12345a" },
  { DEV_SIGN_IN_CODE: "12345" },
  { NODE_ENV: "production", DEV_SIGN_IN_CODE: "123456" },
])("refuses invalid code configuration %#", (config) => {
  expect(() => loadEnv({ ...env, ...config })).toThrow(/Invalid environment/);
});

test.each([
  "sign-up/email",
  "sign-in/email",
  "request-password-reset",
  "reset-password",
  "change-password",
  "verify-password",
  "set-password",
  "email-otp/request-password-reset",
  "email-otp/reset-password",
  "forget-password/email-otp",
])("password endpoint %s is absent", async (path) => {
  expect((await post("/api/auth/" + path, {})).status).toBe(404);
});

test("the development override preserves leading zeroes and covers every address", async () => {
  const messages: string[] = [];
  const instance = createAuth({
    ...options(),
    production: false,
    devCode: "012345",
    sendSignInCode: async ({ code }) => {
      messages.push(code);
    },
  });
  for (const address of [email, "other@example.com"]) {
    expect(
      (await post(sendPath, { email: address, type: "sign-in" }, instance))
        .status,
    ).toBe(200);
    expect(
      (await post(loginPath, { email: address, otp: "012345" }, instance))
        .status,
    ).toBe(200);
  }
  expect(messages).toEqual(["012345", "012345"]);
});

test("the send endpoint rejects other OTP purposes", async () => {
  expect(
    (await post(sendPath, { email, type: "forget-password" })).status,
  ).toBe(400);
  expect(await db`select id from verification`).toHaveLength(0);
});

test("the password reset callback is absent", async () => {
  expect(
    (await makeApp({ db, auth }).request("/api/auth/reset-password/token"))
      .status,
  ).toBe(404);
});
