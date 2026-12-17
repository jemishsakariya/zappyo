# Runbooks

Short, step-by-step instructions for running Zappyo in production. One file, so there is one place to look
([decision 0031](./decisions/0031-phase-8-production-rules.md) section 3). The steps that write them are
P8-PL-12 and P8-BE-13; each runbook is followed once on staging by someone who did not write it.

| Runbook | Status |
|---|---|
| Deploy a release | Not written yet (P8-PL-06) |
| Roll back a release | Not written yet (P8-PL-06) |
| Restore a backup | Not written yet (P8-PL-07) |
| [Rotate a secret](#rotate-a-secret) | Written (P8-BE-04, 2026-12-17); `ENCRYPTION_KEY` drilled locally, not yet followed on staging |
| A build is stuck or failed; the queue is backing up | Not written yet (P8-BE-13) |
| Storage is full; Redis was lost; a migration failed | Not written yet (P8-BE-13) |
| Disable a game in an emergency; a malicious game was published | Not written yet (P8-BE-13) |
| Switch off all ads | Not written yet (P8-BE-13) |
| An admin lost their two-factor device; a suspected admin account theft | Not written yet (P8-BE-13) |

## Rotate a secret

Rotate a secret on a schedule you choose, when someone who knew it leaves, and at once when it may have leaked
(it was in a log, a screenshot or a commit). Do it on staging first, then production. Production secrets live
in the server's `.env` file ([deployment.md](./deployment.md) section 6); after changing it, recreate the
containers that read the variable (`docker compose up -d <services>`) so they start with the new value.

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

