# Runbooks

Short, step-by-step instructions for running Zappyo in production. One file, so there is one place to look
([decision 0031](./decisions/0031-phase-8-production-rules.md) section 3). The steps that write them are
P8-PL-12 and P8-BE-13; each runbook is followed once on staging by someone who did not write it.

| Runbook | Status |
|---|---|
| [Set up a server](#set-up-a-server) | Written (P8-PL-03, 2026-12-17); the script tested in Ubuntu 24.04 containers, not yet run on a real server |
| [Deploy a release](#deploy-a-release) | Written (P8-PL-06, 2026-12-17); the script tested on the production-stack check, not yet on staging |
| [Roll back a release](#roll-back-a-release) | Written (P8-PL-06, 2026-12-17); the automatic and the manual rollback tested on the production-stack check, not yet on staging |
| [Restore a backup](#restore-a-backup) (and set the backups up) | Written (P8-PL-07, 2026-12-17); the whole restore tested on one machine with `pnpm backup:check` (last test 2026-12-17), not yet on a throwaway server |
| [Rotate a secret](#rotate-a-secret) | Written (P8-BE-04, 2026-12-17; the two database passwords P8-BE-17, 2026-12-19); `ENCRYPTION_KEY` drilled locally, not yet followed on staging |
| [A dependency is down](#a-dependency-is-down) (PostgreSQL, Redis, storage, ClamAV) | Written (P8-BE-10, 2026-12-17); each outage drilled locally by integration tests, not yet on staging |
| [A build is stuck or failed](#a-build-is-stuck-or-failed) | Written (P8-BE-13, 2026-12-17); not yet followed on staging |
| [The queue is backing up](#the-queue-is-backing-up) | Written (P8-BE-13, 2026-12-17); not yet followed on staging |
| [Storage is full](#storage-is-full) | Written (P8-BE-13, 2026-12-17); not yet followed on staging |
| [Redis was lost](#redis-was-lost) | Written (P8-BE-13, 2026-12-17); not yet followed on staging |
| [A migration failed](#a-migration-failed) | Written (P8-BE-13, 2026-12-17); the failure and its repair tried with Prisma on a scratch database, not yet on staging |
| [Disable a game in an emergency](#disable-a-game-in-an-emergency) | Written (P8-BE-13, P8-PL-12, 2026-12-17); not yet followed on staging |
| [A malicious game was published](#a-malicious-game-was-published) | Written (P8-BE-13, 2026-12-17); not yet followed on staging |
| [Switch off all ads](#switch-off-all-ads) | Written (P8-BE-13, P8-PL-12, 2026-12-17); not yet followed on staging |
| [An admin lost their two-factor device](#an-admin-lost-their-two-factor-device) | Written (P8-BE-13, 2026-12-17); not yet followed on staging |
| [A suspected admin account theft](#a-suspected-admin-account-theft) | Written (P8-BE-13, P8-PL-12, 2026-12-17); not yet followed on staging |

**How to read the runbooks from "A dependency is down" on.** Commands run on the server as the deploy user
(`ssh zappyo@<server>`), from the current release folder (the `cd` line of "Roll back a release" finds it).
`deploy.sh` is `infrastructure/production/deploy.sh`; for staging write `staging` where it says
`production`. Admin screens are paths on the admin host (`/system/jobs` is
`https://admin.zappyo.games/system/jobs`); the API route behind each action is named too, with the
permission it needs, for scripts and for checking. `run-job <name>` runs one repeatable worker job once, now,
beside its schedule, which is always safe ([BE-0034](./backend/decisions/BE-0034-retention-of-inbox-items-tokens-and-running-a-job-by-hand.md)):

```bash
deploy.sh compose production run --rm --no-deps worker node dist/run-job.js <name>   # on the server
pnpm --filter @zappyo/worker run-job <name>                                           # in a checkout
```

It exits `0` when the job finished, `1` when it failed (the reason is logged), `2` for an unknown name. Three
unit tests keep these runbooks honest: every API route they name is registered
(`apps/api/src/runbooks.test.ts`), every `run-job` name is a repeatable job (`apps/worker/src/runbooks.test.ts`),
and every admin screen exists (`scripts/src/runbooks/runbooks.test.ts`).

## Set up a server

Once per server, and again after changing the script or when Cloudflare's address ranges change
([decision 0032](./decisions/0032-deploy-and-rollback-on-one-server.md)). The script is
`infrastructure/production/setup-server.sh`; it is safe to run again, and a second run changes nothing.

1. Create the server: Ubuntu 24.04 LTS or later, with a block storage volume attached (not formatted, or
   already ext4) for the game files and the worker's temp folder. Log in as root with your own SSH key.
2. On your own machine, make the deploy key: `ssh-keygen -t ed25519 -C zappyo-deploy -f zappyo-deploy`.
   Copy `zappyo-deploy.pub` and your own public key to the server (`/root/deploy.pub`, `/root/me.pub`).
3. On the server, get the repository's files (`git clone` the repository, or copy a release folder) and run:

   ```bash
   DEPLOY_AUTHORIZED_KEYS=/root/deploy.pub ADMIN_USER=<your name> ADMIN_AUTHORIZED_KEYS=/root/me.pub \
     DATA_DEVICE=/dev/disk/by-id/<the volume> infrastructure/production/setup-server.sh
   ```

   Keep the root session open, and from a **second** terminal check you can log in as `<your name>` and run
   `sudo -v`: after this run root can no longer log in over SSH.
4. Put the environment files in place from `infrastructure/production/production.env.example`:
   `/etc/zappyo/production.env` and `/etc/zappyo/staging.env`, each with its own secrets (`openssl rand -hex
   32`), `ZAPPYO_IMAGE_REPOSITORY=ghcr.io/<owner in lower case>/zappyo`, and for staging the staging values
   the file's comments name.
5. Make the two Cloudflare origin certificates ([`infrastructure/cloudflare/README.md`](../infrastructure/cloudflare/README.md)
   section 2) and save them as `origin.pem` and `origin.key` in `/etc/zappyo/tls/production/` and
   `/etc/zappyo/tls/staging/`.
6. Run the script again (same command): it sets the owners and modes of the files from steps 4 and 5
   (environment files `root:zappyo 640`, keys root-only `600`, certificates `644`).
7. In GitHub (Settings → Secrets and variables → Actions) add `DEPLOY_SSH_HOST` (the server's address),
   `DEPLOY_SSH_USER` (`zappyo`), `DEPLOY_SSH_PRIVATE_KEY` (the whole `zappyo-deploy` file) and
   `DEPLOY_SSH_KNOWN_HOSTS` (the output of `ssh-keyscan -t ed25519 <address>`, **checked** against
   `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` on the server). Optional variable: `DEPLOY_SSH_PORT`.
   Add the variable `DEPLOY_PUBLISH_IMAGES` = `true`: from the next green push to `main`, the images are
   built and pushed to GHCR (they are not pushed before, so the registry stays empty until a server exists).
   Then delete `zappyo-deploy` from your machine. In Settings → Environments, add required reviewers to
   `production` if a second person must approve each production deploy.
8. Check from a machine outside Cloudflare: `nmap -Pn -p 1-65535 <address>` shows only SSH open (80 and 443
   are filtered for everyone but Cloudflare), and `ssh -o PreferredAuthentications=password zappyo@<address>`
   is refused.
9. Deploy staging, then production ("Deploy a release"). The first deploy runs `migrate`, which creates the
   buckets and keys; then invite the first admin once per environment:
   `infrastructure/production/deploy.sh compose production run --rm migrate first-admin`
   ([BE-0036](./backend/decisions/BE-0036-the-migrate-image-prepares-storage-and-the-database.md)).
10. Set the backups up ("Restore a backup", first part) before real data arrives.

When Cloudflare changes its ranges: `pnpm proxy:cloudflare-ips`, commit, deploy (the proxy's list), then run
the script again on the server from the new release folder (the firewall's list).

## Deploy a release

Normally nothing is done by hand ([deployment.md](./deployment.md) section 7):

- **Staging:** every push to `main` whose CI passed builds the five images, pushes them to
  `ghcr.io/<owner>/zappyo/<image>:<commit>` and deploys them to staging (workflow "Deploy"), then runs the
  outside checks against the staging hosts.
- **Production:** push a release tag on a commit of `main` that is on staging and checked there:
  `git tag -a v1.4.0 <commit> -m "…" && git push origin v1.4.0`. The workflow deploys that commit's images;
  it refuses a commit that is not on `main` or whose images do not exist.
- **By hand from GitHub:** Actions → Deploy → Run workflow, choose the environment and give the full commit id.

What the deploy does on the server (`infrastructure/production/deploy.sh`, run from
`/opt/zappyo/releases/<commit>/`): pull the images, check all five exist, run the pre-deploy command
(`ZAPPYO_DEPLOY_PRE_DEPLOY`, the database dump of "Restore a backup"), run `migrate`, start the release with
`docker compose up --wait`, ask every app's readiness route, and record the result in
`/var/lib/zappyo/deploy/<project>.state` and `.history`. Settings for the workflow's deploys go in
`/etc/zappyo/deploy.env` (owned by root, one `NAME=value` per line; only `ZAPPYO_DEPLOY_PRE_DEPLOY`,
`ZAPPYO_DEPLOY_WAIT_SECONDS` and `ZAPPYO_DEPLOY_PRUNE_IMAGES` are read from it), for example the backup
command ("Restore a backup", "Set the backups up").

| Exit | Meaning | What to do |
|---|---|---|
| `0` | Deployed | Watch the logs and Sentry for a few minutes |
| `1` | Not deployed; the previous release runs (or nothing was changed) | Read the job's log: it shows `docker compose ps` and the last log lines. Fix and deploy again |
| `2` | The release failed **and** starting the previous one failed too: the site may be down | Follow "Roll back a release" by hand at once |

A `1` from the migrate step means the migration failed: the old release still runs, against a database the
migration may have partly changed. The migrate step runs as a one-off container that is removed afterwards,
so its output is in the deploy's own log, not in `docker compose logs`. Follow
["A migration failed"](#a-migration-failed) before deploying again.

By hand on the server, as the deploy user (`ssh zappyo@<server>`):

```bash
cd /opt/zappyo/releases/<commit>     # the workflow copies it; or: git archive the commit's release files here
echo "$TOKEN" | docker login ghcr.io -u <github user> --password-stdin   # a token that may read packages
infrastructure/production/deploy.sh deploy staging <commit>
infrastructure/production/deploy.sh status staging        # the state file and docker compose ps
docker logout ghcr.io
```

`deploy.sh compose <env> <arguments>` runs Docker Compose for the release that is current, with its Compose
file, tag and environment file: use it for every other task (`logs worker`, `up -d api worker proxy` after a
secret rotation, `run --rm --no-deps api node dist/reencrypt-secrets.js`). It holds the project's deploy
lock while it runs, so stop a `logs -f` before a deploy starts.

## Roll back a release

The deploy already rolls back by itself when the new release does not come up healthy. Roll back by hand
when a release is healthy but wrong (errors in Sentry, a broken page):

```bash
ssh zappyo@<server>
cd "$(grep '^current_release=' /var/lib/zappyo/deploy/zappyo.state | cut -d= -f2)"   # staging: zappyo-staging.state
infrastructure/production/deploy.sh rollback production
```

It starts the previous release (its images and its own Compose file, still on the server) and swaps
"current" and "previous" in the state file, so running it again goes forward again. It never touches the
database: migrations are backward compatible ([deployment.md](./deployment.md) section 8), so the older code
runs on the newer schema. Exit `1` means the previous release would not start and the current one was
started again; `2` means neither started: check `deploy.sh status`, the containers' logs and disk space
(`df -h`), and deploy a known good commit from GitHub (Actions → Deploy → Run workflow).

To go back further than one release, deploy that older commit from GitHub the same way; its images stay in
GHCR. A game's content is rolled back separately and at once: activate the earlier build in the admin panel.

## Restore a backup

The backups ([deployment.md](./deployment.md) section 11, [decision 0033](./decisions/0033-backups-from-one-container.md))
are age-encrypted database dumps and copies of the games and media buckets in the off-server store. Restore
when the server or its disks are lost, or the database is damaged beyond a fix. Restore into an **empty**
stack only: the restore command refuses a database that already holds tables.

`pnpm backup:check` runs these same steps on one machine, with a Garage container standing in for the
store; run it after changing anything here. **Last restore test:** 2026-12-17, `pnpm backup:check` (the
whole restore to a healthy stack took 40 s for a small stack). Not yet done on a throwaway server
(P8-PL-07, Blocked items); write the date here each time, at least every three months.

### Set the backups up (once per server)

1. **The off-server store.** An S3-compatible bucket at another provider that keeps object metadata
   (`Content-Type`, `Content-Encoding`, `Cache-Control`, `x-amz-meta-*`), with a key that can list, read,
   write and delete in that bucket only. Before relying on it, check that it keeps the headers: after the
   first backup, `rclone lsjson --metadata` of a game file in `storage/games/current/` must show its
   `content-type`, `cache-control` and, for compressed files, `content-encoding`.
2. **The age key pair, on your own machine** (never on the server): `age-keygen -o zappyo-backup.key`. It
   prints the public key (`age1…`). Keep `zappyo-backup.key` in the password manager and give a copy to a
   second person. Several public keys can be listed (separated by spaces), one per person, so either can
   restore. Losing every private key makes every backup useless.
3. In `/etc/zappyo/production.env` (and `staging.env`, with `BACKUP_S3_PREFIX=staging`) set the
   `BACKUP_*` values of `infrastructure/production/production.env.example`: `BACKUP_AGE_RECIPIENTS` (the
   public keys), `BACKUP_S3_ENDPOINT`, `_REGION`, `_BUCKET`, `_PREFIX`, `_ACCESS_KEY_ID`,
   `_SECRET_ACCESS_KEY`. `STORAGE_BACKUP_ACCESS_KEY_ID` and `_SECRET_ACCESS_KEY` are made like the other
   storage keys (`GK` + 24 hex characters, and `openssl rand -hex 32`); the next deploy's `migrate` step
   creates the key in Garage with the games and media buckets only.
4. **Keep a copy of both environment files off the server** (password manager): the restore needs the
   same `ENCRYPTION_KEY`, passwords and storage keys, because the database holds values encrypted with
   `ENCRYPTION_KEY`.
5. **The dump before every deploy.** Add this one line to `/etc/zappyo/deploy.env`:

   ```text
   ZAPPYO_DEPLOY_PRE_DEPLOY=ZAPPYO_IMAGE_TAG="$ZAPPYO_HOOK_TAG" docker compose --project-name "$ZAPPYO_HOOK_PROJECT" --project-directory "$ZAPPYO_HOOK_RELEASE_DIR" --file "$ZAPPYO_HOOK_RELEASE_DIR/docker-compose.prod.yml" --env-file "$ZAPPYO_HOOK_ENV_FILE" run --rm --no-TTY backup database
   ```

   If the dump fails, `deploy.sh` stops before anything changes.
6. **The daily backup.** As root, from the current release folder:

   ```bash
   install -m 644 infrastructure/backup/systemd/zappyo-backup@.service /etc/systemd/system/
   install -m 644 infrastructure/backup/systemd/zappyo-backup@.timer /etc/systemd/system/
   systemctl daemon-reload
   systemctl enable --now zappyo-backup@production.timer zappyo-backup@staging.timer
   systemctl start zappyo-backup@production.service      # the first run now; the first copy of the games is the longest
   journalctl -u zappyo-backup@production.service        # "backup finished", and the marker written
   ```

7. Check it: `infrastructure/production/deploy.sh compose production run --rm backup list` shows the
   dumps. The worker reports `operations.backup-stale` to Sentry when the newest good backup is over 26
   hours old; a run that starts during a deploy fails, and the next day's run catches up.

### Restore

Needs: a server set up with "Set up a server" (steps 1 to 8), the saved environment files, a private age
key, and the release to run (normally the last one deployed). Time it; the target is 4 hours
([deployment.md](./deployment.md) section 12). Commands are run as the deploy user from the release folder
`/opt/zappyo/releases/<commit>/`, with `ENV=production` (or `staging`); `dc` below stands for
`docker compose --project-name zappyo --file docker-compose.prod.yml --env-file /etc/zappyo/production.env`
with `ZAPPYO_IMAGE_TAG=<commit>` set (the project is `zappyo-staging` for staging).

1. Put the saved environment file in `/etc/zappyo/` and run the setup script again (it sets its mode).
   Copy the private key to the server for the restore only: `install -m 600 zappyo-backup.key
   /root/zappyo-backup.key` (as root).
2. Get the release's images: log in to GHCR, `dc --profile backup pull`, log out.
3. Start only the data stores: `dc up -d --wait postgres garage`.
4. See what is there: `dc run --rm backup list`. The newest daily dump is used unless you name one
   (`daily/…`, `before-deploy/…` or `monthly/…`).
5. Restore the database, as root (the key file is root's; the container still has no capabilities):

   ```bash
   ZAPPYO_IMAGE_TAG=<commit> docker compose --project-name zappyo --file docker-compose.prod.yml \
     --env-file /etc/zappyo/production.env run --rm --user root \
     --volume /root/zappyo-backup.key:/run/secrets/backup-age-identity:ro backup restore-database latest
   ```

   It refuses a database that holds tables, restores in one transaction and prints the time it took. It
   leaves out the dump's grants: the app role they name does not exist yet on a new server.
6. Prepare storage and apply any newer migrations: `dc run --rm migrate` (it creates the buckets and the
   keys, finds no pending migration if the release matches the dump, and creates the app role `zappyo_app`
   with its rights). Do not skip it: until it has run, the API and the worker cannot sign in.
7. Copy the buckets back: `dc run --rm backup restore-storage`. It copies `current` into the games and media
   buckets and never deletes; a file deleted in the 30 days before the loss is in
   `storage/<bucket>/deleted/<day>/` if you need it.
8. Start everything: `infrastructure/production/deploy.sh deploy production <commit>` (it migrates, starts
   and checks readiness, and writes the state file the backup timer reads), or `dc up -d --wait`.
9. Delete the key: `shred -u /root/zappyo-backup.key`.
10. Check: sign in to the admin panel, open a published game, check the audit log has the last entries,
    and run the outside checks against the hosts. Point Cloudflare DNS at the new server if it is a new
    one. Re-enable the backup timer (set-up step 6) on a new server.
11. Write the date and the time each step took in "Last restore test" above.

To restore only one deleted game file or build, do not restore the whole stack: copy it from
`storage/games/current/` or `storage/games/deleted/<day>/` with rclone and the store's key.

## Rotate a secret

Rotate a secret on a schedule you choose, when someone who knew it leaves, and at once when it may have leaked
(it was in a log, a screenshot or a commit). Do it on staging first, then production. Production secrets live
in the server's environment file, `/etc/zappyo/production.env` (staging: `staging.env`;
[deployment.md](./deployment.md) section 6); after changing it, recreate the containers that read the
variable so they start with the new value. On the server, every `docker compose …` below is run as
`infrastructure/production/deploy.sh compose <production|staging> …` from the current release folder ("Deploy
a release"), which adds the right project, Compose file, environment file and image tag.

Make every new random value with `openssl rand -hex 32` (64 hex characters). Never paste a secret into a
chat, a ticket or a commit; never reuse one between staging and production.

### `ENCRYPTION_KEY` (TOTP secrets, secret settings, ad provider secrets)

Values are stored as `version:nonce:ciphertext:tag`, so old and new keys can work side by side
([backend security](./backend/security.md) section 5). Nobody notices the rotation; open admin previews stop
working (their tokens are derived from this key) and the admin opens them again.

1. Take a database backup (the restore runbook).
2. Write down the current `ENCRYPTION_KEY_VERSION` (say `1`) and make a new key.
3. In `.env`: set `ENCRYPTION_KEY` to the new key, raise `ENCRYPTION_KEY_VERSION` by one (`2`), and list the
   old key in `ENCRYPTION_KEYS_PREVIOUS` as `<old version>:<old key>` (`1:abc…`; several are separated by
   commas). Keep `HASH_KEY` as it is.
4. Recreate the `api` container. It now writes with the new key and still reads the old one; sign in to the
   admin panel with two-factor to check.
5. Re-encrypt every stored value: `docker compose run --rm api node dist/reencrypt-secrets.js` (in a
   checkout: `pnpm --filter @zappyo/api reencrypt-secrets`). It prints one line per encrypted column with
   `stored`, `reencrypted` and `changedMeanwhile`. It changes nothing when a value cannot be decrypted; then
   it names the column and row and exits `1`: find out which key that value needs before going on.
6. Run it again. Every column must say `reencrypted: 0` and `changedMeanwhile: 0`. (A `changedMeanwhile`
   value was saved by an admin meanwhile and is already on the new key; the second run confirms it.)
7. Remove the old key from `ENCRYPTION_KEYS_PREVIOUS` (empty it) and recreate `api`. Run the script once
   more: it reads every value with the new key alone, so `exit 0` proves nothing still needs the old one.
8. Delete every copy of the old key, except the one kept with the backups taken before step 5 (those
   backups need it).

Drilled on 2026-12-17 on a copy of the local development database (P8-BE-04): 1,225 TOTP secrets and 567
pending ones moved from version 1 to 2 in step 5; step 6 and step 7 changed nothing; the old key alone could
no longer read them and the script stopped with nothing changed.

### `HASH_KEY`

Not rotated on a schedule ([decision 0031](./decisions/0031-phase-8-production-rules.md)). It keys the IP
address hashes, the anonymous voter hashes and the rate-limit subjects. If it leaks, set a new value and
recreate `api`: rate-limit counts start again, old IP hashes in the audit log no longer match new ones, and
anonymous visitors can vote once more. It must never equal an `ENCRYPTION_KEY` (production refuses to start).

### `API_INTERNAL_SECRET` (proxy, worker → API `/internal/*`)

The API accepts one value, so the proxy, the worker and the API change together. Between the first and the
last restart, the proxy's game and preview checks and the worker's calls are refused: games do not load for
those seconds and the worker's jobs retry.

1. Set the new value in `.env`.
2. Recreate `api`, `worker` and `proxy` in one command: `docker compose up -d api worker proxy`.
3. Open a published game and an admin preview; check the worker's log for `job failed and will not be
   retried` in the next 10 minutes (there should be none).

### `REVALIDATE_SECRET` (worker → website `/internal/revalidate`)

1. Set the new value in `.env`; recreate `web` and `worker` together.
2. A cache refresh sent in between is refused and not retried (`revalidate-web-cache` logs it at `error`);
   those pages update at their cache time limit.

### `API_WEBSITE_SECRET` (website → API, exempts page renders from rate limits)

1. Set the new value in `.env`; recreate `api` and `web` together.
2. In between, the website's renders count against its own IP address's public limit; with a quick
   restart this is a few requests. If the website shows errors, check for `429` in the API log.

### Storage keys (API, worker, proxy)

Each service has its own Garage key with only the rights it needs ([backend security](./backend/security.md)
section 12). Rotate one service's key at a time, so nothing stops:

1. Make a new key with the same rights (`garage key create <name>`, then `garage bucket allow` with the same
   buckets and `--read`/`--write` flags as the old key; `garage key info <old key>` lists them).
2. Put the new key id and secret in that service's variables (`STORAGE_ACCESS_KEY_ID`,
   `STORAGE_SECRET_ACCESS_KEY`) and recreate the service. Check its `/health/ready` (the worker's on its
   status port) and, for the API, an admin media upload; for the worker, a build upload; for the proxy, a
   published game.
3. Delete the old key (`garage key delete <old key> --yes`). Signed URLs made with it stop working (they
   are short-lived, 15 minutes by default); an admin whose upload is cut off resumes it, which signs again.

### `POSTGRES_APP_PASSWORD` (the API and the worker's database role, `zappyo_app`)

The `migrate` step sets this password on the role on every deploy
([BE-0044](./backend/decisions/BE-0044-the-api-and-worker-connect-as-an-app-role.md)), so a rotation is a
deploy of the running release.

1. Make a new value (`openssl rand -hex 32`; never the `POSTGRES_PASSWORD` value, which `migrate` refuses) and
   set it in `.env`.
2. Deploy the running release again: `infrastructure/production/deploy.sh deploy production <commit of the
   current release>`. It runs `migrate`, which sets the new password, then recreates `api` and `worker`
   with it. Between the two, open connections keep working; a new connection the old containers open in
   those seconds is refused, and the request or job retries.
3. Check both readiness routes (the deploy does) and the worker's log for `password authentication failed`
   (there should be none after the restart).

### `POSTGRES_PASSWORD` (the owner, `zappyo`: `migrate` and `backup`)

PostgreSQL reads `POSTGRES_PASSWORD` only when its data volume is first made, so the password is changed in
PostgreSQL first. No running app uses it (the API and the worker connect as `zappyo_app`).

1. Make a new value (`openssl rand -hex 32`, never the `POSTGRES_APP_PASSWORD` value).
2. Set it in PostgreSQL, typed at a prompt so it is in no shell history or log:
   `deploy.sh compose production exec postgres psql -U zappyo -d zappyo -c '\password zappyo'`.
3. Set the same value as `POSTGRES_PASSWORD` in `.env`, and in the copy kept off the server (a restore
   needs it).
4. Recreate the `postgres` container, whose settings changed, at a quiet time:
   `deploy.sh compose production up -d --wait postgres` (a restart of a few seconds; the API and the
   worker reconnect on their own). Otherwise the next deploy does it.
5. Check: `deploy.sh compose production run --rm migrate status` signs in as the owner and lists the
   migrations as applied.

### Other secrets

The Redis password, `SMTP_PASSWORD` and `BOT_CHECK_SECRET_KEY` are changed at their own service (the Redis
`requirepass`, the mail provider, the Cloudflare dashboard), then in `.env`, then every service that reads
them is recreated. After any rotation, run the log scan
(`pnpm logs:scan`, [backend security](./backend/security.md) section 14) over the day's logs.

## A dependency is down

What users see and what to do when PostgreSQL, Redis (Valkey), Garage or ClamAV stops. Every app heals by
itself once the service is back: **do not restart the apps first.** The local drills behind this runbook
are in [backend/performance.md](./backend/performance.md) section 7. Run `docker compose …` as
`infrastructure/production/deploy.sh compose <production|staging> …` from the current release folder ("Rotate
a secret").

1. Find which one: the API's and the worker's `/health/ready` name it (`database`, `redis`, `storage`,
   `clamav`); on the server `deploy.sh compose production ps` shows it unhealthy or exited.
2. Read its log (`deploy.sh compose production logs --tail 200 <postgres|redis|garage|clamav>`) and the
   disk (`df -h`): a full disk stops PostgreSQL, Garage and Redis's append-only file.
3. Start it again: `deploy.sh compose production up -d --wait <service>`. Their containers restart by
   themselves (`restart: unless-stopped`); this is for one that stopped for good.
4. Check: `/health/ready` answers `200` again within a minute (the apps reconnect by themselves), a game page
   and the admin panel open, and `deploy.sh compose production ps` shows every service healthy.

| Down | What users and admins see meanwhile | After it is back |
|---|---|---|
| PostgreSQL | Pages the website has not cached and the admin panel fail with `503` ("try again"); the website keeps serving the pages it has cached, and games already open keep playing | Nothing to do. Jobs that failed meanwhile are retried by BullMQ |
| Redis | The site works, slower (reads come from PostgreSQL); signed-in admins keep working; **signing in, registering, password resets, contact, game reports and new submissions answer `503`** (their limits fail closed); analytics events are dropped and counted; no job can be queued (builds, emails, cache refreshes) | Builds saved meanwhile are queued again by `requeue-stuck-builds` within 5 minutes; the website catches up at its time limit. If Redis lost its data, queued jobs are gone too: follow ["Redis was lost"](#redis-was-lost) |
| Garage (storage) | Game files, pictures and uploads fail; starting an upload answers `503 STORAGE_UNAVAILABLE`; the pages still load | Nothing to do; ask admins to start interrupted uploads again |
| ClamAV | The worker is not ready; builds and submissions wait in scanning and are **never published unscanned**; the scan jobs retry | `requeue-stuck-builds` and `requeue-stuck-submission-scans` pick up what timed out; check the admin panel's builds for any left `FAILED` and retry them |

## A build is stuck or failed

A build goes `QUEUED` → `SCANNING` → `PROCESSING` → `READY`, or ends `FAILED` (something went wrong; it can
be retried) or `REJECTED` (the upload broke a safety rule; final) ([backend/game-pipeline.md](./backend/game-pipeline.md)).
The alert `operations.failed-builds` fires at 3 failed builds in an hour.

1. Find it. Failed and rejected builds, newest first, with their reason: `/system/jobs/failed-uploads`
   (`GET /v1/admin/system/failed-builds`, `games.view`). One build's status, stage, safety checks and full
   log: `/games/[gameId]/builds/[buildId]` (`GET /v1/admin/games/{gameId}/builds/{buildId}`).
2. **`REJECTED`:** nothing to fix on our side and nothing to retry; whoever uploaded it fixes the game and
   uploads a new version. Never work around a rejection. If you think the check is wrong, keep the build and
   ask a developer to compare it with the hostile fixtures in `tests/fixtures/`.
3. **`FAILED`:** the error code says why.
   - `SCAN_UNAVAILABLE`, `STORAGE_UNAVAILABLE`, `PROCESSING_TIMEOUT`, `PROCESSING_ERROR`: our side. Fix the
     cause first (["A dependency is down"](#a-dependency-is-down) for ClamAV and storage; the worker log for
     the rest: `deploy.sh compose production logs --since 2h worker | grep <buildId>`).
   - `ENTRY_POINT_NOT_FOUND`: press **Set the start file** on the build and choose the game's HTML page
     (`PATCH /v1/admin/games/{gameId}/builds/{buildId}`).
   - `UNSUPPORTED_BUILD`: the upload is not a web build we can run; ask for the right export.
   - `CANCELLED`: an admin stopped it.

   Then press **Retry** on the build, or in the row menu of Failed uploads
   (`POST /v1/admin/games/{gameId}/builds/{buildId}/retry`, `builds.upload`). Retry works while the upload is
   still kept, until "Unfinished uploads expire after (hours)" in `/system/settings/uploads` (24 by default);
   after that it answers `409` and the version must be uploaded again.
4. **Stuck in `QUEUED`** for more than 5 minutes: `requeue-stuck-builds` queues such builds again every
   5 minutes; run it now with `run-job requeue-stuck-builds`. If it still does not start, the worker or Redis
   is down (["A dependency is down"](#a-dependency-is-down)).
5. **Long in `SCANNING` or `PROCESSING`:** one try may take 60 minutes and there are 5 tries; the malware scan
   alone may take 10 minutes. Find its job in `/system/jobs?queue=game-processing` (the drawer names the
   build) and read the worker log as in step 3. To give up, press **Stop processing**
   (`POST /v1/admin/games/{gameId}/builds/{buildId}/cancel`): the worker ends it `FAILED` / `CANCELLED` at its
   next check, and Retry can start it again. A worker that stopped in the middle is not a problem: the job runs
   again and carries on from the saved stage.
6. **In `SCANNING` or `PROCESSING` with no job at all** (Redis lost its data, ["Redis was lost"](#redis-was-lost)):
   `requeue-stuck-builds` gives such a build its job again once it has not changed for 90 minutes (longer
   than one try may take); the job carries on from the saved stage, or ends the build if Stop processing
   was pressed. To do it at once, run `run-job requeue-stuck-builds` after 90 minutes. A build whose job
   still exists, finished or not, is left alone: read that job in `/system/jobs` instead.

## The queue is backing up

The worker's jobs wait in five queues in Redis (`game-processing`, `media-processing`, `email`, `analytics`,
`maintenance`; [backend/jobs-and-worker.md](./backend/jobs-and-worker.md)). Alerts: `operations.queue-backlog`
(over 500 waiting in a queue), `operations.queue-stalled` (a job waiting over 15 minutes) and
`operations.failed-jobs` (5 jobs failed for good in a queue in an hour).

1. See which queue and what state: `/system/jobs` shows each queue's waiting, running, delayed, failed and
   completed jobs (`GET /v1/admin/system/queues`, `games.view`); filter the jobs below it, for example
   `/system/jobs?queue=email&state=FAILED` (`GET /v1/admin/system/jobs`). A job's drawer shows its last
   error, never its data.
2. Check the worker: `deploy.sh compose production ps worker`, and
   `deploy.sh compose production exec worker wget -qO- http://127.0.0.1:4002/health/ready`, which names a
   dependency that is down (then ["A dependency is down"](#a-dependency-is-down)).
3. **Jobs failing:** read the error in the drawer and in `deploy.sh compose production logs --tail 200 worker`,
   and fix the cause (the mail server for `email`; the website's secret for `revalidate-web-cache`, "Rotate a
   secret"; storage). Jobs still being retried go through by themselves. A job that failed for good is not run
   again: a repeatable job runs at its next time, or now with `run-job <name>`; a build is retried from its
   page ("A build is stuck or failed"); a lost invite or reset email is sent again from
   `/system/admin-users/[adminUserId]`.
4. **Jobs waiting, none running, worker ready:** restart it, `deploy.sh compose production restart worker`.
   Running jobs get up to 60 seconds to finish; a job cut off is picked up again by BullMQ.
5. **Simply a lot of work** (many uploads at once): let it drain. Each queue runs a fixed number of jobs at
   once (`game-processing` 2, `media-processing` 4, `email` 5, `analytics` 1, `maintenance` 2). To raise one
   for a while, set its variable in `/etc/zappyo/production.env` (for example
   `WORKER_CONCURRENCY_GAME_PROCESSING=3`; the five names are in
   `infrastructure/production/production.env.example`) and recreate the worker,
   `deploy.sh compose production up -d worker`. Every `game-processing` job extracts a build into the temp
   folder and shares the worker's memory limit (`ZAPPYO_WORKER_MEMORY`), so raise it by one at a time and
   watch both. Remove the line and recreate the worker again when the queue has drained.
6. **Redis memory.** `deploy.sh compose production exec redis valkey-cli info memory | grep -E '^(used_memory_human|maxmemory_human)'`.
   Near the limit (`REDIS_MAXMEMORY`, 384 MB by default; the container may use 512 MB) Valkey refuses writes
   (`OOM command not allowed` in its log): nothing can be queued and signing in fails. Find what grew (the
   queue counts of step 1; the analytics buffer:
   `deploy.sh compose production exec redis valkey-cli llen zappyo:prod:analytics:buffer`, at most 200,000
   events), fix that, and if needed raise `REDIS_MAXMEMORY` in the environment file, below 512 MB, then
   `deploy.sh compose production up -d --wait redis` (a restart of a few seconds; its data is kept).

## Storage is full

The server has two disks: the root disk (PostgreSQL, Valkey, ClamAV, the Docker images and logs) and the
block volume `/mnt/zappyo-blocks` (`garage-data`: game files, media and uploads; `worker-temp`: builds being
processed; the same two for staging under `staging/`). The alert `operations.disk-space-low` (under 10 % free)
watches both: the worker's temp folder (the block volume) and, through `OPERATIONS_DATA_VOLUME_PATH`, the
disk that holds Docker's named volumes (the root disk). The alert's `volume` tag says which: `temp` or `data`.

1. As your own user (with `sudo`): `df -h / /mnt/zappyo-blocks`, then what uses the space:
   `sudo du -sh /mnt/zappyo-blocks/* /mnt/zappyo-blocks/staging/*` and `docker system df`. Clean staging
   first when it is the one growing.
2. If PostgreSQL, Garage or Valkey stopped, free space first, then start them
   (["A dependency is down"](#a-dependency-is-down) step 3).
3. Free space, quickest first:
   - **Images of old releases:** the deploy removes them by itself (`ZAPPYO_DEPLOY_PRUNE_IMAGES`);
     `docker image prune` removes the unused leftovers. **Never** `docker system prune --volumes` or
     `docker volume prune`, and never delete files inside `garage-data` or a Docker volume by hand: the data
     lives there.
   - **Temporary build folders and expired uploads:** `run-job cleanup-temp-files`, `run-job cleanup-upload-sessions`.
   - **Old game versions:** `/system/storage` lists the biggest games and the inactive versions the retention
     rule will delete. Lower "Inactive versions kept per game" or "Only delete versions older than" in
     `/system/settings/games`, then `run-job purge-inactive-builds`. One version by hand: the game's Builds tab,
     row menu, **Delete** (`DELETE /v1/admin/games/{gameId}/builds/{buildId}`, `builds.delete`; never the live
     one).
   - **The bin:** games stay 30 days in the bin; delete one now in `/games/trash`, **Delete forever**
     (`POST /v1/admin/games/{gameId}/delete-forever`, `games.delete`).
   - **Submission files** past their retention: `run-job purge-submission-files`.
   - **Raw analytics events** (PostgreSQL, root disk): lower "Keep raw events for (days)" in
     `/system/settings/analytics`, then `run-job purge-old-analytics-events`; it drops whole day partitions,
     which frees the disk at once.
   - Container logs are capped at five files of 20 MB each (`docker-compose.prod.yml`); the system journal
     with `sudo journalctl --vacuum-size=200M`.
4. `run-job measure-storage-usage` refreshes `/system/storage`.
5. Still too full: grow the volume at the hosting provider, then the file system while it stays mounted:
   `sudo resize2fs /dev/disk/by-id/<the volume>`.

## Redis was lost

Valkey came back **empty** (its volume was lost or replaced, or its data could not be read). While it is
down, follow ["A dependency is down"](#a-dependency-is-down). Nothing in Redis needs a backup: sessions and
lockouts are in PostgreSQL and the caches fill again ([deployment.md](./deployment.md) section 11). But the
queues live there, so every job that was waiting is gone.

1. Get it running: `deploy.sh compose production up -d --wait redis`. If it will not start because its
   append-only file cannot be read (its log says so: `deploy.sh compose production logs --tail 100 redis`),
   keep that log, then start it empty:
   `deploy.sh compose production rm -sf redis`, `docker volume rm zappyo_redis-data` (staging:
   `zappyo-staging_redis-data`), `deploy.sh compose production up -d --wait redis`.
2. **Restart the worker:** `deploy.sh compose production restart worker`. The repeatable jobs are registered
   only when the worker starts; without this none of them runs again (no clean-ups, no stuck-build sweep, no
   health check). Check its log has one `schedule registered` line per repeatable job:
   `deploy.sh compose production logs --since 5m worker | grep -c 'schedule registered'`.
3. The API, the website and the admin panel need nothing: they reconnect by themselves.
4. Put back what was lost:
   - Builds `QUEUED`: queued again by `requeue-stuck-builds` within 5 minutes (or `run-job requeue-stuck-builds`).
     Builds left `SCANNING` or `PROCESSING` get their job again after 90 minutes unchanged, from the same
     sweep ("A build is stuck or failed" step 6).
   - Submission scans: `requeue-stuck-submission-scans` queues files untouched for 10 minutes again.
   - Waiting emails are gone: ask admins who sent an invite or a reset link in the last minutes to send it
     again (`/system/admin-users/[adminUserId]`: **Send a new invite**, **Send a password reset link**);
     players and developers ask again on the website.
   - Images still processing in the media library stay that way: upload them again in `/media`.
   - A game disabled in the last minutes may have missed its edge purge: purge it by hand ("Disable a game in
     an emergency" step 3).
   - The website's cache refreshes are lost: pages catch up at their time limit (lists 1 hour, single pages
     1 day). `deploy.sh compose production restart web` empties the website's cache now, with a few seconds
     of errors.
   - Analytics events not yet stored (up to a minute) and the day's visitor salt are gone, so that day may
     count some visitors twice; rate-limit counts and idempotency keys start again. Nothing to do.
5. Find out why it was lost (`df -h`, the volume, the host's logs) and write the incident note
   ([security.md](./security.md) section 7).

## A migration failed

The deploy stops at its migrate step with exit `1`, and the old release keeps running
(["Deploy a release"](#deploy-a-release)). **Prisma does not run a migration file in one transaction**: the
statements before the failing one stay applied (tried with Prisma 7.10.1 on a scratch database, 2026-12-17).
Until the failed migration is resolved, every `migrate deploy` refuses to start (`P3009`), so every deploy
stops at the same step.

Below, `dcnew` means the failed release's own Compose call, from its folder
`/opt/zappyo/releases/<new commit>/`: `ZAPPYO_IMAGE_TAG=<new commit> docker compose --project-name zappyo
--file docker-compose.prod.yml --env-file /etc/zappyo/production.env` (staging: `zappyo-staging` and
`staging.env`). Always add `--no-deps`, so nothing else is started or replaced.

1. Read the error in the deploy's log (GitHub: Actions → Deploy → the run; by hand: the terminal). Prisma
   prints the migration's name and the database error. `/var/lib/zappyo/deploy/zappyo.history` has the line
   "the migrate step failed".
2. Check the site and the admin panel. Migrations are backward compatible, so the old release normally works
   on the partly changed database. If it does not and nothing in step 5 is quick, go to step 6.
3. See the state and the file:
   - `dcnew run --rm --no-deps migrate status` names the failed migration.
   - `dcnew run --rm --no-deps --entrypoint cat migrate prisma/migrations/<name>/migration.sql` prints it.
   - `deploy.sh compose production exec postgres psql -U zappyo -d zappyo` opens the database: compare what
     the statements before the failing one should have made (`\d <table>`) with what is there.
4. Take a dump before changing anything by hand: `deploy.sh compose production run --rm --no-TTY backup database`.
5. Choose one, then deploy again (the same commit when the data was the cause, a fixed one otherwise):
   - **Undo and run it again (usual).** In `psql`, undo what the applied statements made (drop the new
     table, index or column), fix the cause (usually data the migration did not expect, such as duplicates
     before a new unique index; or the migration itself, in a new commit tried on a copy of the data and on
     staging first), then mark it rolled back:
     `dcnew run --rm --no-deps --entrypoint node migrate node_modules/prisma/build/index.js migrate resolve --rolled-back <name>`.
     The next deploy runs the whole file again.
   - **Finish it by hand (rare).** When the rest of the file is clear, run the remaining statements in `psql`,
     then `… migrate resolve --applied <name>` in place of `--rolled-back`. Only when the database now matches
     the whole file.
6. Last resort, when the old release cannot run on the changed database: restore the dump the deploy took
   before migrating (`before-deploy/…`) with ["Restore a backup"](#restore-a-backup). It restores into an
   empty stack only, and everything written since the dump is lost.
7. Write the incident note. If `packages/database/src/migration-safety.ts` could have caught it, add the case.

## Disable a game in an emergency

When a live game must stop at once: broken for every player, harmful, or a rights complaint. It does not
change the game's status, and **Enable** undoes it ([admin guide](./adminpanel/admin-guide.md) section 6).

1. Open the game's Publication tab, `/games/[gameId]/publication`, press **Disable** and give the reason
   (`games.publish`). From a player's report: `/inbox/game-reports`, open the report, **Hide game** (it
   disables the game and resolves the report). The API: `POST /v1/admin/games/{gameId}/disable` with
   `{ "reason": "…" }` (`409` if it is already disabled).
2. At once, the website stops listing and embedding the game (`/play` answers `404`) and the proxy refuses
   its pages on `<gameKey>.play.zappyo.games`. The worker's `disable-game-origin` job then purges that host
   from Cloudflare ([backend/game-pipeline.md](./backend/game-pipeline.md), "Emergency disable").
3. Within two minutes, check: the game's page no longer shows it, and the worker purged it:
   `deploy.sh compose production logs --since 10m worker | grep 'purged from the edge cache'`. If the log
   says `Cloudflare refused the purge`, or no purge ran (Redis was down, no token yet), purge the host by hand
   in the Cloudflare dashboard (the zone → Caching → Configuration → Custom Purge → Hostname). The game key:
   `deploy.sh compose production exec postgres psql -U zappyo -d zappyo -c "SELECT game_key FROM games WHERE id = '<gameId>'"`.
   Cached pages leave the edge within 60 seconds anyway; build files can stay longer, but cannot start the
   game without its page.
4. The audit log has `games.disabled` with the reason and who did it.
5. When it is fixed (for example a good version activated on the Builds tab,
   `POST /v1/admin/games/{gameId}/builds/{buildId}/activate`), press **Enable** with a reason
   (`POST /v1/admin/games/{gameId}/enable`). For a harmful game, first follow
   ["A malicious game was published"](#a-malicious-game-was-published).

## A malicious game was published

A live game steals, tricks or harms players (phishing, a fake download, mining, offensive content), or an
outside site a game points to turned bad.

1. **Disable it now** (["Disable a game in an emergency"](#disable-a-game-in-an-emergency)). Delete nothing yet.
2. **Find out what it is and how it got in.** The build's safety checks, scan result and log:
   `/games/[gameId]/builds/[buildId]`. Who uploaded, activated and published it:
   `/system/audit-log?entityType=game&entityId=<gameId>` and `?entityType=game_build&entityId=<buildId>`
   (`GET /v1/admin/audit-logs`, `audit-logs.view`). A step nobody on the team remembers doing: follow
   ["A suspected admin account theft"](#a-suspected-admin-account-theft). A game from a developer's
   submission: the editor links to it (`/submissions/[submissionId]`), and `/developers/[developerId]` lists
   every submission of that developer; check each of their games and disable any other bad one.
3. **Keep players away for good.** If an earlier version is clean, activate it on the Builds tab
   (`POST /v1/admin/games/{gameId}/builds/{buildId}/activate`), check it in the preview, then **Enable**.
   Otherwise leave it disabled and hide or archive it on the Publication tab
   (`POST /v1/admin/games/{gameId}/unpublish`, `…/archive`). For an outside game, also remove its domain from
   the trusted external domains in `/system/settings/games` if the whole site is bad.
4. **Delete the bad version** once you have what you need: the Builds tab, row menu, **Delete**
   (`DELETE /v1/admin/games/{gameId}/builds/{buildId}`). The live version cannot be deleted: activate another
   one first, or move the game to the bin and **Delete forever** in `/games/trash`. A copy made by an earlier
   daily backup is kept 30 days in the off-server store (`storage/games/deleted/<day>/`, "Restore a backup").
5. **Why the checks let it through:** read the scan result, and whether ClamAV's signatures were old
   (`operations.clamav-signatures-stale`). If the pipeline should have refused it, add a fixture of the same
   kind to the hostile fixtures in `tests/fixtures/` (P8-BE-02) so the next one is refused.
6. **What players could have met:** each game runs on its own host in a sandboxed frame, so it cannot read
   the website's cookies or move the page away ([security.md](./security.md) section 4.1). Write down what it
   did and since when it was live (`games.published`, `game_builds.activated` in the audit log) in the
   incident note (security.md section 7); the owner decides whether anyone must be told.

## Switch off all ads

When ads cause harm anywhere on the site: a bad advert, a broken page, a provider's policy warning. Ads may
already be off at launch (decision 0031 section 4); the switch works the same.

1. Open **Advertising** (`/ads`), press **Turn all ads off**, type `ADS OFF` and the reason, and confirm
   (`ads.manage`). The API: `PUT /v1/admin/ads/switch` with `{ "adsEnabled": false, "reason": "…" }`
   ([admin guide](./adminpanel/admin-guide.md) section 7).
2. Check: every admin sees the **Ads off** chip at the top (`GET /v1/admin/ads/status` answers
   `adsEnabled: false`), and a website page that had an advert loads with none and no provider script.
   The website follows as soon as its `ads` cache is refreshed, within seconds; a page already open in a
   browser keeps its advert until it is reloaded.
3. If the website still shows adverts after a minute, its cache refresh did not arrive (Redis or the worker
   is down: "A dependency is down"); it would follow within the hour. To follow now:
   `deploy.sh compose production restart web` (a few seconds of errors).
4. Only one provider is the problem: switch that provider off on its page instead, `/ads/providers/[providerId]`
   (`PATCH /v1/admin/ads/providers/{providerId}`), and leave the others on.
5. To turn ads back on: **Turn ads back on**, with the reason (`{ "adsEnabled": true, "reason": "…" }`). The
   audit log has `ads.switched_off` and `ads.switched_on` with their reasons.

## An admin lost their two-factor device

1. **The admin has a recovery code.** On the two-factor step of the sign-in, choose **Use a recovery code**
   (each code works once). Then on **My account** (`/account`): **Set up on a new phone**
   (`/account/two-factor`; confirming ends their other sessions), then **Make new recovery codes**
   (`POST /v1/admin/auth/recovery-codes/regenerate`; it asks for the password). If the phone may be in
   someone else's hands, also **Sign out other sessions** and change the password.
2. **No recovery code.** An admin with `admin-users.manage` (a Super Admin) first makes sure it is really
   that person (a call or in person, not only an email or a chat message), then opens
   `/system/admin-users/[adminUserId]` and presses **Reset two-factor**
   (`POST /v1/admin/admin-users/{adminUserId}/reset-totp`). Two-factor is turned off and the admin is signed
   out everywhere; the audit log has `admin_users.two_factor_reset`. The admin signs in with the password and
   turns two-factor on again at once on My account. Nobody can do this for their own account.
3. **Nobody else can reset it** (the only Super Admin is locked out): on the server, invite a new Super Admin
   with an address the owner controls, which prints a link that works for 72 hours:

   ```bash
   deploy.sh compose production run --rm --no-deps -e SEED_ADMIN_EMAIL=<new address> migrate first-admin
   ```

   The new admin sets a password and does step 2. **Never give it the address of an existing admin**: the
   command adds the Super Admin role to that account. Afterwards disable the extra account or keep it as the
   second Super Admin.

## A suspected admin account theft

Signs: a sign-in or a change nobody on the team made, an admin who cannot sign in any more, a password reset
nobody asked for.

1. **Cut access now.** An admin with `admin-users.manage` opens `/system/admin-users/[adminUserId]` and presses
   **Disable** (`POST /v1/admin/admin-users/{adminUserId}/disable`): every session of that account ends and it
   cannot sign in. Nobody can disable their own account, and the last active Super Admin cannot be disabled.
   - It is your own account and you can still sign in: on `/account`, **Change password** (it ends your
     other sessions) and **Sign out other sessions**; then ask a Super Admin to disable it until the review
     is done.
   - It is the only Super Admin: invite a new one on the server ("An admin lost their two-factor device"
     step 3) and disable the stolen account from there.
2. **Find what it did.** `/system/audit-log?adminUserId=<adminUserId>` (`GET /v1/admin/audit-logs`,
   `audit-logs.view`), with the dates widened to before the first sign. Each entry shows the browser, and the
   before and after values. Look first at what gives access or reaches visitors:
   - access: `auth.login.succeeded`, `auth.two_factor.enrolled`, `admin_users.invited`, `admin_users.updated`,
     `roles.created`, `roles.updated`: disable every account it invited or raised, and put roles back;
   - visitors: `games.published`, `game_builds.uploaded`, `game_builds.activated`,
     `games.external_source_updated` (then ["A malicious game was published"](#a-malicious-game-was-published)),
     `ads.provider_updated`, `ads.unit_updated`, `ads.txt_updated`, `redirects.created`, `redirects.updated`,
     `navigation.items_replaced`, `pages.published`, `blog_posts.published`, `settings.updated`;
   - personal data it could read: `submissions.file_downloaded`, the contact and game-report inboxes.

   Put each change back from its before value.
3. **Secrets.** The admin panel never shows a stored secret (ad provider secrets are write-only; the server's
   secrets, the mail password among them, are not in the panel at all), so a stolen admin account alone
   exposes none. If it changed an ad provider's secret, set the right value again.
   If the server or its environment file may have been reached too, follow ["Rotate a secret"](#rotate-a-secret)
   for every secret.
4. **Give the account back** once the owner of the account is reached by phone or in person: **Enable**,
   **Reset two-factor** and **Send a password reset link** on `/system/admin-users/[adminUserId]`
   (`POST /v1/admin/admin-users/{adminUserId}/enable`, `…/reset-totp`, `…/send-password-reset`). They set a new
   password and turn two-factor on again.
5. Write the incident note ([security.md](./security.md) section 7): how the account was taken (a reused
   password? `auth.login.failed` entries before it?), what it did, what was put back, and any personal data
   it could have read; the owner decides whether anyone must be told.
