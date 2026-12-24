# Deploying the API (Railway)

Production runs on Railway in the EU West region (Amsterdam). The desired state
lives in [`.railway/railway.ts`](../.railway/railway.ts) (Railway Infrastructure as Code);
the image is [`apps/api/Dockerfile`](../apps/api/Dockerfile).

| Service | What it does |
|---|---|
| `postgres` | The database |
| `api` | Hono API at `https://api.kavtsya.com`; runs migrations as its pre-deploy step and must pass `/health` before taking traffic |
| `generate-fortunes`, `prune-push-receipts`, `prune-expired-sessions` | Cron jobs on the API image (schedules in UTC, in `.railway/railway.ts`) |
| `database-backup` | Nightly PostgreSQL archive to private R2 storage on its dedicated `ops/backup/Dockerfile` image |

For deletion requests by email, follow the [account support runbook](account-support.md).

## Shipping code

Merge to `main`. Railway rebuilds the services whose watch paths changed, once
the commit's GitHub checks pass. A failing migration stops the deploy and the
previous version keeps serving. A failed or skipped deploy opens a
`railway-deploy` issue for its service, which closes on the next successful
deploy. A commit that touches none of the service's files does not close it.

### A skipped deploy

Railway waits for every GitHub check suite on the commit, not only `ci`
([docs](https://docs.railway.com/deployments/github-autodeploys)), so an
unrelated failure such as a Dependabot job skips the deploy. The commit status
then says `Skipped - CI check suite failed`, and
`railway deployment list -s <service> --json` shows it as `skippedReason`.

If `ci` passed on `main`'s latest commit, deploy it by hand, once per service:
`railway redeploy -s <service> --from-source`. If `ci` failed, fix `main`
instead. We keep the gate because it also stops two PRs that pass alone but
break together (#356).

### Refreshing Debian packages

When a Debian advisory or scan identifies a fix available for a package in the
API image, increment `DEBIAN_SECURITY_REFRESH` in the Dockerfile and merge the
change. Never lower it: an old number can bring its old cached layer back. The Dockerfile is covered by `/apps/api/**` in the Railway watch paths,
so the bump alone triggers the build. With an unchanged base image, the bump
reruns the runtime upgrade and lets the dependency build reuse its cache.
Without a bump, a build can reuse an older upgrade layer. A fresh run applies
the updates available at build time, so two builds of one commit can differ.
(Checked on 2026-12-22 against the repository config, the
[Railway watch path docs](https://docs.railway.com/builds/build-configuration#configure-watch-paths)
and the [Docker build argument docs](https://docs.docker.com/reference/dockerfile/#impact-on-build-caching).)

In the build log, find the `RUN apt-get update && apt-get upgrade` step.
`CACHED` means Docker reused the layer. A fresh run shows APT fetching package
indexes and reporting its upgrade result, which can be zero upgrades.

After each deploy, rescan the Railway-built image or verify the flagged packages
on the deployed API. From the linked production environment, run
`railway ssh -s api -- dpkg-query -W <package>` for each flagged package and
compare the installed version with the Debian advisory's fixed version.
Record the deployment commit, scan or package-version results, and the upgrade
step from the build log for a refresh deploy. Local build logs show cache
behavior. The Railway build log and deployed package evidence are the
maintainer's verification. (SSH command options checked with
`railway ssh --help` on CLI 5.77.0, 2026-12-22.)

To read one service's deploy state, `railway service status -s <service> --json`
gives its status and `railway deployment list -s <service> --limit 1 --json` its
commit. Region, cron schedule and image digest are only in `railway status --json`.
(Checked on 2026-11-30 with Railway CLI 5.77.0 against `database-backup`.)

### Verify obsolete password removal (maintainer)

After the deploy that applies `0019_clear_account_passwords.sql`, verify it on
the production database using only these aggregate and migration queries.

```sql
select count(*) as remaining_passwords
from "account" where "password" is not null;

select name, applied_at from schema_migrations
where name = '0019_clear_account_passwords.sql';
```

Expect a count of zero and one migration row. Record the deployment commit,
count, migration name and `applied_at` on #565. Keep password
values out of verification output. An application rollback cannot restore the
cleared passwords. Backups taken before the migration can retain them until expiry.

## Changing infrastructure

Edit `.railway/railway.ts`, then from the repo root:

```bash
railway config plan    # read-only diff against the linked environment
railway config apply   # applies after confirmation
```

Railway doesn't read `.railway/` during deploys — an edit takes effect only
when applied. Never change service settings in the dashboard; the next apply
reverts them.

Re-run `railway config plan` after every apply until it reports no changes:
on 2026-10-10 the first apply created the database in the default region
(US East) despite `region`, and skipped `checkSuites` on new services; a second
apply fixed both. For an apply that needs confirmation, pin the reviewed plan:

```bash
railway config plan --out plan.json
railway config apply --plan plan.json
```

Run `plan` from a checkout of `origin/main`: it reads `.railway/railway.ts` from
the current checkout, so a feature branch plans its own, possibly older, file.
`apply --plan` applies the pinned file without re-reading it. Without a terminal,
such as an agent's shell or Claude Code's `!` prompt, `apply` refuses until given
`--yes`. Add it only after the maintainer has reviewed that plan. (Seen on
2026-11-28 with Railway CLI 5.71.0; `--plan` and `--yes` re-checked with `--help`
on 5.77.0, 2026-11-30.)

A custom domain can't be declared until it exists. Attach a new one only after
the API passes its security review, and don't publish it or point a build at it
before then. Create it with `railway domain <API_DOMAIN> -s api --port <API_PORT>`
(both values from the file), add the DNS records it prints (see DNS below), then
declare it in `domains`. To take it down, run
`railway domain delete <API_DOMAIN> -s api`, remove it from `domains`, and
delete its Cloudflare records. (Checked on 2026-10-12 with Railway CLI 5.64.2:
`--help` for both commands, and `config plan` reported no changes once the live
domain was declared.)

## Secrets

Secrets are set once with the CLI and stay on Railway; the IaC file only marks
them `preserve()`. `--stdin` keeps values out of shell history:

```bash
openssl rand -base64 32 | railway variable set BETTER_AUTH_SECRET --stdin -s api
openssl rand -base64 32 | railway variable set QR_TOKEN_SECRET --stdin -s api
pbpaste | railway variable set ANTHROPIC_API_KEY --stdin -s generate-fortunes
pbcopy < /dev/null   # clear the clipboard
```

`--stdin` takes exactly one `KEY`, and typing a value followed by Ctrl-D does not
work from Claude Code's `!` prompt, so copy the secret and pipe `pbpaste` as above.
Set a non-secret value, such as a bucket name or endpoint, as `KEY=VALUE`.
(`--stdin` usage checked with `--help` on Railway CLI 5.77.0, 2026-11-30; the `!`
prompt behaviour seen on 2026-11-28.)

Set the variable first, then seal it in the Railway dashboard. A sealed value
reads as empty in both `railway variable list --json` and `railway run`. Validate
the secret before sealing it, or rely on a boot-time check in the deployed
service. On 2026-12-14, Railway CLI 5.77.0 showed no sealing flag in
`railway variable set --help` and returned empty values through both read paths.

Rotating `BETTER_AUTH_SECRET` signs everyone out; rotating `QR_TOKEN_SECRET`
invalidates QR codes for at most one TTL.

### Email sign-in

Set `NODE_ENV=production` on the API and configure both sender variables
on Railway's `api` service:

- `RESEND_API_KEY` is the Resend API key. Add it in the Variables tab and
  choose **Seal** from its menu ([Railway Variables](https://docs.railway.com/variables#sealing-a-variable),
  checked 2026-12-12).
- `SIGN_IN_EMAIL_FROM` is the sender line on a domain verified in Resend,
  for example `Кавця <login@auth.kavtsya.com>` (Resend docs, checked 2026-12-12).

Production requires both variables. Outside production, leaving both unset
makes the API print sign-in codes to its console. The IaC file uses
`preserve()` for both values so they stay on Railway
([Railway IaC](https://docs.railway.com/infrastructure-as-code#import-an-existing-project),
checked 2026-12-12).

For App Review, set both `REVIEW_SIGN_IN_EMAIL` and `REVIEW_SIGN_IN_CODE`
or leave both unset. Use a dedicated account and keep its eight-digit code
secret. No mail goes to this address. Remove the pair when review ends.
The API refuses to start while the code has any other length.

For local Maestro runs, export the same eight-digit `DEV_SIGN_IN_CODE` in the
shells running the API and `apps/mobile/.maestro/capture.sh`. It overrides
every code, including the review code. Never set it in production. The API
refuses to start there if it is present.

### Native sign-in

Leave a provider's variables unset to hide its button. Set each group
together on Railway’s `api` service. Enable Apple before Google in production.

- Apple uses `APPLE_TEAM_ID`, `APPLE_KEY_ID` and `APPLE_PRIVATE_KEY`. Seal the
  private key. Paste the full .p8 PEM with real newlines or literal `\n`.
- Google uses `GOOGLE_WEB_CLIENT_ID` and `GOOGLE_IOS_CLIENT_ID`. Both are
  OAuth clients in the Google Cloud project `kavtsya`, owned by
  `hello@kavtsya.com` (see [DNS](#dns)). Its consent screen is External and
  in production, and asks only for `openid`, `email` and `profile`. The project
  also holds one Android client (package `com.kavtsya.app`) per SHA-1 that
  signs an installed build: the EAS upload key, for preview APKs, and each
  key Play signs with, for installs from Play. Play's quantum-ready signing
  uses three keys: the previous classical key for Android 16 and lower, and a
  new classical key plus a post-quantum key for Android 17 and higher. Play
  Console (Protected with Play → Manage Play app signing) shows only the new
  pair. Read the previous key's SHA-1 from a Play-installed APK with
  `apksigner verify --print-certs --max-sdk-version 36` (plain `verify` fails
  on the post-quantum block). Each key upgrade adds keys, so add an Android
  client per new SHA-1 and keep the old ones. A missing client makes Google
  sign-in fail on Android with `DEVELOPER_ERROR`. Sentry then gets an event
  tagged with the provider and code `10`; `adb logcat -d | grep GetTokenResponseHandler`
  shows Play services' reason. On 2026-12-17 an API 35
  emulator was refused until the previous key had a client (#26). Google asks
  for all three fingerprints
  ([Play App Signing](https://support.google.com/googleplay/android-developer/answer/9842756),
  read 2026-12-17).
  The apps take the IDs from the `EXPO_PUBLIC_` copies in the EAS environments
  (see [Profiles and versions](#profiles-and-versions)).

Check `GET /api/sign-in/providers` after deployment.

### Deletion records

The API writes the id of every deleted account to its own private R2 bucket,
so that a restored backup cannot bring the account back
([ADR 0014](adr/0014-account-deletion-anonymize-not-cascade.md)). Production
does not start without the four variables below, and Railway then keeps the
previous version serving. Set them before merging the change that needs them.

1. Create a **private** bucket `kavtsya-deletions` with **EU jurisdiction**.
   Keep `r2.dev` and custom-domain access disabled. A separate bucket keeps the
   API's token away from the database backups, because R2 has no write-only
   token ([R2 tokens](https://developers.cloudflare.com/r2/api/tokens/), read
   2026-12-24).
2. Set a lifecycle rule for prefix `deletions/` to expire objects after
   **60 days**. A record has to outlive every backup made before the deletion,
   so keep this well above the backups' 30 days.
3. Create two tokens scoped to this bucket: **Object Read & Write** for the API,
   and **Object Read-only** for recovery. Keep the second off Railway.
4. Set `DELETIONS_R2_BUCKET`, `DELETIONS_R2_ENDPOINT_URL`
   (`https://<account-id>.eu.r2.cloudflarestorage.com`),
   `DELETIONS_R2_ACCESS_KEY_ID` and `DELETIONS_R2_SECRET_ACCESS_KEY` on the
   `api` service, then seal the secret.
5. After the deploy, delete a throwaway account in the app and check that its
   object appears under `deletions/`.
6. Once the new version is live, the old one has stopped and no
   `database-backup` run is active, start a new one with `railway cron run
   --service database-backup` and record its key on #310 as the **earliest safe
   backup**. A run that began before that does not count, even if its key is
   later. Accounts deleted before the deploy have no record, so an older backup
   would bring them back for good. Those backups expire about 31 days after the
   deploy. Before rolling the API back to a version without deletion records,
   mark the recorded key on #310 as void: no backup is safe to recover from
   until records work again and this step is repeated.

## DNS

`api.kavtsya.com` is a CNAME in Cloudflare to the target Railway shows for the
custom domain, set to **DNS only** (grey cloud). Proxying it through Cloudflare
would replace the client IP that Railway passes in `X-Real-IP`, and the auth
rate limiter would see Cloudflare's addresses instead of users.
Keep the `_railway-verify.api` TXT record Railway prints alongside it; the
certificate isn't issued until it resolves (observed 2026-10-12).

Mail for `kavtsya.com` arrives through Cloudflare Email Routing: `hello@` and
`social@` forward to the project Gmail account, which is never published.
Keep the three `route*.mx.cloudflare.net` MX records, the SPF TXT and the
`cf2024-1._domainkey` DKIM record.

Agents read the account through the Cloudflare MCP server (the `cloudflare`
plugin in `.claude/settings.json`). The maintainer signs it in with read-only
scopes: on 2026-11-04 it listed the zone's DNS records, the routing rules and
the Workers, and a no-op DNS `PATCH` came back `403`. Every change to the
account (DNS, routing, Workers, deploys) is the maintainer's to approve and
run.

`hello@kavtsya.com` is also a Google Account, "Kavtsya Ops", created
2026-12-16 with 2-Step Verification and a recovery phone. It owns the Google
Cloud project behind Google sign-in and is the user support email that
Google's consent screen shows. Its sign-in codes arrive through the routing
above, so keep the `hello@` rule.

## Website (Cloudflare Workers)

The public pages for the app stores
([ADR 0020](adr/0020-web-astro-on-cloudflare-workers.md)) are a static Astro
build in [`apps/web`](../apps/web), served by the Worker `kavtsya-web` at
`https://kavtsya.com`. The URLs to enter in the store consoles (#65):

| Store field | URL |
|---|---|
| Privacy policy | `https://kavtsya.com/privacy/` |
| Account deletion | `https://kavtsya.com/delete-account/` |
| Support | `https://kavtsya.com/support/` |

In **Workers & Pages → kavtsya-web → Settings → Build → Build watch paths**,
set **Include paths** to these two repository-relative patterns and leave
**Exclude paths** empty:

- `apps/web/*`
- `packages/shared/design-tokens.json`

Cloudflare's [directory wildcard](https://developers.cloudflare.com/workers/ci-cd/builds/build-watch-paths/)
covers nested files. The shared token file is a separate input to the site build.

Workers Builds deploys from `main` with root directory `apps/web`. It runs
`pnpm install --frozen-lockfile && pnpm build`, then `npx wrangler deploy`,
and installs the whole workspace. After a site change, open the Cloudflare
check on the merge commit. In the Worker's **Builds** tab, confirm that the
same commit deployed successfully from a push, then check the changed page on
`https://kavtsya.com`.

If the merge has no Cloudflare check or build, open GitHub's
[Installed GitHub Apps](https://github.com/settings/installations) as the
repository owner. Select **Configure** beside **Cloudflare Workers & Pages**
and check that **Repository access** includes `git-sparrow/kavtsya`.
Restoring access can be tested with the next merge that changes a watched path.
A dashboard retry can publish the site while investigating, but its build
source cannot confirm push delivery.

[`apps/web/wrangler.jsonc`](../apps/web/wrangler.jsonc) is the config. Its
`routes` entry makes `kavtsya.com` a Worker Custom Domain. `wrangler deploy`
attaches it, and Cloudflare creates the proxied DNS record and the certificate.
Never add an `A`, `AAAA` or `CNAME` record for the apex by hand. Cloudflare's
docs say a Custom Domain can't be created on a hostname that already has a
`CNAME`. In a non-interactive run such as Workers Builds, Wrangler sends
`override_existing_dns_record: true` instead of prompting, so another existing
apex record may be replaced without warning (unverified against the API). The
apex coexists with the MX, SPF and DKIM records above, and nothing here touches
`api.kavtsya.com`, which stays DNS only.

`workers_dev` and `preview_urls` stay on, written out so Wrangler stops warning
about the defaults. Wrangler 4.158.0 defaults `workers_dev` to false once a
`routes` entry exists, so `workers_dev: true` is what keeps
`kavtsya-web.olek-horob.workers.dev` alive. That address serves the same files,
which is the way to check a build when the apex fails. The pages hold no
per-user data, so a second hostname leaks nothing. Turn both off only if search
engines start listing the duplicate address.

To roll back a bad release, open the Worker's **Deployments** tab and roll back
to the previous version, or run `npx wrangler rollback`. To take the apex down,
delete the Custom Domain in the Worker's dashboard settings. Removing the
`routes` entry from the config does not detach it, because Wrangler 4.158.0
calls the Custom Domains API only when the config lists at least one custom
domain (`publishCustomDomains`, which runs only when
`customDomainsOnly.length > 0`). The Advanced Certificate it created stays until
deleted under SSL/TLS.
(Checked on 2026-11-07 against Cloudflare's Custom Domains, Workers Builds
configuration, Rollbacks and Version URLs pages, and against
`getSubdomainValues`, `publishCustomDomains` and the `isTTY` branch in
`apps/web/node_modules/wrangler/wrangler-dist/cli.js`, Wrangler 4.158.0.)

## Backups

Production activation requires every receipt in the maintainer procedure below.
Keep the `database-backup` service unable to run until its public disclosures are
published. Merging the IaC does not apply it.

The `database-backup` service runs daily at **02:00 UTC**. Its dedicated
[`ops/backup/Dockerfile`](../ops/backup/Dockerfile) contains PostgreSQL 18 clients
and Debian's `awscli`, separate from the API image. The job uploads a custom
archive under a unique `postgres/` key after checking its archive inventory,
then verifies the remote size. Single-object uploads are limited to 5 GiB.
A larger database needs a reviewed multipart implementation before reaching
that limit. The job has a 30-minute limit and a 10-second termination grace.
Temporary files have private permissions and are removed on exit or handled
termination. A forced kill depends on Railway disposing of the container.

The snapshot includes personal data and auth records except `session` rows.
Active and expired sessions, including their IP addresses and user agents, are
omitted. Users must sign in again after recovery. Other auth tables are retained.
The snapshot does not provide point-in-time recovery, database roles, or
infrastructure recovery, and can miss changes since the last successful run.
No application-layer `age` encryption is implemented. R2 encrypts data in transit
and at rest. Anyone with object read access can restore the archive.

### Activate backups (maintainer)

1. Check the live database major inside its private-network service. From the
   linked production project, open `railway ssh -s postgres`, then run this in
   the remote shell, with tracing disabled:

   ```bash
   set +x
   PGPASSWORD="$POSTGRES_PASSWORD" psql --host=127.0.0.1 \
     --username="$POSTGRES_USER" --dbname="$POSTGRES_DB" --no-psqlrc \
     --set=ON_ERROR_STOP=1 --command='SHOW server_version;'
   ```

   `railway ssh` needs an SSH key registered with Railway first
   (`railway ssh keys add` or `railway ssh keys github`); without one it fails
   with "No registered SSH keys found" (seen on 2026-11-28). The service image
   tag in `railway status --json` (`postgres-ssl:18` on 2026-11-28) is a weaker
   signal than this query. The job's `version` stage is the backstop: it compares
   `server_version_num` with its client and fails a mismatch before dumping.
   The password is read from the official image's environment, never passed in
   arguments. Record the server major on #310. The image's preflight refuses a
   different major. Match the client image and isolated restore target to the
   actual major before activation. The production execution receipt is required.
2. Enable R2 in the Cloudflare Dashboard before creating a bucket. A read-only
   account check on 2026-11-12 returned `403`, code `10042`, asking to enable R2.
   Create a **private** bucket, preferably with **EU jurisdiction**. Keep both
   `r2.dev` and custom-domain public access disabled. Create two bucket-scoped
   credentials: **Object Read & Write** for the job and **Object Read-only** for
   archive download and drills. Store them separately. Read & Write also permits
   object deletion, so this is not immutable storage. Keep the job credential
   off the API and other jobs, and the read credential off Railway.
3. Set a lifecycle rule for prefix `postgres/` to expire objects after **30 days**.
   Record the accepted rule and bucket jurisdiction on #310. Lifecycle deletion
   is asynchronous. Thirty days is the expiration setting, not an exact physical
   deletion deadline. No backup script deletes remote objects.
4. Publish the privacy policy and account deletion disclosure at activation,
   before attaching a source or cron schedule to a credentialed backup service.
   Disclose the processor and location, retained contents and session exclusion,
   30-day expiration setting and asynchronous deletion, restricted recovery use,
   and the recovery prerequisites below. Verify both public pages serve that
   wording before continuing. Describe the activation accurately without claiming
   that a production backup or recovery receipt already exists.
5. Bootstrap the service without a source if it does not exist:
   `railway add --service database-backup`. Do not pass `--repo` or `--image`.
   Confirm it has no source or deployment before supplying its preserved variables
   through the Secrets procedure above: `R2_BUCKET`, `R2_ENDPOINT_URL`,
   `AWS_ACCESS_KEY_ID`, and `AWS_SECRET_ACCESS_KEY`. The last two take the job
   credential's (Object Read & Write) **Access Key ID** and **Secret Access Key**
   from R2; the `AWS_` names are what the AWS CLI reads, not AWS credentials.
   Withhold the final secret until the disclosures in step 4 are live. Missing configuration makes the job
   exit before connecting to the database. The empty service supplies an existing
   home for `preserve()` values without relying on new-service preservation.
   Use `https://<account-id>.eu.r2.cloudflarestorage.com` for an EU-jurisdiction
   bucket, or the account endpoint without `.eu` for the default jurisdiction.
   Review `railway config plan` for the source, dedicated Dockerfile, database
   reference, region, and cron schedule, then apply the pinned reviewed plan.
   Re-plan until no changes remain. Record the live bootstrap, plan, and apply
   receipts on #310. Scan the actual Railway-built backup image and record the
   image identity and scan result before accepting activation.
6. Trigger a run with `railway cron run --service database-backup`, then inspect
   `railway cron list --service database-backup` and the service logs. Record the
   run, sanitized `backup complete key=... bytes=...` line, private object status
   and size, and lifecycle rule on #310. Download that object with the separate
   read credential and complete the isolated drill below. Record its output and
   schema revision. A local stand-in does not prove R2 authentication, permissions,
   jurisdiction, lifecycle, Railway builds, or scheduling.
7. After the first scheduled run, record a second object and run receipt.
   Assign a daily operator to check by 02:45 UTC for a new verified object and
   successful run, including days with no run. Investigate missing objects,
   nonzero exits, or skipped runs immediately. Railway skips a cron run while
   its preceding run is active, so failed-deploy alerts alone are insufficient.
   Record the assigned operator and a demonstrated missed-run check on #310.

### Verify a downloaded archive

Use a trusted machine with Docker, the AWS CLI, enough private disk space, and
this checkout at the snapshot's schema revision. Keep archives outside the repo.
Run the following in Bash in a real terminal: the hidden `read -s` prompts do not
work from Claude Code's `!` prompt. Enter the separate Object Read-only
credentials at hidden prompts. Set `R2_ENDPOINT_URL`, `R2_BUCKET`, and `BACKUP_KEY` to the
nonsecret endpoint, bucket, and chosen object key before running:

```bash
set +x
umask 077
backup_download_dir=$(mktemp -d)
read -r -s -p 'Read-only Access Key ID: ' AWS_ACCESS_KEY_ID
printf '\n'
read -r -s -p 'Read-only Secret Access Key: ' AWS_SECRET_ACCESS_KEY
printf '\n'
export AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY
unset AWS_SESSION_TOKEN
AWS_DEFAULT_REGION=auto AWS_EC2_METADATA_DISABLED=true AWS_PAGER= \
  AWS_CONFIG_FILE=/dev/null AWS_SHARED_CREDENTIALS_FILE=/dev/null \
  aws --endpoint-url "$R2_ENDPOINT_URL" s3api get-object \
  --bucket "$R2_BUCKET" --key "$BACKUP_KEY" "$backup_download_dir/database.dump"
unset AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY
ARCHIVE_FILE="$backup_download_dir/database.dump" bash scripts/backup/restore-drill.sh
```

Credentials travel in the child environment, never in command arguments. Clear
them if a command is interrupted. The drill constructs a unique PostgreSQL 18
container with no network, host ports, or host mounts. It restores to an empty
database, checks migration inventory, tables, foreign-key validation, ledger
membership, and the ledger's canonical negative-balance query, then removes its
exact container and volume on exit or handled termination. It never accepts a
destination URL. Compare the printed counts with independent expectations from
the snapshot's time. Archive inventory and matching size alone do not prove
recovery. Delete the local archive according to the incident's handling rules.
If forcibly killed, remove only this task's `kavtsya-restore-*` container and volume.

For local verification and CI, run `bash scripts/backup/integration.sh`. It builds
the backup image, runs the app's migration SQL on a disposable database, uploads
synthetic Ukrainian data with the real AWS CLI to a local TLS S3 stand-in, and
restores the uploaded bytes. It then deletes an account after the backup and
repeats that deletion on the restored copy. It checks UTF-8 data, session exclusion, the ledger,
foreign-key enforcement, and sequence state. Every resource has a unique task
name. This command never contacts R2 or a production database.

### Prerequisites for recovery after data loss

Stop application and cron writes before selecting an archive. Identify the lost
time interval and complete the isolated drill, comparing counts and migration
inventory with the incident's expected state. Never overwrite the live database
to test a restore.

A restored snapshot brings back accounts deleted after it and café-news consent
withdrawn after it. **Keep any recovered database offline** until the deletions
are repeated on it. Use a trusted machine with a checkout of `main`, in Bash:

1. Choose an archive no older than the earliest safe backup recorded on #310
   ([Deletion records](#deletion-records), step 6). Never recover from an older
   one, or while that key is void.
2. Export `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD` and `PGDATABASE` for a new,
   empty database that nothing else uses. `PGHOST` must be a host name or an IPv4
   address, because step 4 builds a URL from it. Check the target the first command
   prints. The second restores the archive and, only if that succeeds, marks the
   database as restored. `repeat-deletions` refuses an unmarked database, so
   never set the mark any other way.

   ```bash
   unset PGHOSTADDR PGSERVICE
   psql --no-psqlrc --command='select current_database(), inet_server_addr()'
   ```

   ```bash
   pg_restore --dbname="$PGDATABASE" --no-owner --no-privileges \
     --single-transaction --exit-on-error "$backup_download_dir/database.dump" &&
     psql --no-psqlrc --set=ON_ERROR_STOP=1 --set=key="$BACKUP_KEY" <<'SQL'
   select format('alter database %I set kavtsya.restored_from = %L',
                 current_database(), :'key') \gexec
   SQL
   ```

3. With the read-only token for the [deletion records](#deletion-records), entered
   as in "Verify a downloaded archive", list them, then clear the token:

   ```bash
   umask 077
   recovery_dir=$(mktemp -d)
   AWS_DEFAULT_REGION=auto AWS_EC2_METADATA_DISABLED=true AWS_PAGER= \
     AWS_CONFIG_FILE=/dev/null AWS_SHARED_CREDENTIALS_FILE=/dev/null \
     aws --endpoint-url "$R2_ENDPOINT_URL" s3api list-objects-v2 \
     --bucket kavtsya-deletions --prefix deletions/ \
     --query 'Contents[].Key' --output json > "$recovery_dir/deletions.json"
   unset AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY
   ```

4. Migrate that same database and repeat the deletions. Without `DATABASE_URL`,
   `migrate` would use the checkout's `.env`:

   ```bash
   DATABASE_URL=$(node -p 'const e = process.env, q = encodeURIComponent;
     `postgresql://${q(e.PGUSER)}:${q(e.PGPASSWORD)}@${e.PGHOST}:${e.PGPORT}/${q(e.PGDATABASE)}`') &&
     export DATABASE_URL &&
     pnpm migrate &&
     pnpm --silent --filter @kavtsya/api repeat-deletions \
       < "$recovery_dir/deletions.json"
   ```

   This repeats each deletion and turns café news off for everyone.
   It also refuses a database with sign-in sessions. Continue only when it prints
   the counts and exits 0. It is safe to run again.
5. Compare `recorded` with the number of keys in the file. Zero is right only if
   nobody deleted an account in the last 60 days. Then delete the list:
   `rm -r "$recovery_dir"`.
6. Before the database takes traffic, remove the mark:

   ```bash
   psql --no-psqlrc --set=ON_ERROR_STOP=1 <<'SQL'
   select format('alter database %I reset kavtsya.restored_from',
                 current_database()) \gexec
   SQL
   ```

`scripts/backup/integration.sh` rehearses the restore, mark and
repeat against a local stand-in.
A production recovery has not been rehearsed. It also
needs a rehearsed private-network route to restore into a separate database,
recreate roles and secrets, validate the app there, and repoint all services.
These prerequisites must pass before the maintainer can accept traffic or resume
outbound push and AI jobs. The local drill remains useful for archive validation.

Contracts checked against primary docs on **2026-11-12**:
[PostgreSQL custom dumps](https://www.postgresql.org/docs/18/app-pgdump.html),
[libpq connection services](https://www.postgresql.org/docs/18/libpq-pgservice.html),
[libpq environment variables](https://www.postgresql.org/docs/18/libpq-envars.html),
[R2 tokens and jurisdiction endpoints](https://developers.cloudflare.com/r2/api/tokens/),
[R2 lifecycle expiration](https://developers.cloudflare.com/r2/buckets/object-lifecycles/),
[R2 upload limits](https://developers.cloudflare.com/r2/platform/limits/),
[R2 data security](https://developers.cloudflare.com/r2/reference/data-security/),
[the R2 AWS CLI example](https://developers.cloudflare.com/r2/examples/aws/aws-cli/),
[AWS CLI GetObject](https://docs.aws.amazon.com/cli/latest/reference/s3api/get-object.html),
[Railway cron behavior](https://docs.railway.com/cron-jobs),
[Railway empty service creation](https://docs.railway.com/cli/add),
[Railway IaC](https://docs.railway.com/infrastructure-as-code), and the
[official PostgreSQL image environment](https://github.com/docker-library/docs/blob/master/postgres/README.md#environment-variables).
Also checked Railway CLI **5.71.0** help for `add`, `ssh`, and `cron run`, and
installed Railway SDK **3.16.0** README: `preserve()` keeps an existing value.
Those are documentation and command-shape checks. Live bootstrap, database major,
Railway-built image scan, R2 upload and restore, and scheduled-run receipts must
be recorded on #310 before activation can be accepted.

## Running the mobile app against production

```bash
cd apps/mobile
EXPO_PUBLIC_API_URL=https://api.kavtsya.com KAVTSYA_NO_PUSH=1 \
  SENTRY_DISABLE_AUTO_UPLOAD=true \
  npx expo run:ios --device --configuration Release
```

`KAVTSYA_NO_PUSH=1` is only for signing with a free Apple team; drop it once a
paid team signs the build. `SENTRY_DISABLE_AUTO_UPLOAD=true` skips the source-map
upload, without which a Release build fails when `SENTRY_AUTH_TOKEN` is unset;
such a build sends no crash reports anyway, having no DSN.

## Crash reporting (Sentry)

Decision and deny-list: [ADR 0019](adr/0019-crash-reporting-sentry.md). The app
reports only when its build has `EXPO_PUBLIC_SENTRY_DSN`.

### One-time setup (maintainer)

1. Create the Sentry organization with **Data Storage Location: EU (Frankfurt)**.
   This cannot be changed later.
2. Create one React Native project. Under Project Settings → Security & Privacy,
   keep data scrubbing on (the default) and turn on the setting that stops storing
   IP addresses. Under **Advanced Data Scrubbing**, add these rules, each
   `[Replace]` with the placeholder `[redacted]`, from the source
   `$error.value || $message || $breadcrumb.message || $breadcrumb.data.*`.
   Free text only, never `$string`: that would also rewrite the update id,
   release and Debug IDs that identify and symbolicate a report. They are the
   only scrubbing a native crash's own text gets (ADR 0019), and they mirror
   `SECRETS` in `apps/mobile/src/lib/crash-report-privacy.ts`, so change both
   together:

   | Data type | Regex (Rust dialect) |
   |---|---|
   | Email Addresses | |
   | IP Addresses | |
   | Regex Matches | `(?i)(?:[a-z][a-z0-9+.-]*://\|/)[^\s?#]*[?#]\S*` |
   | Regex Matches | `(?i)\bBearer\s+\S+` |
   | Regex Matches | `(?i)\b(?:session_token\|token\|cookie\|authorization)["']?\s*[:=]\s*["']?[^\s"',;&]+` |
   | Regex Matches | `Expo(?:nent)?PushToken\[[^\]]*\]` |
   | Regex Matches | `[A-Za-z0-9_-]{16,}(?:\.[A-Za-z0-9_-]{16,})+` |
   | Regex Matches | `[A-Za-z0-9_-]{32,}` |
   | Regex Matches | `\b[0-9A-HJKMNP-TV-Z]{4}[\s-]?[0-9A-HJKMNP-TV-Z]{4}\b` |

   The `\|` in the table is Markdown escaping: type a plain `|`.
3. Create an **Organization Auth Token**. It carries the organization and its
   region's URL, which sentry-cli uses over any configured one (`src/config.rs`,
   sentry-cli, read 2026-10-21), so the build needs no URL or org slug.
4. In each EAS environment that builds for testers (`preview`, `production`), set:

   | Variable | Visibility | Value |
   |---|---|---|
   | `EXPO_PUBLIC_SENTRY_DSN` | plain text | the project's DSN |
   | `SENTRY_AUTH_TOKEN` | secret | the Organization Auth Token |
   | `SENTRY_PROJECT` | plain text | the project slug |

   Never commit the token.

### Prove it before trusting it

Before the pilot, and again after any change to the Sentry setup (why: ADR 0019):

1. Build with EAS for a tester profile and confirm the build log shows the source
   maps and debug symbols uploaded.
2. Install it and trigger a render error on purpose, for example a temporary
   `throw` in a screen behind a test-only path. Do not ship that change.
3. In Sentry, the event must show `release` `com.kavtsya.app@<version>+<build>`,
   `ota_updates.is_enabled: false` (once EAS Update exists:
   `ota_updates.is_embedded_launch` and `expo.updates.update_id`), and a stack
   trace whose frames resolve to
   `src/...tsx` lines. Minified frames mean the upload or the Debug ID failed.
4. Check the event for anything the ADR's deny-list withholds.
5. Replace the throw with a temporary `Sentry.nativeCrash()` in
   `crash-reporting.ts` (the only file allowed to import the SDK), rebuild,
   trigger it, and relaunch the app: the native crash must arrive with a
   symbolicated native stack. Do not ship that change either.
6. Check that Sentry applies the server-side rules to a native-shaped event (a
   test checks only the patterns). `apps/mobile/test/fixtures/sentry-native-probe.json`
   is an iOS (`cocoa`) crash event that skips the app's deny-list, with a value
   for every rule planted in its exception, message and breadcrumb:

   ```bash
   cd apps/mobile
   SENTRY_DSN=<the DSN> npx sentry-cli send-event test/fixtures/sentry-native-probe.json
   ```

   In Sentry, every planted value must read `[redacted]`, and the
   `ota_updates.update_id` context must be unchanged. sentry-cli also attaches
   the sending computer's host name and OS; delete the event once checked.

   Then open step 5's native crash and check that its release, Debug IDs and
   (once EAS Update exists) the `ota_updates` context's `update_id` arrived
   intact; native crashes carry the context, not the `expo.updates.*` tags.

7. Record the event links on #217.

### After an EAS Update

When EAS Update is adopted, upload the update's source maps right after publishing.
The uploader runs locally, where the EAS secret is unreadable, and it needs the org
and project spelled out (it exits otherwise; `cli.js`, 8.31.0). Keep them in
`apps/mobile/.env.sentry-build-plugin`, which `.env.*` keeps out of git:

```sh
SENTRY_AUTH_TOKEN=<an Organization Auth Token>
SENTRY_ORG=<org slug>
SENTRY_PROJECT=<project slug>
```

Publish with the environment whose DSN the update must carry; without
`--environment`, it gets none of that environment's variables:

```bash
cd apps/mobile
eas update --branch <branch> --environment production \
  && npx sentry-expo-upload-sourcemaps dist
```

Put the command in the script that publishes updates; ADR 0019 names what
skipping it costs.

## Shipping the mobile app

The **maintainer** owns account setup, credentials, remote builds, submissions,
store rollout and physical-device checks. Agents prepare config and commands;
merging a PR does not trigger a mobile release. Run EAS commands in `apps/mobile`
([Expo monorepo guide](https://docs.expo.dev/build-reference/build-with-monorepos/),
read via the `llms.txt` index on 2026-10-14).

### Profiles and versions

[`apps/mobile/eas.json`](../apps/mobile/eas.json) defines `preview` for internal
distribution and `production` for TestFlight/Play (Android AAB). Both bundle
`EXPO_PUBLIC_API_URL=https://api.kavtsya.com`: preview uses real production data
and writes. Preview is not a store build or a staging backend.

For Google sign-in, set `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` in the EAS environment
for each profile where the feature is enabled. iOS also needs
`EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` so Expo can register the callback URL scheme
during the native build. Both values are public OAuth client IDs. An iOS build
without `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` ships without a Google sign-in
button. The API controls which sign-in providers are enabled.

Before a new marketed release, change `expo.version` in `app.json` through a PR;
leave it unchanged for replacement builds of that release. EAS owns
`ios.buildNumber` and `android.versionCode` remotely and increments them for
production builds; do not add or hand-bump them in app config. With no existing
remote/local build number, EAS initializes the first build at 1. If builds have
already been uploaded outside EAS, the maintainer first runs
`npx eas-cli@25.3.0 build:version:set` and enters each platform's last uploaded
number. ([Expo versioning](https://docs.expo.dev/build-reference/app-versions/),
read on 2026-10-14: `cli.appVersionSource: remote`, `autoIncrement: true`.)

No EAS development profile is included. `developmentClient: true` requires
`expo-dev-client`, which this app does not declare. Checked on 2026-10-14 against
[EAS profiles](https://docs.expo.dev/build/eas-json/) and the
[SDK 57 DevClient reference](https://docs.expo.dev/versions/v57.0.0/sdk/dev-client/).

### Maintainer setup and credentials

Before building, the maintainer needs an owning Expo account, a paid individual
Apple Developer team and App Store Connect app record for `com.kavtsya.app`, and
a personal Google Play developer account with an app record and the internal
testers' Google account emails (the closed test later needs at least 12). Device checks below use the maintainer’s physical iPhone, a second
physical iPhone, and separate Customer and CafeOwner accounts. Resolve the store
contact mailbox before completing store listings.

From the reviewed checkout, after `pnpm install --frozen-lockfile`:

```bash
cd apps/mobile
npx eas-cli@25.3.0 login
npx eas-cli@25.3.0 credentials -p ios
npx eas-cli@25.3.0 credentials -p android
```

The Expo project is linked by `extra.eas.projectId` and `owner` in `app.json`.
Select the paid Apple team and EAS-managed credentials. For iOS, configure the distribution certificate, provisioning profile, APNs key
and App Store Connect API key. For Android, configure the upload keystore and
Google Service Account key for Play submissions. EAS stores managed credentials
on its servers; Apple/Google accounts and store records stay in their portals.
Keep downloaded keys, service-account JSON and `credentials.json` outside the
checkout. No credentials belong in `eas.json` or PR evidence.

The Play submission key belongs to the service account `eas-submit`, in the
same Cloud project as the Google sign-in clients. It has no Cloud roles and
holds Play Console release permissions for Kavtsya only. EAS Submit accepts
only a JSON key (Expo's Android submit and `eas.json` pages, read 2026-12-16),
so EAS keeps the only copy. A non-interactive `eas submit` fails with "Google
Service Account Keys cannot be set up in --non-interactive mode" until the key
is assigned to the app's Play submissions: run the first submit interactively
and pick the uploaded key (observed 2026-12-16).

Keep `KAVTSYA_NO_PUSH` **unset** in the maintainer shell, local env files and both
EAS environments. That free-team escape hatch strips the push entitlement.
Before building, list each EAS environment's variables
(`npx eas-cli@25.3.0 env:list production`, then `preview`) and check them for
`KAVTSYA_NO_PUSH` and a conflicting `EXPO_PUBLIC_API_URL`.

Finish [Crash reporting (Sentry) › One-time setup](#one-time-setup-maintainer)
before the first `preview` or `production` build: both profiles read their
EAS environment, and without `SENTRY_AUTH_TOKEN` an iOS build fails at the
source-map upload (Android's behaviour is unverified, ADR 0019). The first
tester build's log is step 1 of "Prove it before trusting it"; the steps that
crash the app on purpose need their own builds.

EAS CLI 25.3.0 was checked with `npm view eas-cli version deprecated engines`
on 2026-10-24 (not deprecated; Node `>=22`), and each command below with its
`--help` that day. Remote credential handling was read in the
[EAS CLI reference](https://docs.expo.dev/eas/cli/) and
[eas.json reference](https://docs.expo.dev/eas/json/) on 2026-10-14.

### Preview: internal distribution

The maintainer runs these from `apps/mobile` after the account/credential setup
above. For iOS, first register each intended device with `device:create`, then
select those devices when building so the ad hoc provisioning profile includes
them. Install using the finished build’s EAS link. Android internal builds
produce an APK; install it from its EAS link on the intended Android device.

```bash
npx eas-cli@25.3.0 device:create
npx eas-cli@25.3.0 build -p ios --profile preview
npx eas-cli@25.3.0 build -p android --profile preview
```

Only devices included in the iOS ad hoc profile can install that build; adding a
device requires a rebuild or re-sign. Checked via the `llms.txt` index and
[Expo internal distribution](https://docs.expo.dev/build/internal-distribution/)
on 2026-10-14. These previews still access the production API.

### iOS: build, TestFlight, device pass

The maintainer runs these separately; replace the ID with the successful iOS
production build's ID, so submission cannot accidentally select a preview build:

```bash
unset KAVTSYA_NO_PUSH
npx eas-cli@25.3.0 build -p ios --profile production
npx eas-cli@25.3.0 submit -p ios --profile production --id IOS_BUILD_ID
```

`submit.production.ios.ascAppId` in `eas.json` names the App Store Connect app,
created by hand so its primary language and SKU are chosen rather than defaulted;
the submit prompt only selects credentials. `ios.config.usesNonExemptEncryption:
false` in `app.json` is the maintainer's export-compliance answer (standard HTTPS
and the iOS Keychain only), so builds skip that prompt; revisit it before adding
any other encryption. After Apple processes the upload, add the maintainer as a
TestFlight internal tester and install that build on the physical iPhone.
Submission uploads the binary; it does not publish an App Store release.
([Expo iOS submit](https://docs.expo.dev/submit/ios/), read on 2026-10-14.)

For the device pass, the maintainer operates both their iPhone **A** and the
second iPhone **B**. Install the same production TestFlight build on both phones.
The Apple ID used for TestFlight on B must be an App Store Connect user on the
team with access to this app, invited to its internal testing group. Both
phones run against production; the Customer QR is a live, rotating token.

If someone else operates B, add their Apple ID as an App Store Connect user with
app access for internal testing, or distribute through an external testing group,
which requires TestFlight Beta App Review. These tester requirements were checked
against [Apple internal testers](https://developer.apple.com/help/app-store-connect/test-a-beta-version/add-internal-testers/)
and [external testers](https://developer.apple.com/help/app-store-connect/test-a-beta-version/invite-external-testers/)
on 2026-10-14.

Decide the push-check path before starting. Steps 4–8 (campaigns are sent in
steps 5, 7 and 8) need three things; without all of them, record the push check
as a gap up front and skip steps 4–8:

- **Explicit maintainer approval of a deliberate production Plan change** for the
  test Café created in step 1. A campaign needs a Pro Café, new Cafés start
  Free, and in v1 only the Platform changes a Plan, by hand in the database.
- The serving `api` deployment includes #350 (sign-out releases the device's
  push token): take its commit from the Railway dashboard's active `api`
  deployment, and the merge commit of #350 from
  `git log origin/main --grep '#350' --format=%h`.
- The TestFlight build on A includes #350: take its commit from
  `npx eas-cli@25.3.0 build:view <build ID>`.

For each, `git merge-base --is-ancestor <#350 commit> <that commit>` must
succeed.

Keep that Café dedicated to the test accounts: a campaign reaches **all** its
recently active, consenting Customers with active device tokens. Each send,
even one that reaches nobody, uses the Café's single campaign for that Business
day, so a failed send is retried on the next Business day. Never send this test
from any other live Café.

After step 3 and before step 4's sign-ins, the maintainer makes the Plan change.
The app reloads a Café's Plan at sign-in and whenever Home regains focus, so a
CafeOwner already on «Розсилка» sees the Free offer until they return to Home.
Use `railway connect postgres` (needs `psql` installed locally; unverified) and
find the Café by its CafeOwner's email:

```sql
select c.id, c.name, c.plan from cafes c
  join "user" u on u.id = c.owner_user_id where u.email = '<CafeOwner email>';
update cafes set plan = 'pro' where id = '<that id>';
```

The `select` must return exactly one row, and the `update` must report
`UPDATE 1`. When the test Café no longer needs campaigns, revert it with
`update cafes set plan = 'free' where id = '<that id>';`.

The maintainer performs these steps:

1. On **A**, create/sign in to the **CafeOwner** account and register a Café.
   On **B**, create a new, separate **Customer** account and display its live QR.
   Leave café news consent off and do not grant notification permission on **B**.
   Record the Customer’s starting balance on B.
2. On **A as CafeOwner**, on a fresh install, open the scanner and record both
   Ukrainian permission texts: the app's own screen, then the iOS alert. Scan
   B’s Customer QR and verify a successful Purchase; on **B as Customer**, verify
   the balance rises by one Зернятко. B's app replaces a used QR within seconds
   (#375), so the duplicate check scans a screenshot: just before the first
   scan, take a screenshot of B's QR, then within a minute of it (the token
   expires about 90 seconds after it appears) open that screenshot on **B** and
   on **A as CafeOwner** scan it again. Verify duplicate rejection («Код уже
   використано»); on **B as Customer**, verify no second balance increase.
   When the café-news consent card appears on **B** after the first Purchase,
   decline it. This leaves account-level consent off; step 4 enables it on A.
3. Record HTTP `201` then `409` evidence for A’s scan requests as well as the
   visible results. A release build shows no status, so read Railway's HTTP
   logs for the minutes of the scans and record only time, method, path and
   status (the lines also carry IP addresses and user agents):

   ```bash
   railway logs --http -s api --since <ISO start> --until <ISO end> \
     --filter '@path:/api/purchases'
   ```

   Flags checked with `railway logs --help` (CLI 5.71.0, 2026-10-26); the
   output is unverified. If the logs no longer cover the scans, record the
   assertion as a gap rather than inferring it from screens.
4. For the push check, **sign out on both phones**. On **A**, sign in to the same
   **Customer** account used on B for the scan. On **B**, sign in to the
   **CafeOwner** account used on A. On **A as Customer**, enable café news consent
   and OS notifications; push-token registration must happen on **A**, the
   intended receiving device. Stay on the app's home screen for about 15 seconds
   so the registration finishes.
5. With the app still open on **A**, on **B as CafeOwner** send one test campaign
   from the **same test Café created in step 1**, where the Customer earned
   their Purchase. Confirm the notification shows on **A** as a banner while the
   app is in the foreground and stays in Notification Center (#418).
6. Steps 5, 7 and 8 each need their own Business day (one campaign per Café per
   Business day), so they run on consecutive days. Record the result line the
   campaign screen shows after each send; a release build shows no HTTP status.
   **Day N**, after the step-5 send: on **A as Customer**, online and with café
   news on, tap «Вийти» in Settings.
7. **Day N+1:** on **B as CafeOwner**, send from «Розсилка». Expect «Поки нема
   кому…» (0 recipients), and nothing arrives on **A**.
8. On **A**, sign back in as the same Customer, **without opening Settings**,
   wait on the app's home screen for about 15 seconds.
   **Day N+2:** on **B**, send again. Expect «1 гість отримає повідомлення», and
   the notification arrives on **A**.

Record the build ID/status, paid signing team confirmation, TestFlight version
and build number, both device/iOS versions, sanitized screenshots or notes for
each step, HTTP evidence, A’s push receipt (or gap) and the result lines of
steps 5, 7 and 8 in the release handoff.
The agent reads no production data; never attach passwords, cookies, QR tokens,
member codes, push tokens or customer records.

### Android: build and internal testing

The maintainer builds a production AAB, then submits that exact build:

```bash
npx eas-cli@25.3.0 build -p android --profile production
npx eas-cli@25.3.0 submit -p android --profile production --id ANDROID_BUILD_ID
```

The submission profile uploads to **internal testing as a draft**; the first
submission creates the app's first internal-testing release. Internal testing
can start before the store listing and app setup are complete; promoting to
production cannot. In Play Console, create a tester email list (internal testing allows up to 100
testers per app), select it on the internal test's Testers tab, roll out the
draft release and send testers the test link. Internal testers cannot find the
app by searching Google Play. After the first publish of any test type, the link
can take several hours to reach testers; later bundles arrive within minutes.
([Expo Android submit](https://docs.expo.dev/submit/android/) and
[Google internal testing](https://support.google.com/googleplay/android-developer/answer/9845334),
read on 2026-10-20.)

Report the AAB build ID, versionCode, the internal release's rollout date, and
one tester device (model and Android version) that installed the build from the
test link and signed in. Record pending Play Console setup as a gap.

To check a Play build on an emulator, use a Google Play system image and boot it
writable (`.claude/rules/argent.md`). The maintainer signs in to the Play Store
on it, then gives you the internal test's link from Play Console. Keep that
link out of this public repo. The `play.google.com/apps/testing/<package>` URL
does not opt in to an internal test: on 2026-12-17 it showed "App not
available" while the internal test's own link worked.

### Android: closed test before the public release

Not part of the internal-testing pass. A personal Play developer account needs a
closed test before it can apply for production access, so start it early enough
for the public release date. From the uploaded bundle, create a **closed
testing** track and select or promote that bundle into its release. If the API
upload is unavailable, download the AAB from that EAS build and upload it
manually to the closed track. Complete review/rollout, configure the tester list
and distribute the opt-in link. A tester already in the internal test must opt
out of it before opting in to the closed test (Google internal testing page,
read 2026-10-26). The qualifying closed-test period begins only
after the closed release is available and the tester cohort is opted in.
Do not substitute `track: beta`: Google's API documents beta as open
testing and custom names for closed tracks.
([Expo Android submit](https://docs.expo.dev/submit/android/),
[submission schema](https://docs.expo.dev/eas/json/),
[Google track names](https://developers.google.com/android-publisher/tracks),
read on 2026-10-14.)

Keep at least 12 testers continuously opted in for 14 days; recruit a few more
to absorb drop-outs.
After that period, apply for production access; elapsed time alone does not
publish the app. Checked against
[Google's personal-account testing requirements](https://support.google.com/googleplay/android-developer/answer/14151465)
on 2026-10-14. Report the AAB build ID, versionCode, actual closed-track name,
rollout/availability date, and date the qualifying 12-tester continuous opt-in
period began. Record pending review, listing/contact-email or recruitment as a
gap until the closed release is available and the qualifying cohort is opted in.
