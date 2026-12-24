import {
  type BuildConfig,
  defineRailway,
  github,
  postgres,
  preserve,
  project,
  service,
} from "railway/iac";

const REGION = "europe-west4-drams3a"; // Amsterdam — closest to Ukraine
const API_DOMAIN = "api.kavtsya.com";
// One value for the port the API listens on and the port its domain routes to.
const API_PORT = 8080;
// Auto-deploys on push to main, once the commit's GitHub checks pass.
const source = github("git-sparrow/kavtsya", {
  branch: "main",
  checkSuites: true,
});
const build: BuildConfig = {
  builder: "DOCKERFILE",
  dockerfilePath: "apps/api/Dockerfile",
  watchPatterns: [
    "/apps/api/**",
    "/packages/shared/**",
    "/package.json",
    "/pnpm-lock.yaml",
    "/pnpm-workspace.yaml",
    "/.npmrc",
    "/tsconfig.base.json",
    "/.dockerignore",
  ],
};

export default defineRailway(() => {
  const db = postgres("postgres", { region: REGION });

  const api = service("api", {
    source,
    build,
    replicas: { [REGION]: 1 },
    preDeploy: "node dist/migrate.mjs",
    healthcheck: "/health",
    domains: [{ domain: API_DOMAIN, port: API_PORT }],
    env: {
      DATABASE_URL: db.env.DATABASE_URL,
      PORT: String(API_PORT),
      BETTER_AUTH_URL: `https://${API_DOMAIN}`,
      BETTER_AUTH_SECRET: preserve(),
      QR_TOKEN_SECRET: preserve(),
      RESEND_API_KEY: preserve(),
      SIGN_IN_EMAIL_FROM: preserve(),
      APPLE_TEAM_ID: preserve(),
      APPLE_KEY_ID: preserve(),
      APPLE_PRIVATE_KEY: preserve(),
      GOOGLE_WEB_CLIENT_ID: preserve(),
      GOOGLE_IOS_CLIENT_ID: preserve(),
      DELETIONS_R2_ENDPOINT_URL: preserve(),
      DELETIONS_R2_BUCKET: preserve(),
      DELETIONS_R2_ACCESS_KEY_ID: preserve(),
      DELETIONS_R2_SECRET_ACCESS_KEY: preserve(),
    },
  });

  // Railway cron runs in UTC and keeps cron services on restart policy NEVER;
  // each job exits when done and is idempotent, so the next run is the retry. Europe/Kyiv midnight is 21:00 UTC (summer) or 22:00
  // UTC (winter).
  const cron = (
    script: string,
    cronSchedule: string,
    env: { ANTHROPIC_API_KEY?: ReturnType<typeof preserve> } = {},
  ) =>
    service(script, {
      source,
      build,
      replicas: { [REGION]: 1 },
      start: `node dist/${script}.mjs`,
      deploy: { cronSchedule, restartPolicyType: "NEVER" },
      env: { DATABASE_URL: db.env.DATABASE_URL, ...env },
    });

  return project("kavtsya", {
    resources: [
      db,
      api,
      // 22:05 UTC is already the new Kyiv day in both summer and winter time.
      cron("generate-fortunes", "5 22 * * *", {
        ANTHROPIC_API_KEY: preserve(),
      }),
      // Expo deletes receipts 24 hours after a send, so check well inside that.
      cron("prune-push-receipts", "0 */6 * * *"),
      cron("prune-expired-sessions", "30 1 * * *"),
      service("database-backup", {
        source,
        build: {
          builder: "DOCKERFILE",
          dockerfilePath: "ops/backup/Dockerfile",
          watchPatterns: ["/ops/backup/**", "/.dockerignore"],
        },
        replicas: { [REGION]: 1 },
        deploy: { cronSchedule: "0 2 * * *", restartPolicyType: "NEVER" },
        env: {
          DATABASE_URL: db.env.DATABASE_URL,
          R2_ENDPOINT_URL: preserve(),
          R2_BUCKET: preserve(),
          AWS_ACCESS_KEY_ID: preserve(),
          AWS_SECRET_ACCESS_KEY: preserve(),
        },
      }),
    ],
  });
});
