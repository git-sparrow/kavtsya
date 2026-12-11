import { describe, expect, it } from "vitest";
import { resolveTestDatabaseUrl } from "./helpers/testDb";

describe("resolveTestDatabaseUrl", () => {
  it("uses a worktree's own database", () => {
    expect(resolveTestDatabaseUrl("postgres://x@localhost:5440/t", true)).toBe(
      "postgres://x@localhost:5440/t",
    );
  });

  it.each([
    undefined,
    "postgres://x@localhost:5432/t",
    "postgres://x@127.0.0.1/t",
  ])(
    "refuses the main checkout's database in a linked worktree (%s)",
    (configured) => {
      expect(() => resolveTestDatabaseUrl(configured, true)).toThrow(
        /pnpm env:worktree/,
      );
    },
  );

  it("defaults to port 5432 in the main checkout and CI", () => {
    expect(resolveTestDatabaseUrl(undefined, false)).toMatch(/:5432\//);
  });
});
