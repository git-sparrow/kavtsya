import { SIGN_IN_RESEND_SECONDS } from "@kavtsya/shared";
import { APIError } from "better-auth/api";
import type { Pool } from "pg";

export const defaultSendLimits = { seconds: SIGN_IN_RESEND_SECONDS, hourly: 5 };

export async function reserveAttempt(
  database: Pool,
  email: string,
  kind: "send" | "guess",
  limits = defaultSendLimits,
) {
  const client = await database.connect();
  try {
    await client.query("begin");
    // Serialize the check and reservation across API processes, even for a new address.
    await client.query(
      "select pg_advisory_xact_lock(hashtextextended($1, 0))",
      [email],
    );
    await client.query(`
      delete from sign_in_attempts
      where (kind = 'send' and attempted_at <= statement_timestamp() - interval '1 hour')
         or (kind = 'guess' and attempted_at <= statement_timestamp() - interval '24 hours')
    `);
    const {
      rows: [usage],
    } = await client.query<{
      locked: boolean;
      capped: boolean;
      cooling: boolean;
    }>(
      `
      select count(*) filter (where kind = 'guess') >= 10 as locked,
             count(*) filter (where kind = 'send') >= $2 as capped,
             count(*) filter (where kind = 'send' and
               attempted_at > statement_timestamp() - $3 * interval '1 second') > 0 as cooling
      from sign_in_attempts where email = $1
    `,
      [email, limits.hourly, limits.seconds],
    );
    if (usage!.locked)
      throw new APIError("TOO_MANY_REQUESTS", {
        code: "SIGN_IN_ADDRESS_LOCKED",
      });
    if (kind === "send" && usage!.capped)
      throw new APIError("TOO_MANY_REQUESTS", { code: "SIGN_IN_HOURLY_LIMIT" });
    if (kind === "send" && usage!.cooling)
      throw new APIError("TOO_MANY_REQUESTS");
    const {
      rows: [attempt],
    } = await client.query<{ id: string }>(
      "insert into sign_in_attempts (email, kind) values ($1, $2) returning id",
      [email, kind],
    );
    await client.query("commit");
    return attempt!.id;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}
