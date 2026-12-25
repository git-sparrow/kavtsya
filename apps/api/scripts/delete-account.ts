import { createInterface } from "node:readline/promises";
import { Pool } from "pg";
import { z } from "zod";
import { deleteAccount, deletionPreview } from "../src/account-deletion";
import type { Auth } from "../src/auth";
import { systemClock } from "../src/clock";
import { createDb, type Database } from "../src/db";
import {
  createRuntimeDeletionRecorder,
  DeletionRecordError,
  type RecordDeletion,
} from "../src/deletion-journal";
import { loadEnv } from "../src/env";
import { createRuntimeAuth } from "../src/runtime-auth";

class OperatorError extends Error {}

export async function runDeletion(
  db: Database,
  auth: Auth,
  recordDeletion: RecordDeletion,
  email: string,
  args: string[],
) {
  if (!z.email().safeParse(email).success)
    throw new OperatorError("Enter one mailbox address.");

  if (args.length) {
    const [flag, id] = args;
    if (args.length !== 2 || flag !== "--confirm" || !id?.trim())
      throw new OperatorError(
        "Expected no arguments or --confirm <account-id>.",
      );
    if (
      !(await deleteAccount(
        db,
        id,
        systemClock.now(),
        auth,
        recordDeletion,
        email,
      ))
    )
      throw new OperatorError(
        "No unique live match for the confirmed ID and email.",
      );
    return { deleted: id };
  }

  const matches = await db<{ id: string; email: string; createdAt: Date }[]>`
    select id, email, "createdAt" from "user"
    where deleted_at is null and lower(email) = lower(${email})
    limit 2
  `;
  const [account] = matches;
  if (!account || matches.length !== 1)
    throw new OperatorError("No unique live account for this mailbox.");
  const { cafes } = await deletionPreview(db, account.id);
  return { preview: account, cafesToArchive: cafes };
}

if (import.meta.main) {
  const input = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  try {
    const env = loadEnv();
    const email = await input.question("Registered email: ");
    const db = createDb(env.DATABASE_URL);
    const pool = new Pool({ connectionString: env.DATABASE_URL });
    try {
      const auth = await createRuntimeAuth(env, pool);
      const result = await runDeletion(
        db,
        auth,
        createRuntimeDeletionRecorder(env),
        email,
        process.argv.slice(2),
      );
      console.log(JSON.stringify(result, null, 2));
    } finally {
      await Promise.all([pool.end(), db.end()]);
    }
  } catch (error) {
    console.error(
      error instanceof OperatorError
        ? error.message
        : error instanceof DeletionRecordError
          ? `${error.message}. The account was not deleted. Try again later.`
          : process.argv.length > 2
            ? "Outcome unknown. Check the account and case before retrying."
            : `Preview failed. Nothing was changed. ${error instanceof Error ? error.message : ""}`,
    );
    process.exitCode = 1;
  } finally {
    input.close();
  }
}
