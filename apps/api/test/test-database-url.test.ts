import { describe, expect, it } from "vitest";
import { resolveTestDatabaseUrl } from "./helpers/testDb";

describe("resolveTestDatabaseUrl", () => {
  it("uses the configured database", () => {
    expect(resolveTestDatabaseUrl("postgres://x@localhost:5440/t", true)).toBe(
      "postgres://x@localhost:5440/t",
    );
  });

  it("refuses the main checkout's default in a linked worktree", () => {
    expect(() => resolveTestDatabaseUrl(undefined, true)).toThrow(
      /pnpm env:worktree/,
    );
  });

  it("defaults to the main checkout's database elsewhere", () => {
    expect(resolveTestDatabaseUrl(undefined, false)).toMatch(/:5432\//);
  });
});
