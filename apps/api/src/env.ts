import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { signInCodeSchema } from "@kavtsya/shared";
import { z } from "zod";

const credential = z.string().trim().min(1);
const r2Credential = z.string().regex(/^[\w-]+$/);
const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  REVIEW_SIGN_IN_EMAIL: z.email().optional(),
  REVIEW_SIGN_IN_CODE: signInCodeSchema.optional(),
  DEV_SIGN_IN_CODE: signInCodeSchema.optional(),
  APPLE_TEAM_ID: credential.optional(),
  APPLE_KEY_ID: credential.optional(),
  APPLE_PRIVATE_KEY: credential
    .transform((key) => key.replaceAll("\\n", "\n"))
    .optional(),
  GOOGLE_WEB_CLIENT_ID: credential.optional(),
  GOOGLE_IOS_CLIENT_ID: credential.optional(),
  RESEND_API_KEY: z.string().trim().min(1).optional(),
  SIGN_IN_EMAIL_FROM: z.string().trim().min(1).optional(),
  // Where account deletions are recorded outside the database (ADR 0014).
  // Strict, because a path in either of the first two would store records under
  // keys that recovery does not look for.
  DELETIONS_R2_ENDPOINT_URL: z
    .string()
    .regex(/^https:\/\/[a-f0-9]{32}(\.eu)?\.r2\.cloudflarestorage\.com$/)
    .optional(),
  DELETIONS_R2_BUCKET: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/)
    .optional(),
  DELETIONS_R2_ACCESS_KEY_ID: r2Credential.optional(),
  DELETIONS_R2_SECRET_ACCESS_KEY: r2Credential.optional(),
  DATABASE_URL: z.string().url(),
  PORT: z.coerce.number().int().positive().default(3000),
  // Better Auth signs sessions with this; must be high-entropy (≥32 chars).
  BETTER_AUTH_SECRET: z.string().min(32),
  // Public base URL Better Auth issues cookies/redirects against.
  BETTER_AUTH_URL: z.string().url().default("http://localhost:3000"),
  // Signs the rotating Customer QR token (ADR 0006); separate from the session
  // secret so it can be rotated independently. Must be high-entropy (≥32 chars).
  QR_TOKEN_SECRET: z.string().min(32),
});

export type Env = ReturnType<typeof loadEnv>;

/**
 * Walk up from `startDir` to the filesystem root, loading the first `.env`
 * found. Lets API processes pick up the repo-root `.env` even though pnpm runs
 * package scripts with the cwd set to `apps/api`. Best-effort: real environment
 * variables (e.g. Railway) take precedence, and a checkout with no `.env`
 * anywhere above it runs on them alone. A `.env` above the enclosing git
 * checkout belongs to another checkout (a worktree nested inside the main one
 * would otherwise reach the main database), so it is refused even when the
 * variables are exported.
 */
export function loadDotEnv(startDir: string = process.cwd()): void {
  let dir = startDir;
  let checkout: string | undefined;
  for (;;) {
    if (checkout === undefined && existsSync(join(dir, ".git"))) checkout = dir;
    const candidate = join(dir, ".env");
    if (existsSync(candidate)) {
      if (checkout !== undefined && checkout !== dir) {
        throw new Error(
          `Found ${candidate}, outside this git checkout (${checkout}), which has no .env of its own. Run \`pnpm env:worktree\` in the checkout to give it its own .env and database.`,
        );
      }
      process.loadEnvFile(candidate);
      return;
    }
    const parent = dirname(dir);
    if (parent === dir) return;
    dir = parent;
  }
}

function parseEnv<S extends z.ZodTypeAny>(
  schema: S,
  source: NodeJS.ProcessEnv,
): z.infer<S> {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid environment:\n${issues}`);
  }
  return parsed.data;
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env) {
  const {
    APPLE_TEAM_ID: teamId,
    APPLE_KEY_ID: keyId,
    APPLE_PRIVATE_KEY: privateKey,
    GOOGLE_WEB_CLIENT_ID: webClientId,
    GOOGLE_IOS_CLIENT_ID: iosClientId,
    DELETIONS_R2_ENDPOINT_URL: endpoint,
    DELETIONS_R2_BUCKET: bucket,
    DELETIONS_R2_ACCESS_KEY_ID: accessKeyId,
    DELETIONS_R2_SECRET_ACCESS_KEY: secretAccessKey,
    ...env
  } = parseEnv(
    envSchema
      .refine(
        (env) =>
          !!env.APPLE_TEAM_ID === !!env.APPLE_KEY_ID &&
          !!env.APPLE_TEAM_ID === !!env.APPLE_PRIVATE_KEY,
        "Set APPLE_TEAM_ID, APPLE_KEY_ID and APPLE_PRIVATE_KEY together",
      )
      .refine(
        (env) => !!env.GOOGLE_WEB_CLIENT_ID === !!env.GOOGLE_IOS_CLIENT_ID,
        "Set GOOGLE_WEB_CLIENT_ID and GOOGLE_IOS_CLIENT_ID together",
      )
      .refine(
        (env) =>
          env.NODE_ENV !== "production" ||
          !env.GOOGLE_WEB_CLIENT_ID ||
          !!env.APPLE_TEAM_ID,
        "Google sign-in requires Apple sign-in in production",
      )
      .refine(
        (env) => !!env.RESEND_API_KEY === !!env.SIGN_IN_EMAIL_FROM,
        "Set RESEND_API_KEY and SIGN_IN_EMAIL_FROM together",
      )
      .refine(
        (env) => !!env.REVIEW_SIGN_IN_EMAIL === !!env.REVIEW_SIGN_IN_CODE,
        "Set REVIEW_SIGN_IN_EMAIL and REVIEW_SIGN_IN_CODE together",
      )
      .refine(
        (env) =>
          env.NODE_ENV !== "production" || env.DEV_SIGN_IN_CODE === undefined,
        "DEV_SIGN_IN_CODE is forbidden in production",
      )
      .refine((env) => {
        const missing = [
          env.DELETIONS_R2_ENDPOINT_URL,
          env.DELETIONS_R2_BUCKET,
          env.DELETIONS_R2_ACCESS_KEY_ID,
          env.DELETIONS_R2_SECRET_ACCESS_KEY,
        ].filter((value) => !value).length;
        return (
          missing === 0 || (missing === 4 && env.NODE_ENV !== "production")
        );
      }, "Set all four DELETIONS_R2_ variables together; production requires them"),
    source,
  );
  return {
    ...env,
    apple:
      teamId && keyId && privateKey ? { teamId, keyId, privateKey } : undefined,
    google:
      webClientId && iosClientId ? { webClientId, iosClientId } : undefined,
    deletionJournal:
      endpoint && bucket && accessKeyId && secretAccessKey
        ? { endpoint, bucket, accessKeyId, secretAccessKey }
        : undefined,
  };
}

/**
 * Validate just the database URL, for tools that talk only to Postgres (the
 * migration runner). Requiring the *full* server env here would make `migrate`
 * fail on a host that hasn't provisioned the API's other secrets yet — e.g. a
 * deploy step that migrates before `QR_TOKEN_SECRET` is set.
 */
export function loadDatabaseUrl(
  source: NodeJS.ProcessEnv = process.env,
): string {
  return parseEnv(envSchema.pick({ DATABASE_URL: true }), source).DATABASE_URL;
}
