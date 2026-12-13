import { execFileSync } from "node:child_process";
import { Pool } from "pg";
import { createAuth, type Auth } from "../../src/auth";
import { createDb, type Database } from "../../src/db";
import { loadDotEnv } from "../../src/env";
import { runMigrations } from "../../src/migrate";

loadDotEnv();

const MAIN_TEST_DATABASE_URL =
  "postgres://kavtsya:kavtsya@localhost:5432/kavtsya_test";

/**
 * The test database for a checkout. Port 5432 on this machine belongs to the
 * main checkout, so a linked worktree must point at its own port.
 */
export function resolveTestDatabaseUrl(
  configured: string | undefined,
  linkedWorktree: boolean,
): string {
  const url = configured || MAIN_TEST_DATABASE_URL;
  if (linkedWorktree) {
    const parsed = URL.parse(url);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(
      parsed?.hostname ?? "",
    );
    if (local && (parsed?.port || "5432") === "5432") {
      throw new Error(
        "This worktree's tests would use the main checkout's database on port 5432. Run `pnpm env:worktree`, then `pnpm db:up`; if its .env already exists, point TEST_DATABASE_URL at its DB_PORT.",
      );
    }
  }
  return url;
}

/** False when git can't answer (no git, or outside a checkout): only a worktree needs the guard. */
function isLinkedWorktree(): boolean {
  const git = (flag: string) =>
    execFileSync("git", ["rev-parse", "--path-format=absolute", flag], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  try {
    return git("--git-dir") !== git("--git-common-dir");
  } catch {
    return false;
  }
}

/** The one test database every suite and the global setup files connect to. */
export const TEST_DATABASE_URL = resolveTestDatabaseUrl(
  process.env.TEST_DATABASE_URL,
  isLinkedWorktree(),
);

/**
 * Connect to the REAL test Postgres and ensure the schema is migrated.
 * No mocking — integration tests run against an actual database, the primary
 * test seam from the PRD. Caller owns the connection and must `end()` it.
 */
export async function setupTestDb(): Promise<Database> {
  const db = createDb(TEST_DATABASE_URL);
  await runMigrations(db);
  return db;
}

export const outbox = new Map<string, string>();

/**
 * Build a Better Auth instance bound to the test Postgres (via its own pg Pool,
 * since Better Auth has no postgres.js adapter). Caller owns the pool and must
 * `end()` it. Fixture suites sign the same accounts in repeatedly without waiting.
 * The auth suite passes the real send limits.
 */
export function setupTestAuth(sendLimits = { seconds: 0, hourly: 10000 }): {
  auth: Auth;
  pool: Pool;
} {
  const pool = new Pool({ connectionString: TEST_DATABASE_URL });
  const auth = createAuth({
    database: pool,
    secret: "test-secret-at-least-32-characters-long",
    baseURL: "http://localhost:3000",
    production: false,
    sendLimits,
    sendSignInCode: async ({ email, code }) => {
      outbox.set(email, code);
    },
  });
  return { auth, pool };
}

export async function snapshotPublicTables(db: Database) {
  const tables = await db<{ tablename: string }[]>`
    select tablename from pg_tables where schemaname='public' order by tablename
  `;
  return Promise.all(
    tables.map(({ tablename }) =>
      db.unsafe(
        `select row_to_json(t)::text as row from "${tablename}" t order by row_to_json(t)::text`,
      ),
    ),
  );
}
