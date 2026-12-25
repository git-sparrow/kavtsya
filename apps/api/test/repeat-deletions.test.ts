import type { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { repeatDeletions } from "../scripts/repeat-deletions";
import type { Auth } from "../src/auth";
import { createDb, type Database } from "../src/db";
import { makeApp, registerCafe, signUp } from "./helpers/app";
import {
  TEST_DATABASE_URL,
  setupTestAuth,
  setupTestDb,
  snapshotPublicTables,
} from "./helpers/testDb";

let db: Database;
/** The same database, marked the way the runbook marks a restored one. */
let restoredDb: Database;
let auth: Auth;
let pool: Pool;

beforeAll(async () => {
  db = await setupTestDb();
  const url = new URL(TEST_DATABASE_URL);
  url.searchParams.set("kavtsya.restored_from", "postgres/backup.dump");
  restoredDb = createDb(url.href);
  ({ auth, pool } = setupTestAuth());
});

afterAll(async () => {
  await pool?.end();
  await restoredDb?.end();
  await db?.end();
});

beforeEach(async () => {
  await db`truncate "user", "session", "account", "verification", cafes cascade`;
});

async function idOf(email: string) {
  const [row] = await db<{ id: string }[]>`
    select "id" from "user" where "email" = ${email}
  `;
  return row!.id;
}

/** Two accounts as a restored backup holds them: live, with no sessions. */
async function restored() {
  const app = makeApp({ db, auth });
  const cafeId = await registerCafe(
    app,
    "Ранок",
    await signUp(app, "leaver@example.com"),
  );
  await signUp(app, "stayer@example.com");
  await db`update "user" set "push_consent" = true`;
  await db`delete from "session"`;
  return {
    cafeId,
    leaver: await idOf("leaver@example.com"),
    stayer: await idOf("stayer@example.com"),
  };
}

test("repeats recorded deletions, turns café news off, and can run again", async () => {
  const { cafeId, leaver, stayer } = await restored();
  // An account created and deleted after the backup is not in this database.
  const journal = JSON.stringify([`deletions/${leaver}`, "deletions/unknown"]);

  expect(await repeatDeletions(restoredDb, journal)).toEqual({
    recorded: 2,
    deleted: 1,
    newsTurnedOff: 2,
  });

  const users = await db`
    select "id", "deleted_at" is null as live, "push_consent" from "user"
  `;
  expect(users).toHaveLength(2);
  expect(users).toEqual(
    expect.arrayContaining([
      { id: leaver, live: false, push_consent: false },
      { id: stayer, live: true, push_consent: false },
    ]),
  );
  expect(
    await db`select 1 from "user" where "email" = 'leaver@example.com'`,
  ).toHaveLength(0);
  expect(
    await db`select 1 from cafes where "id" = ${cafeId} and "archived_at" is not null`,
  ).toHaveLength(1);

  expect(await repeatDeletions(restoredDb, journal)).toEqual({
    recorded: 2,
    deleted: 0,
    newsTurnedOff: 0,
  });
});

test("an empty journal still turns café news off", async () => {
  await restored();
  expect(await repeatDeletions(restoredDb, "null")).toEqual({
    recorded: 0,
    deleted: 0,
    newsTurnedOff: 2,
  });
});

test("a missing, cut-off or unrelated list changes nothing", async () => {
  const { leaver } = await restored();
  const before = await snapshotPublicTables(db);
  for (const journal of [
    "",
    `["deletions/${leaver}"`,
    `["postgres/${leaver}"]`,
    `["deletions/deletions/${leaver}"]`,
    `["deletions/"]`,
  ]) {
    await expect(repeatDeletions(restoredDb, journal)).rejects.toThrow();
  }
  expect(await snapshotPublicTables(db)).toEqual(before);
});

test("refuses a database that is already serving people", async () => {
  const { leaver } = await restored();
  await signUp(makeApp({ db, auth }), "stayer@example.com");
  const before = await snapshotPublicTables(db);
  await expect(
    repeatDeletions(restoredDb, JSON.stringify([`deletions/${leaver}`])),
  ).rejects.toThrow(/not a freshly restored backup/);
  expect(await snapshotPublicTables(db)).toEqual(before);
});

test("refuses a database that nobody marked as restored", async () => {
  const { leaver } = await restored();
  const before = await snapshotPublicTables(db);
  for (const journal of ["null", JSON.stringify([`deletions/${leaver}`])]) {
    await expect(repeatDeletions(db, journal)).rejects.toThrow(
      /not marked as restored/,
    );
  }
  expect(await snapshotPublicTables(db)).toEqual(before);
});
