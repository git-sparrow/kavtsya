import type { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { loyaltyProgramSchema, rewardDefaultsSchema } from "@kavtsya/shared";
import type { Auth } from "../src/auth";
import type { Database } from "../src/db";
import { makeApp, registerCafe as registerCafeAt, signUp } from "./helpers/app";
import { withPlatformConfig } from "./helpers/platform-config";
import { setupTestAuth, setupTestDb } from "./helpers/testDb";

let db: Database;
let auth: Auth;
let pool: Pool;

beforeAll(async () => {
  db = await setupTestDb();
  ({ auth, pool } = setupTestAuth());
});

afterAll(async () => {
  await pool?.end();
  await db?.end();
});

beforeEach(async () => {
  // platform_config is intentionally NOT truncated: it holds migration-seeded
  // Platform config (the default Reward set) that every test relies on.
  await db`truncate "user", "session", "account", "verification", cafes cascade`;
});

function app() {
  return makeApp({ db, auth });
}

function registerCafe(name: string, cookie: string): Promise<string> {
  return registerCafeAt(app(), name, cookie);
}

function getProgram(cafeId: string, cookie?: string) {
  return app().request(`/api/cafes/${cafeId}/program`, {
    headers: { ...(cookie ? { cookie } : {}) },
  });
}

function putProgram(cafeId: string, body: unknown, cookie?: string) {
  return app().request(`/api/cafes/${cafeId}/program`, {
    method: "PUT",
    headers: {
      "content-type": "application/json",
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify(body),
  });
}

// --- platform-default Reward set ----------------------------------------------

test("reward defaults are read from platform_config (the four platform types)", async () => {
  const cookie = await signUp(app(), "owner@example.com");

  const res = await app().request("/api/reward-defaults", {
    headers: { cookie },
  });

  expect(res.status).toBe(200);
  const defaults = rewardDefaultsSchema.parse(await res.json());
  expect(defaults.map((d) => d.type)).toEqual([
    "free_drink",
    "free_specific_drink",
    "fixed_discount",
    "percent_discount",
  ]);
});

// --- reading a Café's program -------------------------------------------------

test("a freshly registered Café defaults to threshold 10 and no Reward", async () => {
  const cookie = await signUp(app(), "owner@example.com");
  const cafeId = await registerCafe("Кавця на Хрещатику", cookie);

  const res = await getProgram(cafeId, cookie);

  expect(res.status).toBe(200);
  const program = loyaltyProgramSchema.parse(await res.json());
  expect(program).toEqual({ threshold: 10, reward: null });
});

test("a CafeOwner cannot read another owner's program", async () => {
  const alice = await signUp(app(), "alice@example.com");
  const bob = await signUp(app(), "bob@example.com");
  const aliceCafe = await registerCafe("Alice Café", alice);

  const res = await getProgram(aliceCafe, bob);

  expect(res.status).toBe(404);
});

// --- updating a Café's program ------------------------------------------------

test("a CafeOwner sets the threshold and Reward, and a re-read reflects it", async () => {
  const cookie = await signUp(app(), "owner@example.com");
  const cafeId = await registerCafe("Кавця на Подолі", cookie);

  const update = await putProgram(
    cafeId,
    { threshold: 8, reward: { type: "free_specific_drink", item: "Капучино" } },
    cookie,
  );

  expect(update.status).toBe(200);
  const written = loyaltyProgramSchema.parse(await update.json());
  expect(written).toEqual({
    threshold: 8,
    reward: { type: "free_specific_drink", item: "Капучино" },
  });

  const reread = loyaltyProgramSchema.parse(
    await (await getProgram(cafeId, cookie)).json(),
  );
  expect(reread).toEqual(written);
});

test("a Reward can be cleared back to null", async () => {
  const cookie = await signUp(app(), "owner@example.com");
  const cafeId = await registerCafe("Кавця", cookie);
  await putProgram(
    cafeId,
    { threshold: 10, reward: { type: "free_drink" } },
    cookie,
  );

  const res = await putProgram(cafeId, { threshold: 10, reward: null }, cookie);

  expect(res.status).toBe(200);
  const program = loyaltyProgramSchema.parse(await res.json());
  expect(program.reward).toBeNull();
});

test("a CafeOwner cannot update another owner's program", async () => {
  const alice = await signUp(app(), "alice@example.com");
  const bob = await signUp(app(), "bob@example.com");
  const aliceCafe = await registerCafe("Alice Café", alice);

  const res = await putProgram(aliceCafe, { threshold: 5, reward: null }, bob);

  expect(res.status).toBe(404);
});

test("a non-positive threshold is rejected", async () => {
  const cookie = await signUp(app(), "owner@example.com");
  const cafeId = await registerCafe("Кавця", cookie);

  const res = await putProgram(cafeId, { threshold: 0, reward: null }, cookie);

  expect(res.status).toBe(400);
});

test("a threshold of 1000 is accepted and 1001 is rejected", async () => {
  const cookie = await signUp(app(), "owner@example.com");
  const cafeId = await registerCafe("Кавця", cookie);

  const program = { threshold: 1000, reward: null };
  const accepted = await putProgram(cafeId, program, cookie);
  expect(accepted.status).toBe(200);
  expect(await accepted.json()).toEqual(program);

  const rejected = await putProgram(
    cafeId,
    { ...program, threshold: 1001 },
    cookie,
  );
  expect(rejected.status).toBe(400);
  expect(await rejected.json()).toEqual({ error: "invalid_program" });
});

test.each([
  ["fixed discount of 1 UAH", { type: "fixed_discount", amountUah: 1 }],
  [
    "fixed discount of 100000 UAH",
    { type: "fixed_discount", amountUah: 100000 },
  ],
  ["discount of 1%", { type: "percent_discount", percent: 1 }],
  ["discount of 100%", { type: "percent_discount", percent: 100 }],
  [
    "drink item of 80 characters",
    { type: "free_specific_drink", item: "А".repeat(80) },
  ],
])("a Reward with a %s is accepted", async (_case, reward) => {
  const cookie = await signUp(app(), "owner@example.com");
  const cafeId = await registerCafe("Кавця", cookie);

  const program = { threshold: 10, reward };
  const res = await putProgram(cafeId, program, cookie);

  expect(res.status).toBe(200);
  expect(await res.json()).toEqual(program);
});

test.each([
  ["fixed discount of 0 UAH", { type: "fixed_discount", amountUah: 0 }],
  [
    "fixed discount of 100001 UAH",
    { type: "fixed_discount", amountUah: 100001 },
  ],
  ["discount of 0%", { type: "percent_discount", percent: 0 }],
  ["discount of 101%", { type: "percent_discount", percent: 101 }],
  [
    "drink item of 81 characters",
    { type: "free_specific_drink", item: "А".repeat(81) },
  ],
])("a Reward with a %s is rejected", async (_case, reward) => {
  const cookie = await signUp(app(), "owner@example.com");
  const cafeId = await registerCafe("Кавця", cookie);

  const res = await putProgram(cafeId, { threshold: 10, reward }, cookie);

  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: "invalid_program" });
});

test("a free_specific_drink Reward without an item is rejected", async () => {
  const cookie = await signUp(app(), "owner@example.com");
  const cafeId = await registerCafe("Кавця", cookie);

  const res = await putProgram(
    cafeId,
    { threshold: 10, reward: { type: "free_specific_drink" } },
    cookie,
  );

  expect(res.status).toBe(400);
});

test("a Reward type absent from the platform-default set is rejected", async () => {
  const cookie = await signUp(app(), "owner@example.com");
  const cafeId = await registerCafe("Кавця", cookie);

  // Platform retires percent_discount from the default set — no code deploy.
  await withPlatformConfig(
    db,
    "reward_defaults",
    [{ type: "free_drink", label: "Безкоштовний напій" }],
    async () => {
      const res = await putProgram(
        cafeId,
        { threshold: 10, reward: { type: "percent_discount", percent: 10 } },
        cookie,
      );

      expect(res.status).toBe(400);
    },
  );
});
