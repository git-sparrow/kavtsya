import { createDb } from "../src/db";
import { localDatabaseUrl } from "./local-database";

const db = createDb(localDatabaseUrl("Resetting demo sign-in attempts"));
try {
  await db`delete from sign_in_attempts where email like '%@kavtsya.test'`;
} finally {
  await db.end();
}
