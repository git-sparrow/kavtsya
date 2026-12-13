import { readFileSync } from "node:fs";
import {
  APPLE_AUTHORIZATION_CODE_HEADER,
  CONFIRM_NEW_ACCOUNT_HEADER,
  HIDDEN_EMAIL_NEW_ACCOUNT,
  signInProvidersSchema,
} from "@kavtsya/shared";
import {
  exportJWK,
  exportPKCS8,
  generateKeyPair,
  jwtVerify,
  SignJWT,
  type JWTPayload,
} from "jose";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { APPLE_BUNDLE_ID, createAppleClient } from "../src/apple";
import { createAuth, type Auth } from "../src/auth";
import { fixedClock } from "../src/clock";
import type { Database } from "../src/db";
import { cookieFrom, makeApp, registerCafe, signIn } from "./helpers/app";
import { outbox, setupTestDb, TEST_DATABASE_URL } from "./helpers/testDb";

const issuer = "https://appleid.apple.com";
const email = "customer@example.com";
const relay = "hidden@privaterelay.appleid.com";
const codeHeader = { [APPLE_AUTHORIZATION_CODE_HEADER]: "native-code" };
const signing = await generateKeyPair("RS256");
const client = await generateKeyPair("ES256", { extractable: true });
const now = new Date("2026-12-13T00:00:00Z");
const appleFetch = vi.fn<typeof fetch>();
const apple = createAppleClient({
  teamId: "team",
  keyId: "key",
  privateKey: await exportPKCS8(client.privateKey),
  clock: fixedClock(now),
  fetch: appleFetch,
});
const pool = new Pool({ connectionString: TEST_DATABASE_URL });
let db: Database;
let auth: Auth;
const googleClientIds: [string, string] = ["web", "ios"];
function instance(
  providers: { apple?: typeof apple; googleClientIds?: [string, string] },
  production = false,
) {
  return createAuth({
    ...providers,
    database: pool,
    production,
    secret: "test-secret-at-least-32-characters-long",
    baseURL: "http://localhost:3000",
    sendSignInCode: async ({ email, code }) => {
      outbox.set(email, code);
    },
  });
}

beforeAll(async () => {
  db = await setupTestDb();
  const key = await exportJWK(signing.publicKey);
  vi.stubGlobal("fetch", async (input: Parameters<typeof fetch>[0]) => {
    const url = input instanceof Request ? input.url : String(input);
    if (
      ![
        issuer + "/auth/keys",
        "https://www.googleapis.com/oauth2/v3/certs",
      ].includes(url)
    )
      throw new Error("Unexpected fetch");
    return Response.json({ keys: [{ ...key, kid: "test", alg: "RS256" }] });
  });
  auth = instance({ apple, googleClientIds });
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await pool.end();
  await db?.end();
});
beforeEach(async () => {
  appleFetch.mockReset();
  await db`truncate sign_in_attempts, "user", "session", "account", "verification" cascade`;
});

function sign(provider: "apple" | "google", claims: JWTPayload = {}) {
  return new SignJWT({
    sub: "subject",
    email,
    email_verified: provider === "apple" ? "true" : true,
    nonce: "expected",
    iss: provider === "apple" ? issuer : "https://accounts.google.com",
    aud: provider === "apple" ? APPLE_BUNDLE_ID : "web",
    exp: Math.floor(Date.now() / 1000) + 300,
    ...claims,
  })
    .setIssuedAt()
    .setProtectedHeader({ alg: "RS256", kid: "test" })
    .sign(signing.privateKey);
}

function post(
  body: unknown,
  headers: Record<string, string> = {},
  target = auth,
) {
  return makeApp({ db, auth: target }).request("/api/auth/sign-in/social", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

async function login(
  provider: "apple" | "google",
  claims: JWTPayload = {},
  headers: Record<string, string> = {},
  target = auth,
) {
  return post(
    {
      provider,
      idToken: { token: await sign(provider, claims), nonce: "expected" },
    },
    headers,
    target,
  );
}

test("Apple stores the native name and returns by subject even after an email change", async () => {
  const config = JSON.parse(
    readFileSync(new URL("../../mobile/app.json", import.meta.url), "utf8"),
  );
  expect(APPLE_BUNDLE_ID).toBe(config.expo.ios.bundleIdentifier);
  const first = await post({
    provider: "apple",
    idToken: {
      token: await sign("apple"),
      user: { name: { firstName: "Олена", lastName: "Коваль" } },
    },
  });
  expect(first.status).toBe(200);
  const [user] = await db`select id,name from "user"`;
  expect(user!.name).toBe("Олена Коваль");
  expect(await (await login("apple", { email: relay })).json()).toMatchObject({
    user: { id: user!.id },
  });
  expect(await db`select id from "user"`).toHaveLength(1);
});

test("Apple links to the email-code Customer and keeps the Purchase", async () => {
  const app = makeApp({ db, auth });
  await signIn(app, email);
  const [customer] = await db<{ id: string }[]>`select id from "user"`;
  const cafe = await registerCafe(
    app,
    "Кава",
    await signIn(app, "owner@example.com"),
  );
  const id = customer!.id;
  await db`insert into cafe_memberships (cafe_id, customer_user_id) values (${cafe},${id})`;
  await db`insert into purchases (cafe_id,customer_user_id,qr_jti,entry_source) values (${cafe},${id},${crypto.randomUUID()},'qr')`;
  expect(await (await login("apple")).json()).toMatchObject({ user: { id } });
  expect(
    await db`select customer_user_id from purchases where cafe_id=${cafe}`,
  ).toEqual([{ customer_user_id: id }]);
});

test("only a new relay account needs confirmation, before consuming the code", async () => {
  const refused = await login("apple", { email: relay }, codeHeader);
  expect(refused.status).toBe(409);
  expect(await refused.json()).toMatchObject({
    code: HIDDEN_EMAIL_NEW_ACCOUNT,
  });
  expect(await db`select id from "user"`).toHaveLength(0);
  expect(appleFetch).not.toHaveBeenCalled();
  expect(
    (
      await login(
        "apple",
        { email: relay },
        { [CONFIRM_NEW_ACCOUNT_HEADER]: "true" },
      )
    ).status,
  ).toBe(200);
  expect((await login("apple", { email: relay })).status).toBe(200);
  expect(await db`select id from "user"`).toHaveLength(1);
});

test.each([
  { aud: "other" },
  { iss: "https://other.example" },
  { exp: 1 },
  { nonce: "wrong" },
])("Apple rejects invalid claims %j", async (claims) => {
  expect((await login("apple", claims, codeHeader)).status).toBe(401);
  expect(await db`select id from "session"`).toHaveLength(0);
  expect(appleFetch).not.toHaveBeenCalled();
});

test("Expo Go audience is development only", async () => {
  const claims = { aud: "host.exp.Exponent" };
  expect(
    (await login("apple", claims, {}, instance({ apple }, true))).status,
  ).toBe(401);
  expect((await login("apple", claims)).status).toBe(200);
});

test.each([
  { email: "a@gmail.com" },
  { email: "a@googlemail.com", aud: "ios" },
  { email, hd: "example.com" },
])("Google links authoritative address %j", async (claims) => {
  await signIn(makeApp({ db, auth }), claims.email);
  const [user] = await db`select id from "user"`;
  expect(await (await login("google", claims)).json()).toMatchObject({
    user: { id: user!.id },
  });
});

test("Google cannot link an external mailbox but can create an unverified account", async () => {
  await signIn(makeApp({ db, auth }), email);
  const refused = await login("google");
  expect(refused.status).toBe(401);
  expect(await refused.json()).toMatchObject({ code: "OAUTH_LINK_ERROR" });
  expect(
    await (await login("google", { email: "new@example.com" })).json(),
  ).toMatchObject({ user: { emailVerified: false } });
});

test("mailbox proof takes over an unverified Google account and revokes prior access", async () => {
  const app = makeApp({ db, auth });
  const victim = "victim@example.com";
  const google = await login("google", { email: victim });
  expect(google.status).toBe(200);
  const oldCookie = cookieFrom(google);
  const [user] = await db<{ id: string }[]>`select id from "user"`;
  expect(await google.json()).toMatchObject({
    user: { id: user!.id, emailVerified: false },
  });
  const me = (cookie: string) =>
    app.request("/api/me", { headers: { cookie } });
  expect((await me(oldCookie)).status).toBe(200);

  const owner = await signIn(app, victim);
  expect(await (await me(owner)).json()).toMatchObject({ id: user!.id });
  expect(await db`select "emailVerified" from "user"`).toEqual([
    { emailVerified: true },
  ]);
  expect(await db`select id from account`).toHaveLength(0);
  expect(await db`select id from session`).toHaveLength(1);
  expect((await me(oldCookie)).status).toBe(401);
  const refused = await login("google", { email: victim });
  expect(refused.status).toBe(401);
  expect(await refused.json()).toMatchObject({ code: "OAUTH_LINK_ERROR" });
});

test("Google cannot finish creating a session after mailbox proof removes its identity", async () => {
  const target = instance({ googleClientIds });
  expect((await login("google")).status).toBe(200);
  const { internalAdapter } = await target.$context;
  const createSession = internalAdapter.createSession;
  vi.spyOn(internalAdapter, "createSession").mockImplementationOnce(
    async (...args) => {
      await signIn(makeApp({ db, auth }), email);
      return createSession(...args);
    },
  );
  const late = await login("google", {}, {}, target);
  expect(late.status).toBe(401);
  expect(await db`select id from session`).toHaveLength(1);
});

test("a verified Customer keeps Apple and prior sessions on email-code sign-in", async () => {
  const app = makeApp({ db, auth });
  await signIn(app, email);
  const cookie = cookieFrom(await login("apple"));
  await db`update sign_in_attempts set attempted_at = attempted_at - interval '31 seconds' where kind = 'send'`;
  await signIn(app, email);
  expect(await db`select "providerId" from account`).toEqual([
    { providerId: "apple" },
  ]);
  expect((await app.request("/api/me", { headers: { cookie } })).status).toBe(
    200,
  );
});

test("public provider discovery matches configuration and disabled providers return 404", async () => {
  for (const flags of [
    { apple: false, google: false },
    { apple: true, google: false },
    { apple: false, google: true },
    { apple: true, google: true },
  ]) {
    const target = instance({
      ...(flags.apple && { apple }),
      ...(flags.google && { googleClientIds }),
    });
    const res = await makeApp({ db, auth: target }).request(
      "/api/sign-in/providers",
    );
    expect(signInProvidersSchema.parse(await res.json())).toEqual(flags);
    for (const provider of ["apple", "google"] as const) {
      if (flags[provider]) continue;
      const missing = await login(provider, {}, {}, target);
      expect(missing.status).toBe(404);
      expect(await missing.json()).toMatchObject({
        code: "PROVIDER_NOT_FOUND",
      });
    }
  }
});

test("only ID-token sign-in is exposed", async () => {
  expect((await post({ provider: "apple" })).status).toBe(400);
  for (const path of [
    "link-social",
    "callback/apple",
    "unlink-account",
    "list-accounts",
  ]) {
    for (const method of ["GET", "POST"])
      expect(
        (await makeApp({ db, auth }).request("/api/auth/" + path, { method }))
          .status,
      ).toBe(404);
  }
});

test.each([200, 503])(
  "stores ciphertext and revokes after commit even when Apple answers %i",
  async (status) => {
    let committed = false;
    appleFetch
      .mockResolvedValueOnce(
        Response.json({
          refresh_token: "refresh-secret",
          id_token: await sign("apple"),
        }),
      )
      .mockImplementationOnce(async () => {
        committed = (await db`select id from account`).length === 0;
        return new Response(null, { status });
      });
    const res = await login("apple", {}, codeHeader);
    expect(res.status).toBe(200);
    const [row] = await db`select "refreshToken" from account`;
    expect(row!.refreshToken).toEqual(expect.any(String));
    expect(row!.refreshToken).not.toContain("refresh-secret");
    const remove = () =>
      makeApp({ db, auth }).request("/api/me", {
        method: "DELETE",
        headers: { cookie: cookieFrom(res) },
      });
    expect((await remove()).status).toBe(204);
    expect(committed).toBe(true);
    expect((await remove()).status).toBe(401);
    expect(appleFetch).toHaveBeenCalledTimes(2);
    for (const [index, [url, init]] of appleFetch.mock.calls.entries()) {
      expect(url).toBe(issuer + (index === 0 ? "/auth/token" : "/auth/revoke"));
      expect(init?.method).toBe("POST");
      const form = init?.body as URLSearchParams;
      expect(Object.fromEntries(form)).toMatchObject({
        client_id: APPLE_BUNDLE_ID,
        ...(index === 0
          ? { code: "native-code", grant_type: "authorization_code" }
          : { token: "refresh-secret", token_type_hint: "refresh_token" }),
      });
      const jwt = await jwtVerify(
        form.get("client_secret")!,
        client.publicKey,
        {
          currentDate: now,
          issuer: "team",
          audience: issuer,
          subject: APPLE_BUNDLE_ID,
          algorithms: ["ES256"],
        },
      );
      expect(jwt.protectedHeader.kid).toBe("key");
      expect(jwt.payload.iat).toBe(now.getTime() / 1000);
      expect(jwt.payload.exp).toBeLessThanOrEqual(jwt.payload.iat! + 15777000);
    }
  },
);

test("failed or mismatched code exchange still signs in without storing the token", async () => {
  appleFetch
    .mockResolvedValueOnce(new Response(null, { status: 400 }))
    .mockResolvedValueOnce(
      Response.json({
        refresh_token: "wrong",
        id_token: await sign("apple", { sub: "other" }),
      }),
    );
  for (let i = 0; i < 2; i++) {
    expect((await login("apple", {}, codeHeader)).status).toBe(200);
    expect(await db`select "refreshToken" from account`).toEqual([
      { refreshToken: null },
    ]);
  }
  expect(appleFetch).toHaveBeenCalledTimes(2);
});

test("deletion during exchange revokes the late token", async () => {
  const previous = await login("apple");
  let deletionStatus;
  appleFetch
    .mockImplementationOnce(async () => {
      const res = await makeApp({ db, auth }).request("/api/me", {
        method: "DELETE",
        headers: { cookie: cookieFrom(previous) },
      });
      deletionStatus = res.status;
      return Response.json({
        refresh_token: "late",
        id_token: await sign("apple"),
      });
    })
    .mockResolvedValueOnce(new Response(null));
  await login("apple", {}, codeHeader);
  expect(deletionStatus).toBe(204);
  expect(appleFetch).toHaveBeenCalledTimes(2);
  const [url, init] = appleFetch.mock.calls[1]!;
  expect(url).toBe(issuer + "/auth/revoke");
  expect((init?.body as URLSearchParams).get("token")).toBe("late");
});
