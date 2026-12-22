import { loadDatabaseUrl, loadDotEnv } from "../src/env";

/** The configured database URL, refused unless it names a local database. */
export function localDatabaseUrl(action: string): string {
  loadDotEnv();
  const target = new URL(loadDatabaseUrl());
  // postgres.js and pg let the host query parameter override the authority.
  if (
    !["postgres:", "postgresql:"].includes(target.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(target.hostname) ||
    target.searchParams.has("host") ||
    process.env.NODE_ENV === "production"
  ) {
    throw new Error(`${action} requires a local database`);
  }
  return target.href;
}
