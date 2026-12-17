# Runbooks

Short, step-by-step instructions for running Zappyo in production. One file, so there is one place to look
([decision 0031](./decisions/0031-phase-8-production-rules.md) section 3). The steps that write them are
P8-PL-12 and P8-BE-13; each runbook is followed once on staging by someone who did not write it.

| Runbook | Status |
|---|---|
| [Set up a server](#set-up-a-server) | Written (P8-PL-03, 2026-12-17); the script tested in Ubuntu 24.04 containers, not yet run on a real server |
| [Deploy a release](#deploy-a-release) | Written (P8-PL-06, 2026-12-17); the script tested on the production-stack check, not yet on staging |
| [Roll back a release](#roll-back-a-release) | Written (P8-PL-06, 2026-12-17); the automatic and the manual rollback tested on the production-stack check, not yet on staging |
| Restore a backup | Not written yet (P8-PL-07) |
| [Rotate a secret](#rotate-a-secret) | Written (P8-BE-04, 2026-12-17); `ENCRYPTION_KEY` drilled locally, not yet followed on staging |
| A build is stuck or failed; the queue is backing up | Not written yet (P8-BE-13) |
| Storage is full; Redis was lost; a migration failed | Not written yet (P8-BE-13) |
| Disable a game in an emergency; a malicious game was published | Not written yet (P8-BE-13) |
| Switch off all ads | Not written yet (P8-BE-13) |
| An admin lost their two-factor device; a suspected admin account theft | Not written yet (P8-BE-13) |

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
(`ZAPPYO_DEPLOY_PRE_DEPLOY`, the backup once P8-PL-07 sets it), run `migrate`, start the release with
`docker compose up --wait`, ask every app's readiness route, and record the result in
`/var/lib/zappyo/deploy/<project>.state` and `.history`. Settings for the workflow's deploys go in
`/etc/zappyo/deploy.env` (owned by root, one `NAME=value` per line; only `ZAPPYO_DEPLOY_PRE_DEPLOY`,
`ZAPPYO_DEPLOY_WAIT_SECONDS` and `ZAPPYO_DEPLOY_PRUNE_IMAGES` are read from it), for example the backup
command once the backups exist (P8-PL-07).

| Exit | Meaning | What to do |
|---|---|---|
| `0` | Deployed | Watch the logs and Sentry for a few minutes |
| `1` | Not deployed; the previous release runs (or nothing was changed) | Read the job's log: it shows `docker compose ps` and the last log lines. Fix and deploy again |
| `2` | The release failed **and** starting the previous one failed too: the site may be down | Follow "Roll back a release" by hand at once |

A `1` from the migrate step means the migration failed: the old release still runs, against a database the
migration may have partly changed. Read the migrate log (`deploy.sh compose <env> logs migrate`) before
deploying again; the runbook "a migration failed" (P8-BE-13) covers what to do.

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

### Other secrets

The database and Redis passwords, `SMTP_PASSWORD` and `BOT_CHECK_SECRET_KEY` are changed at their own service
(PostgreSQL `ALTER ROLE … PASSWORD`, the Redis `requirepass`, the mail provider, the Cloudflare dashboard),
then in `.env`, then every service that reads them is recreated. After any rotation, run the log scan
(`pnpm logs:scan`, [backend security](./backend/security.md) section 14) over the day's logs.

