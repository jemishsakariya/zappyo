# 0033 — Backups from one container, restored the way they are tested

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-17 |
| **Phase** | 8 (P8-PL-07, P8-BE-11) |
| **Related** | [0031](./0031-phase-8-production-rules.md) section 3, [0032](./0032-deploy-and-rollback-on-one-server.md), [BE-0032](../backend/decisions/BE-0032-analytics-raw-events-and-day-partitions.md), [BE-0041](../backend/decisions/BE-0041-operations-health-check-and-csp-reports.md), [deployment.md](../deployment.md) section 11, [runbooks.md](../runbooks.md) "Restore a backup" |

## Context

Decision 0031 chose the tools: `pg_dump` encrypted with age for the database, and rclone for the Garage
buckets, keeping deleted files 30 days in a dated folder, from one backup container. It left open how the
container is built and run, where the private key lives, how the schedule, the retention and the "backup is
stale" alert work, and how a restore is done and proved. Facts from the code: the analytics events and their
day partitions are raw SQL made by a migration and by the worker (BE-0032), so only a full dump restores
them; `audit_logs` refuses updates; and the proxy serves every game file with the headers Garage stored
with it (`Content-Type`, `Content-Encoding`, `Cache-Control`, `x-amz-meta-isolation`), so a bucket copy that
loses object metadata breaks games. The owner has not chosen the off-server store yet.

## Decision

1. **One image, `infrastructure/docker/backup.Dockerfile`.** It starts from the database's own image
   (`postgres:18-alpine`), so `pg_dump` and `pg_restore` are exactly the server's version, and adds the
   rclone 1.76.1 and age 1.4.0, built in the Dockerfile from their released source with Go 1.27.5 (modules
   checked against Go's checksum database), with rclone's `golang.org/x/net` raised to v0.65.0. The
   official release binaries were the first choice, but they were built with Go 1.27.0 and an older x/net,
   and the image scan failed on them (HIGH findings in crypto/x509, net/http and x/net, CI run
   50043766484); building from source fixes that without waiting for new releases. It runs as the image's `postgres` user (uid 70), read-only, with
   no capabilities, like every container (decision 0031). It is the sixth image of a release.
2. **Commands** (`infrastructure/backup/bin/zappyo-backup`): `backup` (the daily run), `database` (a dump
   only, before a deploy), `list`, `restore-database [<dump>|latest]` and `restore-storage`. All settings
   come from environment variables; nothing is baked in.
3. **The database.** `pg_dump --format=custom` of the whole database, checked with `pg_restore --list`,
   encrypted with age to the public keys in `BACKUP_AGE_RECIPIENTS`, then copied to the store. Only public
   keys are on the server: the private key is kept by the owner and a second person, and given to the
   restore command alone (mounted read-only for that one run). A plain dump exists only in the container's
   work volume, and only while it is checked and encrypted.
4. **The buckets.** `rclone sync --metadata` of the games and media buckets into `storage/<bucket>/current`,
   with `--backup-dir storage/<bucket>/deleted/<YYYY-MM-DD>`: a file changed or removed in Garage is moved
   to the day's folder instead of being lost. The quarantine bucket is never copied. The backup container
   has its own Garage key with read and write on the games and media buckets only (`STORAGE_BACKUP_*`,
   made by the `migrate` step like the apps' keys). The store must be S3-compatible and keep object
   metadata (`x-amz-meta-*` and the standard headers): with a store that drops it, restored games would lose
   their headers. `pnpm backup:check` proves the headers survive with the stand-in; check the owner's
   store the same way before relying on it.
5. **Retention** (deployment.md section 11), applied by every daily run: daily dumps 30 days, the first dump
   of each month kept as a monthly copy for 12 months, pre-deploy dumps 30 days, deleted files 30 days.
   Names the rules do not recognise are never deleted.
6. **Schedule: a systemd timer on the host**, `zappyo-backup@<environment>.timer` at 03:15 UTC with up to
   10 minutes of random delay and `Persistent=true`. It runs `deploy.sh compose <environment> run --rm
   backup` of the release that is running (decision 0032), so the backup uses that release's image and
   environment file. The `backup` service is in the Compose profile `backup`, so `up` never starts it.
   Before each deploy, `ZAPPYO_DEPLOY_PRE_DEPLOY` in `/etc/zappyo/deploy.env` runs `backup database`; if
   it fails, nothing is deployed.
7. **The marker.** After every good daily run, and only then, the container writes
   `/var/lib/zappyo-backup/last-success` on the `backup-state` volume, which the worker mounts read-only.
   The worker's `check-operations-health` (BE-0041) reports `operations.backup-stale` when it is older than
   26 hours. A failed run exits non-zero and never touches it.
8. **Restore** into an empty database only (the command refuses one that holds tables): PostgreSQL and
   Garage first, `restore-database`, the `migrate` step (it makes the buckets and keys, and applies any
   newer migration), `restore-storage` (copies back, never deletes), then the whole stack. The runbook is
   in runbooks.md. **`pnpm backup:check`** runs exactly this on one machine, with a Garage container as the
   stand-in store: it backs up a stack with a published game, media and audit entries, removes that stack
   with its volumes, restores into a new Compose project, and checks the data, the game, its headers and
   the audit log's append-only trigger. CI runs it after the production-stack check.
9. **Migrations stay forward-only and safe on a live database** (P8-BE-11):
   `packages/database/src/migration-safety.test.ts` fails on a statement that drops, deletes, rewrites,
   renames, adds a `NOT NULL` column without a default, scans a table or builds a blocking index, unless
   its migration is listed with a reason in `migration-review.ts`.

## Consequences

- The backup has no code of ours beyond one shell script; the tools are two pinned, checked binaries.
- The off-server store, its keys and the age key pair are the owner's to create; until then the timer
  must not be enabled, and the stale-backup alert is the reminder. The first copy of the games bucket is
  as large as the bucket.
- The proxy hides the `x-amz-meta-mtime` and `x-amz-meta-btime` headers that rclone writes on restored
  files, so players never see storage details.
- The server's environment file must be kept off the server too: the database holds values encrypted with
  `ENCRYPTION_KEY`, and the restore needs the same storage keys and passwords.
- A daily run that starts while a deploy of the same environment holds its lock fails; the next day's run
  takes the backup, and the alert fires only if two runs in a row fail.
- Restore is tested every three months on a throwaway server; the date goes in the runbook.

## When to revisit

When the database dump takes longer than an hour or the 24-hour loss target (deployment.md section 12) is
too loose: then continuous WAL archiving (for example pgBackRest) replaces the daily dump. When the store
the owner chooses cannot keep object metadata.
