import { text } from "node:stream/consumers";
import { z } from "zod";
import { tombstoneAccount } from "../src/account-deletion";
import { systemClock } from "../src/clock";
import { createDb, type Database } from "../src/db";
import { DELETION_KEY_PREFIX } from "../src/deletion-journal";
import { loadDatabaseUrl } from "../src/env";

/** The journal's keys as `aws s3api list-objects-v2` prints them; null when empty. */
const journalKeys = z
  .array(z.string().regex(new RegExp(`^${DELETION_KEY_PREFIX}[^/]+$`)))
  .nullable()
  .transform((keys) =>
    (keys ?? []).map((key) => key.slice(DELETION_KEY_PREFIX.length)),
  );

/**
 * Makes a restored database safe to serve: repeats the deletions made since its
 * backup, and turns café news off for everyone, because a consent withdrawn
 * since then is not recorded anywhere. Safe to run again.
 */
export async function repeatDeletions(db: Database, journal: string) {
  const ids = journalKeys.parse(JSON.parse(journal));

  // Set by hand after a restore (docs/deploy.md); production never has it.
  const [marker] = await db<{ restoredFrom: string | null }[]>`
    select current_setting('kavtsya.restored_from', true) as "restoredFrom"
  `;
  if (!marker?.restoredFrom)
    throw new Error(
      "This database is not marked as restored from a backup. Nothing was changed.",
    );
  // Backups omit sessions, so a database that has one is already serving people.
  const sessions = await db`select 1 from "session" limit 1`;
  if (sessions.length > 0)
    throw new Error(
      "This database has sign-in sessions, so it is not a freshly restored backup. Nothing was changed.",
    );

  const { count: newsTurnedOff } = await db`
    update "user" set "push_consent" = false where "push_consent"
  `;
  let deleted = 0;
  for (const id of ids) {
    if (await tombstoneAccount(db, id, systemClock.now())) deleted += 1;
  }
  const remaining = await db`
    select 1 from "user" where "id" = any(${ids}) and "deleted_at" is null
  `;
  if (remaining.length > 0)
    throw new Error(`${remaining.length} recorded accounts are still live.`);
  return { recorded: ids.length, deleted, newsTurnedOff };
}

if (import.meta.main) {
  const db = createDb(loadDatabaseUrl());
  try {
    console.log(
      JSON.stringify(await repeatDeletions(db, await text(process.stdin))),
    );
  } catch (error) {
    console.error(
      `Keep this database offline. ${error instanceof Error ? error.message : ""}`,
    );
    process.exitCode = 1;
  } finally {
    await db.end();
  }
}
