import { isAPIError } from "better-auth/api";
import { Pool } from "pg";
import { defaultSendLimits, reserveAttempt } from "../src/sign-in-limits";
import { localDatabaseUrl } from "./local-database";

/**
 * Spend a demo address's sign-in budget, so its next code request is refused:
 *
 *   exhaust-demo-sign-in-attempts send|guess <address>@kavtsya.test
 *
 * It reserves attempts through the API's own limiter until that refuses, so the
 * numbers live only there. Only the wait between sends is skipped.
 */
const refusals = {
  send: "SIGN_IN_HOURLY_LIMIT",
  guess: "SIGN_IN_ADDRESS_LOCKED",
} as const;
const MAX_ATTEMPTS = 100;

const [kind, email] = process.argv.slice(2);
if (kind !== "send" && kind !== "guess")
  throw new Error("Name the attempts to spend: send or guess");
if (!email?.endsWith("@kavtsya.test"))
  throw new Error("Only a @kavtsya.test address can be exhausted");

const pool = new Pool({
  connectionString: localDatabaseUrl("Exhausting demo sign-in attempts"),
});

async function refusal(kind: keyof typeof refusals, address: string) {
  try {
    await reserveAttempt(pool, address, kind, {
      ...defaultSendLimits,
      seconds: 0,
    });
  } catch (error) {
    if (isAPIError(error) && error.body?.code) return error.body.code;
    throw error;
  }
}

try {
  let code: string | undefined;
  for (let i = 0; !code && i < MAX_ATTEMPTS; i++)
    code = await refusal(kind, email);
  if (code !== refusals[kind])
    throw new Error(`Expected ${refusals[kind]}, got ${code ?? "no refusal"}`);
} finally {
  await pool.end();
}
