import { expect, test, vi } from "vitest";
import { createDeletionRecorder } from "../src/deletion-journal";
import { loadEnv } from "../src/env";

const journal = {
  endpoint: `https://${"a".repeat(32)}.eu.r2.cloudflarestorage.com`,
  bucket: "deletions-test",
  accessKeyId: "access-key",
  secretAccessKey: "secret-key",
};

function recorder(result: Response | Error) {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => {
    if (result instanceof Error) throw result;
    return result;
  });
  return { fetch, record: createDeletionRecorder({ ...journal, fetch }) };
}

test("stores one signed, empty object named after the account", async () => {
  const { fetch, record } = recorder(new Response(null));
  await record("user-1");

  expect(fetch).toHaveBeenCalledTimes(1);
  const request = fetch.mock.calls[0]![0] as Request;
  expect(request.method).toBe("PUT");
  expect(request.url).toBe(
    `${journal.endpoint}/deletions-test/deletions/user-1`,
  );
  expect(request.headers.get("authorization")).toMatch(
    /^AWS4-HMAC-SHA256 Credential=access-key\/\d{8}\/auto\/s3\/aws4_request/,
  );
  expect(await request.text()).toBe("");
});

test("fails without leaking credentials when the record is not stored", async () => {
  await expect(
    recorder(new Response("secret-key", { status: 403 })).record("user-1"),
  ).rejects.toThrow(/^Deletion record failed \(HTTP 403\)$/);
  await expect(
    recorder(new Error("secret-key")).record("user-1"),
  ).rejects.toThrow(/^Deletion record failed \(no HTTP status\)$/);

  // The signer itself rejects this header value, quoting it.
  const unsignable = createDeletionRecorder({
    ...journal,
    accessKeyId: "secret\nkey",
    fetch: vi.fn<typeof globalThis.fetch>(),
  });
  await expect(unsignable("user-1")).rejects.toThrow(
    /^Deletion record failed \(no HTTP status\)$/,
  );
});

test("production cannot start without the whole journal configuration", () => {
  const base = {
    DATABASE_URL: "postgres://localhost/test",
    BETTER_AUTH_SECRET: "s".repeat(32),
    QR_TOKEN_SECRET: "q".repeat(32),
  };
  const configured = {
    ...base,
    DELETIONS_R2_ENDPOINT_URL: journal.endpoint,
    DELETIONS_R2_BUCKET: journal.bucket,
    DELETIONS_R2_ACCESS_KEY_ID: journal.accessKeyId,
    DELETIONS_R2_SECRET_ACCESS_KEY: journal.secretAccessKey,
  };
  expect(loadEnv(base).deletionJournal).toBeUndefined();
  expect(() => loadEnv({ ...base, NODE_ENV: "production" })).toThrow(
    /DELETIONS_R2_/,
  );
  expect(() =>
    loadEnv({ ...configured, DELETIONS_R2_BUCKET: undefined }),
  ).toThrow(/DELETIONS_R2_/);
  for (const mistake of [
    { DELETIONS_R2_BUCKET: "deletions-test/deletions" },
    { DELETIONS_R2_ENDPOINT_URL: `${journal.endpoint}/deletions-test` },
    { DELETIONS_R2_ENDPOINT_URL: "https://example.com" },
    { DELETIONS_R2_ACCESS_KEY_ID: "access\nkey" },
  ]) {
    expect(() => loadEnv({ ...configured, ...mistake })).toThrow(
      /DELETIONS_R2_/,
    );
  }
  expect(
    loadEnv({ ...configured, NODE_ENV: "production" }).deletionJournal,
  ).toEqual(journal);
});
