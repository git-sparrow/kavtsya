import { createDb } from "../src/db";
import { loadDatabaseUrl, loadDotEnv } from "../src/env";

loadDotEnv();
const databaseUrl = loadDatabaseUrl();
const target = new URL(databaseUrl);
// postgres.js lets the host query parameter override the authority.
if (
  !["postgres:", "postgresql:"].includes(target.protocol) ||
  !["localhost", "127.0.0.1", "[::1]"].includes(target.hostname) ||
  target.searchParams.has("host") ||
  process.env.NODE_ENV === "production"
) {
  throw new Error("Resetting demo sign-in attempts requires a local database");
}

const db = createDb(target.href);
try {
  await db`delete from sign_in_attempts where email like '%@kavtsya.test'`;
} finally {
  await db.end();
}
