import type { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { PERSON_NAME_MAX_LENGTH } from "@kavtsya/shared";
import { createAuth, type Auth } from "../src/auth";
import type { Database } from "../src/db";
import { loadEnv } from "../src/env";
import { defaultSendLimits } from "../src/sign-in-limits";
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
  ({ auth, pool } = setupTestAuth(defaultSendLimits));
});
afterAll(async () => {
  await pool?.end();
  await db?.end();
});
beforeEach(async () => {
  await db`truncate sign_in_attempts, "user", "session", "account", "verification" cascade`;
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
  expect(otp).toMatch(/^\d{8}$/);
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
  await ageSends();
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

test("a code request for an address over 254 characters is refused", async () => {
  const local = "a".repeat(64);
  const domain = `${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(57)}.test`;
  const address = `${local}@${domain}`;
  expect(address).toHaveLength(255);
  expect(
    (await post(sendPath, { email: address, type: "sign-in" })).status,
  ).toBe(400);
  expect(
    (await post(sendPath, { email: address.slice(1), type: "sign-in" })).status,
  ).toBe(200);
});

test("update-user stores a trimmed NFC name and enforces the name rule", async () => {
  const cookie = cookieFrom(await login(await code()));
  const rename = (name: string) =>
    post("/api/auth/update-user", { name }, auth, undefined, cookie);
  const decomposedLetter = "І\u0308";
  const nameAtLimit = decomposedLetter.repeat(PERSON_NAME_MAX_LENGTH);
  for (const name of [
    nameAtLimit + decomposedLetter,
    "Олена\nКоваль",
    "Z\u0300\u0301\u0302algo",
    "   ",
  ])
    expect((await rename(name)).status, JSON.stringify(name)).toBe(400);
  expect((await rename(`  ${nameAtLimit}  `)).status).toBe(200);
  expect(await db`select name from "user"`).toEqual([
    { name: "Ї".repeat(PERSON_NAME_MAX_LENGTH) },
  ]);
});

test("three wrong guesses exhaust the code", async () => {
  const otp = await code();
  for (let i = 0; i < 3; i++) {
    const res = await login(otp === "00000000" ? "11111111" : "00000000");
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
  const review = { email: "Review@example.com", code: "01234567" };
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
  expect((await send(review.email, instance)).status).toBe(429);
  expect(messages).toEqual([{ email, code: expect.stringMatching(/^\d{8}$/) }]);
  expect(
    (await post(loginPath, { email, otp: review.code }, instance)).status,
  ).toBe(400);
  expect(
    (await post(loginPath, { email: review.email, otp: review.code }, instance))
      .status,
  ).toBe(200);
});

function send(address = email, instance = auth, ip?: string) {
  return post(sendPath, { email: address, type: "sign-in" }, instance, ip);
}

function ageSends() {
  return db`update sign_in_attempts set attempted_at = attempted_at - interval '31 seconds' where kind = 'send'`;
}

test("a delivery failure returns an error and allows an immediate retry", async () => {
  const sendSignInCode = vi
    .fn(async () => {})
    .mockRejectedValueOnce(new Error("Email delivery failed"));
  const instance = createAuth({ ...options(), sendSignInCode });

  expect((await send(email, instance)).status).toBe(502);
  expect((await send(email, instance)).status).toBe(200);
  expect((await send(email, instance)).status).toBe(429);
  expect(sendSignInCode).toHaveBeenCalledTimes(2);
});

test("concurrent sends share a cooldown across auth instances, IPs and address case", async () => {
  const other = createAuth({ ...options(), sendSignInCode: async () => {} });
  const responses = await Promise.all([
    send(),
    send(email.toUpperCase(), other, "203.0.113.8"),
  ]);
  expect(responses.map((r) => r.status).sort()).toEqual([200, 429]);
  await ageSends();
  expect((await send()).status).toBe(200);
});

test("five sends per rolling hour, with the last code still usable", async () => {
  let otp = "";
  for (let i = 0; i < 5; i++) {
    otp = await code();
    await ageSends();
  }
  const blocked = await send(email.toUpperCase());
  expect(blocked.status).toBe(429);
  expect(await blocked.json()).toMatchObject({ code: "SIGN_IN_HOURLY_LIMIT" });
  expect((await login(otp)).status).toBe(200);
  await db`update sign_in_attempts set attempted_at = now() - interval '1 hour' where id = (select min(id) from sign_in_attempts)`;
  expect((await send()).status).toBe(200);
});

function wrongFor(otp: string) {
  return otp === "00000000" ? "11111111" : "00000000";
}
async function guessCount() {
  const rows = await db`select id from sign_in_attempts where kind = 'guess'`;
  return rows.length;
}
function addGuesses(count: number) {
  return db`insert into sign_in_attempts (email, kind)
    select ${email}, 'guess' from generate_series(1, ${count}::int)`;
}

test("fifteen wrong guesses lock both paths until the oldest is an hour old", async () => {
  for (let i = 0; i < 4; i++) {
    const wrong = wrongFor(await code());
    for (let j = 0; j < 3; j++) expect((await login(wrong)).status).toBe(400);
    await ageSends();
  }
  const otp = await code();
  await ageSends();
  for (let i = 0; i < 2; i++)
    expect((await login(wrongFor(otp))).status).toBe(400);
  await addGuesses(1);
  for (const response of [await send(), await login(otp)]) {
    expect(response.status).toBe(429);
    expect(await response.json()).toMatchObject({
      code: "SIGN_IN_ADDRESS_LOCKED",
    });
  }
  expect((await send("other@example.com")).status).toBe(200);
  await db`update sign_in_attempts set attempted_at = now() - interval '1 hour'
    where id = (select min(id) from sign_in_attempts where kind = 'guess')`;
  expect((await login(otp)).status).toBe(200);
});

test("only a wrong guess against a live code is charged", async () => {
  const guess = async (otp: string, status: number) =>
    expect((await login(otp)).status).toBe(status);
  await guess("00000000", 400);
  expect(await guessCount()).toBe(0);

  const used = await code();
  await guess(used.slice(0, 6), 400);
  expect(await guessCount()).toBe(0);
  await guess(used, 200);
  await guess(used, 400);
  expect(await guessCount()).toBe(0);

  await ageSends();
  const expired = await code();
  await db`update verification set "expiresAt" = now() - interval '1 second'`;
  await guess(wrongFor(expired), 400);
  expect(await guessCount()).toBe(0);

  await ageSends();
  const exhausted = await code();
  for (let i = 1; i <= 3; i++) {
    await guess(wrongFor(exhausted), 400);
    expect(await guessCount()).toBe(i);
  }
  await guess(exhausted, 403);
  await guess(exhausted, 400);
  expect(await guessCount()).toBe(3);
});

test("a flood of guesses with no live code leaves sign-in open", async () => {
  await Promise.all(Array.from({ length: 40 }, () => login("00000000")));
  expect(await guessCount()).toBe(0);
  expect((await login(await code())).status).toBe(200);
});

test("parallel guesses get three comparisons per code", async () => {
  const otp = await code();
  const wrong = wrongFor(otp);
  await Promise.all(Array.from({ length: 12 }, () => login(wrong)));
  expect(await guessCount()).toBeLessThanOrEqual(3);
  // A guess that loses the race for the code is not compared, so finish it off.
  for (let i = 0; i < 4; i++) await login(wrong);
  expect(await guessCount()).toBe(3);
  expect((await login(otp)).status).toBe(400);
});

test("parallel guesses across API instances share the address budget", async () => {
  const other = createAuth({ ...options(), sendSignInCode: async () => {} });
  const otp = await code();
  await addGuesses(14);
  const replies = await Promise.all(
    Array.from({ length: 8 }, (_, i) =>
      post(
        loginPath,
        { email: i % 2 ? email : email.toUpperCase(), otp: wrongFor(otp) },
        i % 2 ? auth : other,
        `203.0.113.${i}`,
      ),
    ),
  );
  expect(replies.filter((r) => r.status === 400)).toHaveLength(1);
  expect(replies.filter((r) => r.status === 429)).toHaveLength(7);
  expect(await guessCount()).toBe(15);
});

test("each production OTP path permits twenty requests per IP per minute", async () => {
  const instance = createAuth({ ...options(), sendSignInCode: async () => {} });
  for (let i = 0; i <= 20; i++) {
    const address = `guest${i}@example.com`;
    const ip = "203.0.113.42";
    expect((await send(address, instance, ip)).status).toBe(i < 20 ? 200 : 429);
    expect(
      (await post(loginPath, { email: address, otp: "wrong" }, instance, ip))
        .status,
    ).toBe(i < 20 ? 400 : 429);
  }
});

test("production needs a sender and rejects the development override", () => {
  expect(() => createAuth({ ...options(), sendSignInCode: undefined })).toThrow(
    /RESEND_API_KEY/,
  );
  expect(() =>
    createAuth({
      ...options(),
      devCode: "12345678",
      sendSignInCode: async () => {},
    }),
  ).toThrow(/DEV_SIGN_IN_CODE/);
});

const env = {
  DELETIONS_R2_ENDPOINT_URL: `https://${"a".repeat(32)}.eu.r2.cloudflarestorage.com`,
  DELETIONS_R2_BUCKET: "deletions-test",
  DELETIONS_R2_ACCESS_KEY_ID: "access-key",
  DELETIONS_R2_SECRET_ACCESS_KEY: "secret-key",
  DATABASE_URL: "postgres://localhost/test",
  BETTER_AUTH_SECRET: "a".repeat(32),
  QR_TOKEN_SECRET: "b".repeat(32),
};
test.each([
  { REVIEW_SIGN_IN_EMAIL: email },
  { REVIEW_SIGN_IN_CODE: "12345678" },
  { REVIEW_SIGN_IN_EMAIL: email, REVIEW_SIGN_IN_CODE: "1234567a" },
  { REVIEW_SIGN_IN_EMAIL: email, REVIEW_SIGN_IN_CODE: "123456" },
  { DEV_SIGN_IN_CODE: "1234567" },
  { NODE_ENV: "production", DEV_SIGN_IN_CODE: "12345678" },
])("refuses invalid code configuration %#", (config) => {
  expect(() => loadEnv({ ...env, ...config })).toThrow(/Invalid environment/);
});

test.each([
  { RESEND_API_KEY: "resend-test-key" },
  { SIGN_IN_EMAIL_FROM: "Кавця <login@example.com>" },
])("refuses incomplete sender configuration %#", (config) => {
  expect(() => loadEnv({ ...env, ...config })).toThrow(
    /Set RESEND_API_KEY and SIGN_IN_EMAIL_FROM together/,
  );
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
    devCode: "01234567",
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
      (await post(loginPath, { email: address, otp: "01234567" }, instance))
        .status,
    ).toBe(200);
  }
  expect((await send(email, instance)).status).toBe(429);
  expect(messages).toEqual(["01234567", "01234567"]);
});

test("the send endpoint rejects other OTP purposes", async () => {
  expect(
    (await post(sendPath, { email, type: "forget-password" })).status,
  ).toBe(400);
  expect(await db`select id from verification`).toHaveLength(0);
});

test.each(["hash", ""])(
  "the database refuses a password (%j)",
  async (value) => {
    await login(await code());
    await expect(
      db`
      insert into "account" ("id", "accountId", "providerId", "userId", "password", "createdAt", "updatedAt")
      select 'a1', "id", 'credential', "id", ${value}, now(), now() from "user"
    `,
    ).rejects.toMatchObject({
      code: "23514",
      constraint_name: "account_password_is_null",
    });
  },
);

test("the password reset callback is absent", async () => {
  expect(
    (await makeApp({ db, auth }).request("/api/auth/reset-password/token"))
      .status,
  ).toBe(404);
});

const appleEnv = {
  APPLE_TEAM_ID: "team",
  APPLE_KEY_ID: "key",
  APPLE_PRIVATE_KEY: "line1\\nline2",
};
const googleEnv = { GOOGLE_WEB_CLIENT_ID: "web", GOOGLE_IOS_CLIENT_ID: "ios" };

test.each([
  { APPLE_TEAM_ID: "team" },
  { APPLE_KEY_ID: "key" },
  { APPLE_PRIVATE_KEY: "pem" },
  { APPLE_TEAM_ID: "team", APPLE_KEY_ID: "key" },
  { APPLE_TEAM_ID: "team", APPLE_PRIVATE_KEY: "pem" },
  { APPLE_KEY_ID: "key", APPLE_PRIVATE_KEY: "pem" },
  { GOOGLE_WEB_CLIENT_ID: "web" },
  { GOOGLE_IOS_CLIENT_ID: "ios" },
])("rejects partial social credentials %j", (partial) => {
  for (const NODE_ENV of ["development", "test", "production"]) {
    expect(() => loadEnv({ ...env, NODE_ENV, ...partial })).toThrow(/together/);
  }
});

test("only production requires Apple alongside Google and accepts escaped PEM lines", () => {
  expect(loadEnv({ ...env, ...googleEnv })).toMatchObject({
    google: { webClientId: "web", iosClientId: "ios" },
  });
  expect(() =>
    loadEnv({ ...env, ...googleEnv, NODE_ENV: "production" }),
  ).toThrow(/requires Apple/);
  expect(
    loadEnv({ ...env, ...appleEnv, ...googleEnv, NODE_ENV: "production" }).apple
      ?.privateKey,
  ).toBe("line1\nline2");
});

test("production limits social sign-in to twenty requests per IP per minute", async () => {
  const instance = createAuth({ ...options(), sendSignInCode: async () => {} });
  for (let i = 0; i <= 20; i++) {
    const response = await post(
      "/api/auth/sign-in/social",
      { provider: "google", idToken: { token: "invalid" } },
      instance,
      "203.0.113.43",
    );
    expect(response.status).toBe(i < 20 ? 404 : 429);
  }
});
