import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { setupTestDb, TEST_DATABASE_URL } from "./helpers/testDb";

function reset(databaseUrl: string) {
  return spawnSync(
    process.execPath,
    ["--import", "tsx", "scripts/reset-demo-sign-in-attempts.ts"],
    {
      env: { ...process.env, DATABASE_URL: databaseUrl },
      encoding: "utf8",
    },
  );
}

it("clears demo sends and guesses while preserving other domains", async () => {
  const db = await setupTestDb();
  const id = randomUUID();
  const demo = `${id}@kavtsya.test`;
  const other = `${id}@example.com`;
  const lookAlike = `${id}@kavtsya.test.example`;
  const emails = [demo, other, lookAlike];
  try {
    await db`
      insert into sign_in_attempts (email, kind)
      values (${demo}, 'send'), (${demo}, 'guess'),
             (${other}, 'send'), (${lookAlike}, 'send')
    `;
    const result = reset(TEST_DATABASE_URL);
    expect(result.status, result.stderr).toBe(0);
    const rows = await db<{ email: string }[]>`
      select email from sign_in_attempts where email in ${db(emails)} order by email
    `;
    expect(rows.map(({ email }) => email)).toEqual([other, lookAlike]);
  } finally {
    await db`delete from sign_in_attempts where email in ${db(emails)}`;
    await db.end();
  }
});

it.each([
  "postgres://database.example.invalid/kavtsya",
  "postgres://localhost/kavtsya?host=database.example.invalid",
])("refuses a non-local target (%s)", (databaseUrl) => {
  const result = reset(databaseUrl);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("requires a local database");
});
