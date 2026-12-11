import { execFileSync } from "node:child_process";
import { Pool } from "pg";
import { createAuth, type Auth } from "../../src/auth";
import { createDb, type Database } from "../../src/db";
import { loadDotEnv } from "../../src/env";
import { runMigrations } from "../../src/migrate";

loadDotEnv();

/**
 * The test database for a checkout. The default port belongs to the main
 * checkout, so a linked worktree must name its own database.
 */
export function resolveTestDatabaseUrl(
  configured: string | undefined,
  linkedWorktree: boolean,
): string {
  if (configured) return configured;
  if (linkedWorktree) {
    throw new Error(
      "This worktree has no TEST_DATABASE_URL, so its tests would use the main checkout's database. Run `pnpm env:worktree`, then `pnpm db:up`; if its .env already exists, add TEST_DATABASE_URL on its DB_PORT.",
    );
  }
  return "postgres://kavtsya:kavtsya@localhost:5432/kavtsya_test";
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
  !process.env.TEST_DATABASE_URL && isLinkedWorktree(),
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

/**
 * Build a Better Auth instance bound to the test Postgres (via its own pg Pool,
 * since Better Auth has no postgres.js adapter). Caller owns the pool and must
 * `end()` it. A fixed test secret keeps sessions stable without touching env.
 */
export function setupTestAuth(): { auth: Auth; pool: Pool } {
  const pool = new Pool({ connectionString: TEST_DATABASE_URL });
  const auth = createAuth({
    database: pool,
    secret: "test-secret-at-least-32-characters-long",
    baseURL: "http://localhost:3000",
    production: false,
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
