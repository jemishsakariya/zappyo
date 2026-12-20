# BE-0044 — The API and the worker connect as an app role that cannot change the schema

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-19 |
| **Decided by** | Team, while building P8-BE-17 |
| **Affects** | `packages/database/src/app-role/`, `infrastructure/migrate` (`setup`), `docker-compose.prod.yml`, `infrastructure/production/production.env.example`, `infrastructure/backup/lib/database.sh` (restore), `scripts/src/prod-check/plan.ts`, `scripts/src/log-scan/log-scan.ts`, [../security.md](../security.md) sections 5 and 12, [../database-design.md](../database-design.md) section 13, [../../deployment.md](../../deployment.md) sections 3, 6 and 11, [../../runbooks.md](../../runbooks.md) ("Restore a backup", "Rotate a secret") |

## Context

Until now one PostgreSQL user, `zappyo`, made by the postgres image from `POSTGRES_USER` and
`POSTGRES_PASSWORD`, served the API, the worker and the migration step. That user is a superuser and owns
every table, so a flaw in the API (an injected statement, a stolen connection string) could drop or alter
tables, read the migration history, or do anything on the server. Security section 12 recorded this as not
built.

What the running code needs, checked against `apps/api`, `apps/worker` and the migrations:

- rows of every table in the two schemas the migrations make, `public` and `analytics` (BE-0032);
- sequences (none today: ids are UUIDs, but a later `serial` column must work);
- `pg_advisory_xact_lock` (categories tree, redirects, games order): open to every role;
- one `CREATE TEMPORARY TABLE … ON COMMIT DROP` (the daily analytics rollup): the database `TEMPORARY`
  right;
- the triggers of the migrations (search keywords, rows pointing at a deleted item, append-only history):
  ordinary `SECURITY INVOKER` triggers that only change rows, so the role's row rights are enough;
- **the worker makes and drops the day partitions of `analytics.analytics_events`** through
  `analytics.create_event_partitions` and `analytics.drop_event_partition`. Attaching or dropping a
  partition needs the owner of the table and `CREATE` on the schema, so these two calls would fail as a role
  without them.

Nothing reads `pg_stat_*`, sizes or settings, and nothing else runs DDL.

## Decision

The API and the worker connect as **`zappyo_app`**, a login role that reads and writes rows but cannot change
the schema. **`zappyo` stays the owner** and is used only by the migrate step (migrations, reference data,
the role setup), the backup (`pg_dump`) and the restore.

1. **The rights of `zappyo_app`:** `LOGIN`, no superuser, `CREATEDB`, `CREATEROLE`, replication or
   `BYPASSRLS`; `CONNECT` and `TEMPORARY` on the database; `USAGE` (never `CREATE`) on `public` and
   `analytics`; `SELECT, INSERT, UPDATE, DELETE` on every table, `USAGE, SELECT, UPDATE` on every sequence and
   `EXECUTE` on every function there; the same as default privileges `FOR ROLE zappyo`, so the tables of
   later migrations are covered. No `TRUNCATE`, `REFERENCES`, `TRIGGER` or `MAINTAIN`; nothing on
   `_prisma_migrations`; it owns nothing. `CREATE` on both schemas is revoked from `PUBLIC` too (PostgreSQL 15
   already leaves `public` closed; this keeps it so).
2. **The partition functions run as their owner.** `create_event_partitions(date, integer)` and
   `drop_event_partition(date)` become `SECURITY DEFINER` with `search_path = pg_catalog, pg_temp`; their
   bodies name every object with its schema. `EXECUTE` on them is revoked from `PUBLIC` and granted to the
   app role. They take only a date and a day count (at most 400), and dropping a day only removes rows the
   role could already delete, so they lend no more than partition upkeep. New partitions belong to the owner
   and reach the app role through the default privileges.
3. **The migrate step sets the role up after every `prisma migrate deploy`** (`setUpAppDatabaseRole()` in
   `packages/database/src/app-role/`, called by `infrastructure/migrate`'s `setup` before the reference
   data). In one transaction, behind an advisory lock: create the role or `ALTER` it back to exactly these
   attributes, `REVOKE ALL` then grant, per schema, so a right added by hand is taken back; the two
   functions; then stop the deploy if the role is a member of any other role (it would inherit that role's
   rights). It refuses to run connected as the app role itself. Safe to repeat; the second run changes
   nothing.
4. **The password** comes from a new variable, `POSTGRES_APP_PASSWORD`: required by Compose for the API, the
   worker and the migrate step; at least 24 characters from `A-Z a-z 0-9 . _ ~ -` (it is written into a
   connection URL as it is) and different from `POSTGRES_PASSWORD`, checked by the migrate step's config. It
   is sent to PostgreSQL only as a SCRAM-SHA-256 verifier made in Node (`scramSha256Verifier`, the form
   libpq makes), so no statement the server might log (a slow or failed one) holds the password. The
   migrate step sets it on every deploy, which is how it is rotated. The log scan looks for both database
   passwords and the Redis one.
5. **Not a Prisma migration.** The setup is kept in code, outside `prisma/migrations`: a migration cannot
   read the password from the environment, roles belong to the whole PostgreSQL server rather than one
   database, and a migration that later replaces one of the two functions would silently drop
   `SECURITY DEFINER`; the setup runs after every migration and puts it back.
6. **A restore leaves privileges out** (`pg_restore --no-privileges`): a dump holds `GRANT … TO zappyo_app`,
   which fails on a new server where the role does not exist yet. The migrate step that follows every
   restore (runbook step 6) grants them again.
7. **Development and tests keep one user.** `docker-compose.yml` and `.env` use the owner `zappyo` for
   everything, and the integration tests keep their template databases; the role setup's own integration test
   makes a role with a unique name on a copy of the template and drops it afterwards. The check stacks
   (`pnpm prod:check`, `pnpm release-stack`, `pnpm backup:check`) run `docker-compose.prod.yml` unchanged, so
   they run the two users; the end-to-end tests' own database helpers connect as the owner through the test
   door.

## Why

- A flaw in the API or the worker can no longer change or drop the schema, read the migration history or
  act as a superuser: the worst it can do is what the app can already do to rows.
- Default privileges and the repeat-on-every-deploy setup mean a new migration needs no extra step: its
  tables are usable at once, and drift (a right granted by hand) is corrected on the next deploy.
- `SECURITY DEFINER` on two narrow functions is the usual way to let a non-owner keep partitions; the
  alternatives give the app role far more.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Keep one user | Nothing to build | Every app process holds a superuser login |
| A Prisma migration with the grants | Runs everywhere, dev included | No password from the environment; roles are server-wide; replacing a function later drops its settings unnoticed |
| Make the app role own the analytics tables | No `SECURITY DEFINER` | The app could alter and drop them |
| Move partition upkeep into the migrate step only | App role needs nothing extra | Partitions would be made only on deploy; the worker makes them daily and on demand (BE-0032) |
| Send the password in plain text (`ALTER ROLE … PASSWORD '…'`) | Simpler | A failed or slow statement is logged with its text |
| Separate roles for the API and the worker | Narrower still | Both need nearly every table; more passwords for little gain now |

## Consequences

- `POSTGRES_APP_PASSWORD` must be in each server's environment file **before** the first deploy with this
  change; Compose refuses to start without it. Rotating it is a deploy (runbooks.md, "Rotate a secret").
- Rolling back to a release from before this change works: its API and worker connect as `zappyo` again,
  and the app role stays, unused.
- The worker's partition calls depend on the setup having run; a database migrated without it (development,
  tests) uses the owner, which needs nothing.
- A future migration that adds a schema must add it to `APP_SCHEMAS`: the setup's integration test fails
  while a schema exists that the list does not name. A future function that changes the schema for the app
  must be added to `OWNER_RIGHTS_FUNCTIONS`.
- `pnpm prod:check` and `pnpm backup:check` (CI) are what start the real stack with the two users; they need
  more disk than a development machine here has, so they were left to CI when this was built.
