import { AwsClient } from "aws4fetch";
import type { Env } from "./env";

/** Every record's key: this prefix, then the account id. The body is empty. */
export const DELETION_KEY_PREFIX = "deletions/";

/**
 * Records a deletion outside the database, so that a backup made before it
 * cannot bring the account back (ADR 0014). Resolves only once it is stored.
 */
export type RecordDeletion = (userId: string) => Promise<void>;

export function createDeletionRecorder({
  endpoint,
  bucket,
  accessKeyId,
  secretAccessKey,
  fetch,
}: NonNullable<Env["deletionJournal"]> & {
  fetch: typeof globalThis.fetch;
}): RecordDeletion {
  const client = new AwsClient({
    accessKeyId,
    secretAccessKey,
    service: "s3",
    region: "auto",
  });
  return async (userId) => {
    const request = await client.sign(
      `${endpoint}/${bucket}/${DELETION_KEY_PREFIX}${encodeURIComponent(userId)}`,
      { method: "PUT" },
    );
    const response = await fetch(request, {
      // The deletion's transaction waits for this.
      signal: AbortSignal.timeout(5000),
    }).catch(() => {
      throw new Error("Deletion record failed (no HTTP status)");
    });
    if (!response.ok)
      throw new Error(`Deletion record failed (HTTP ${response.status})`);
  };
}

/** Production always has a journal (`loadEnv`); elsewhere it is optional. */
export function createRuntimeDeletionRecorder(env: Env): RecordDeletion {
  return env.deletionJournal
    ? createDeletionRecorder({ ...env.deletionJournal, fetch })
    : async () => {};
}
