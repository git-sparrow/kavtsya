import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { Database } from "../src/db";
import { reserveAttempt } from "../src/sign-in-limits";
import { setupTestDb, TEST_DATABASE_URL } from "./helpers/testDb";

let db: Database;
const pool = new Pool({ connectionString: TEST_DATABASE_URL });
beforeAll(async () => {
  db = await setupTestDb();
});
afterAll(async () => {
  await db`delete from sign_in_attempts where email like 'exhaust.%'`;
  await db.end();
  await pool.end();
});

function exhaust(args: string[], databaseUrl = TEST_DATABASE_URL) {
  return spawnSync(
    process.execPath,
    ["--import", "tsx", "scripts/exhaust-demo-sign-in-attempts.ts", ...args],
    {
      env: { ...process.env, DATABASE_URL: databaseUrl },
      encoding: "utf8",
    },
  );
}
const address = (domain = "kavtsya.test") =>
  `exhaust.${randomUUID()}@${domain}`;

it.each([
  ["send", "SIGN_IN_HOURLY_LIMIT"],
  ["guess", "SIGN_IN_ADDRESS_LOCKED"],
])("leaves the next code request refused after %s", async (kind, code) => {
  const email = address();
  const result = exhaust([kind, email]);
  expect(result.status, result.stderr).toBe(0);
  await expect(reserveAttempt(pool, email, "send")).rejects.toMatchObject({
    body: { code },
  });
  await expect(reserveAttempt(pool, address(), "send")).resolves.toBeDefined();
});

it("refuses an address outside the demo domain", async () => {
  const email = address("example.com");
  const result = exhaust(["guess", email]);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("@kavtsya.test");
  await expect(reserveAttempt(pool, email, "send")).resolves.toBeDefined();
});

it.each([
  "postgres://database.example.invalid/kavtsya",
  "postgres://localhost/kavtsya?host=database.example.invalid",
])("refuses a non-local target (%s)", (databaseUrl) => {
  const result = exhaust(["send", address()], databaseUrl);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("requires a local database");
});
